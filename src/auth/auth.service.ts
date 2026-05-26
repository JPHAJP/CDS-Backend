import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AuditAction, RequiredDocumentKey, Role, User } from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, randomBytes, randomUUID } from "crypto";
import { PrismaService } from "../common/prisma.service";
import { appEnv } from "../config/env";
import { AuditService } from "../audit/audit.service";
import { FilesService } from "../files/files.service";
import { accessLogResponse, accessStatus, userResponse } from "../users/user.presenter";
import { ChangePasswordDto, RegisterDto } from "./dto";

type RequestMeta = {
  ipAddress?: string;
  userAgent?: string;
};

const REQUIRED_VOLUNTEER_DOCUMENTS: RequiredDocumentKey[] = [
  "manual_voluntariado",
  "aviso_privacidad_qr",
  "reglamento_qr"
];

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly files: FilesService
  ) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async register(dto: RegisterDto, file: Express.Multer.File | undefined, meta: RequestMeta) {
    const email = this.normalizeEmail(dto.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException("El email ya esta registrado");

    const acceptedDocuments = this.parseAcceptedDocuments(dto.accepted_documents);
    if (dto.role === "voluntarios" && !this.hasRequiredVolunteerDocuments(acceptedDocuments)) {
      throw new ForbiddenException("Para registro de voluntariado debes leer y aceptar todos los documentos obligatorios.");
    }

    const filePath = await this.files.saveIdentification(file);
    try {
      const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
      const user = await this.prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email,
            passwordHash,
            nombreCompleto: dto.nombre_completo.trim(),
            apellidos: dto.apellidos.trim(),
            direccion: dto.direccion.trim(),
            edad: dto.edad,
            telefono: dto.telefono.trim(),
            role: dto.role as Role,
            identificationFilePath: filePath
          }
        });
        if (dto.role === "voluntarios") {
          await tx.userDocumentAcceptance.createMany({
            data: REQUIRED_VOLUNTEER_DOCUMENTS.map((documentKey) => ({
              userId: createdUser.id,
              documentKey
            }))
          });
        }
        return createdUser;
      });
      await this.audit.log({
        action: AuditAction.user_registered,
        targetUserId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      });
      return {
        message: "Usuario registrado exitosamente. Pendiente de autorizacion por un administrador.",
        user: {
          id: user.id,
          email: user.email,
          nombre_completo: user.nombreCompleto,
          apellidos: user.apellidos,
          role: user.role,
          is_authorized: user.isAuthorized,
          created_at: user.createdAt
        }
      };
    } catch (error) {
      await this.files.removeIfExists(filePath);
      throw error;
    }
  }

  async validateLogin(emailInput: string, password: string, meta: RequestMeta): Promise<User> {
    const email = this.normalizeEmail(emailInput);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !(await argon2.verify(user.passwordHash, password))) {
      await this.audit.log({
        action: AuditAction.login_failed,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { email }
      });
      throw new UnauthorizedException("Credenciales invalidas");
    }

    if (user.role !== "admin" && user.authorizationStatus === "pending") {
      throw new ForbiddenException("Tu cuenta esta pendiente de autorizacion. Contacta al administrador.");
    }

    await this.audit.log({
      action: AuditAction.login_success,
      actorUserId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    return user;
  }

  async issueTokens(user: User, meta: RequestMeta, familyId: string = randomUUID()) {
    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        isAuthorized: user.isAuthorized,
        authorizationStatus: user.authorizationStatus,
        type: "access"
      },
      { secret: appEnv.jwtAccessSecret, expiresIn: appEnv.accessTokenTtlSeconds }
    );

    const refreshToken = randomBytes(48).toString("base64url");
    const session = await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        familyId,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: new Date(Date.now() + appEnv.refreshTokenTtlDays * 24 * 60 * 60 * 1000)
      }
    });

    return { accessToken, refreshToken, session };
  }

  async refresh(refreshToken: string | undefined, meta: RequestMeta) {
    if (!refreshToken) throw new UnauthorizedException("Refresh token requerido");
    const tokenHash = this.hashToken(refreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: { user: true }
    });

    if (!session || session.expiresAt <= new Date()) {
      throw new UnauthorizedException("Refresh token invalido");
    }

    if (session.revokedAt) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      await this.audit.log({
        action: AuditAction.refresh_reused,
        actorUserId: session.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      });
      throw new UnauthorizedException("Refresh token invalido");
    }

    if (session.user.role !== "admin" && session.user.authorizationStatus !== "authorized") {
      throw new UnauthorizedException("Tu cuenta ya no esta autorizada");
    }

    const tokens = await this.issueTokens(session.user, meta, session.familyId);
    await this.prisma.refreshSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), replacedById: tokens.session.id }
    });
    return { user: session.user, ...tokens };
  }

  async logout(refreshToken: string | undefined, actorUserId?: string, meta?: RequestMeta): Promise<void> {
    if (refreshToken) {
      await this.prisma.refreshSession.updateMany({
        where: { tokenHash: this.hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }
    await this.audit.log({
      action: AuditAction.logout,
      actorUserId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent
    });
  }

  async authStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        authorizedBy: true,
        unauthorizedBy: true,
        accessLogs: {
          orderBy: { timestamp: "desc" },
          take: 1,
          include: { manualByAdmin: true }
        }
      }
    });
    if (!user) throw new UnauthorizedException("Usuario no encontrado");
    return {
      user_id: user.id,
      email: user.email,
      nombre_completo: user.nombreCompleto,
      is_super_admin: user.isSuperAdmin,
      password_change_required: user.passwordChangeRequired,
      authorization_status: user.authorizationStatus,
      authorization_info: user.authorizationInfo,
      access_status: accessStatus(user),
      last_access_log: accessLogResponse(user.accessLogs[0]),
      can_login: true,
      can_access_qr: user.authorizationStatus === "authorized",
      authorized_at: user.authorizedAt,
      unauthorized_at: user.unauthorizedAt,
      authorized_by_name: user.authorizedBy ? `${user.authorizedBy.nombreCompleto} ${user.authorizedBy.apellidos}` : null,
      unauthorized_by_name: user.unauthorizedBy ? `${user.unauthorizedBy.nombreCompleto} ${user.unauthorizedBy.apellidos}` : null,
      message: this.statusMessage(user.authorizationStatus, user.authorizationInfo)
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException("Usuario no encontrado");
    const currentMatches = await argon2.verify(user.passwordHash, dto.current_password);
    if (!currentMatches) throw new UnauthorizedException("La contrasena actual no es correcta");
    if (dto.current_password === dto.new_password) {
      throw new ConflictException("La nueva contrasena debe ser diferente a la actual");
    }

    const passwordHash = await argon2.hash(dto.new_password, { type: argon2.argon2id });
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, passwordChangeRequired: false }
    });
    return userResponse(updated);
  }

  private statusMessage(status: string, info: string): string {
    if (status === "authorized") return "Tu cuenta esta autorizada. Tienes acceso completo al sistema.";
    if (status === "unauthorized") return `Tu cuenta ha sido desautorizada. ${info || "Contacta al administrador."}`;
    return "Tu cuenta esta pendiente de autorizacion. Contacta al administrador para obtener acceso completo.";
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private parseAcceptedDocuments(raw: string | undefined): RequiredDocumentKey[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const valid = parsed.filter((item): item is RequiredDocumentKey => REQUIRED_VOLUNTEER_DOCUMENTS.includes(item as RequiredDocumentKey));
      return [...new Set(valid)];
    } catch {
      return [];
    }
  }

  private hasRequiredVolunteerDocuments(acceptedDocuments: RequiredDocumentKey[]): boolean {
    return REQUIRED_VOLUNTEER_DOCUMENTS.every((requiredDocument) => acceptedDocuments.includes(requiredDocument));
  }
}
