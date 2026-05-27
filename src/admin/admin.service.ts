import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { AccessType, AuditAction, AuthorizationStatus, Prisma, Role, User } from "@prisma/client";
import * as argon2 from "argon2";
import { Response } from "express";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../common/prisma.service";
import { FilesService } from "../files/files.service";
import { QRService } from "../qr/qr.service";
import { detailedUserResponse } from "../users/user.presenter";
import { AccessLogsDto, AccessLogsExportDto, DemoteAdminDto, ManualAccessDto, ManualExitDto, PendingUsersDto, PromoteAdminDto, SearchUsersDto, UnauthorizeDto } from "./admin.dto";

type Meta = { ipAddress?: string; userAgent?: string };

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly qr: QRService
  ) {}

  async pendingUsers(dto: PendingUsersDto) {
    const page = dto.page ?? 1;
    const perPage = Math.min(dto.per_page ?? 20, 100);
    const role = dto.role_filter || dto.role;
    const where: Prisma.UserWhereInput = {
      authorizationStatus: AuthorizationStatus.pending,
      ...(role ? { role: role as Role } : {})
    };
    return this.paginatedUsers(where, page, perPage);
  }

  async searchUsers(dto: SearchUsersDto) {
    const page = dto.page ?? 1;
    const perPage = Math.min(dto.per_page ?? 20, 100);
    const includePending = dto.include_pending !== "false";
    const where: Prisma.UserWhereInput = {
      ...(dto.category ? { role: dto.category as Role } : {}),
      ...(dto.authorization_status ? { authorizationStatus: dto.authorization_status as AuthorizationStatus } : {}),
      ...(includePending ? {} : { authorizationStatus: AuthorizationStatus.authorized }),
      ...(dto.search
        ? {
            OR: [
              { nombreCompleto: { contains: dto.search, mode: "insensitive" } },
              { apellidos: { contains: dto.search, mode: "insensitive" } },
              { email: { contains: dto.search, mode: "insensitive" } }
            ]
          }
        : {})
    };
    return this.paginatedUsers(where, page, perPage);
  }

  async authorizeUser(userId: string, admin: User, meta: Meta, reauthorize = false) {
    const user = await this.findUser(userId);
    if (user.role === "admin") throw new BadRequestException("No se modifica autorizacion de administradores por este endpoint");
    if (!reauthorize && user.authorizationStatus === "authorized") throw new BadRequestException("El usuario ya esta autorizado");

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        isAuthorized: true,
        authorizationStatus: AuthorizationStatus.authorized,
        authorizationInfo: `${reauthorize ? "Re-autorizado" : "Autorizado"} por ${admin.nombreCompleto} ${admin.apellidos}`,
        authorizedAt: new Date(),
        authorizedById: admin.id,
        unauthorizedAt: null,
        unauthorizedById: null,
        authorizationEvents: {
          create: { actorId: admin.id, status: AuthorizationStatus.authorized, reason: reauthorize ? "Re-autorizacion" : "Autorizacion" }
        }
      }
    });

    await this.audit.log({
      action: reauthorize ? AuditAction.user_reauthorized : AuditAction.user_authorized,
      actorUserId: admin.id,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    return {
      message: reauthorize ? "Usuario re-autorizado exitosamente." : "Usuario autorizado exitosamente.",
      user: detailedUserResponse(updated, { authorizedByName: `${admin.nombreCompleto} ${admin.apellidos}` }),
      action_by: `${admin.nombreCompleto} ${admin.apellidos}`
    };
  }

  async unauthorizeUser(userId: string, dto: UnauthorizeDto, admin: User, meta: Meta) {
    const user = await this.findUser(userId);
    if (user.role === "admin") throw new BadRequestException("No se puede desautorizar a un administrador");
    if (user.authorizationStatus !== "authorized") throw new BadRequestException("El usuario no esta autorizado actualmente");
    const info = `Desautorizado por ${admin.nombreCompleto} ${admin.apellidos}. Razon: ${dto.reason}`;
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        isAuthorized: false,
        authorizationStatus: AuthorizationStatus.unauthorized,
        authorizationInfo: info,
        unauthorizedAt: new Date(),
        unauthorizedById: admin.id,
        authorizationEvents: {
          create: { actorId: admin.id, status: AuthorizationStatus.unauthorized, reason: dto.reason }
        }
      }
    });
    await this.audit.log({
      action: AuditAction.user_unauthorized,
      actorUserId: admin.id,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { reason: dto.reason }
    });
    return {
      message: `Autorizacion removida para ${updated.nombreCompleto} ${updated.apellidos}`,
      user: detailedUserResponse(updated, { unauthorizedByName: `${admin.nombreCompleto} ${admin.apellidos}` }),
      action_by: `${admin.nombreCompleto} ${admin.apellidos}`,
      reason: dto.reason
    };
  }

  async rejectUser(userId: string, admin: User, meta: Meta) {
    const user = await this.findUser(userId);
    if (user.role === "admin") throw new BadRequestException("No se puede eliminar un administrador");
    if (user.authorizationStatus === "authorized") throw new BadRequestException("No se puede rechazar un usuario autorizado");
    const accessLogs = await this.prisma.accessLog.count({ where: { userId } });
    if (accessLogs > 0) throw new BadRequestException("No se puede eliminar un usuario con registros de acceso");

    await this.prisma.user.delete({ where: { id: userId } });
    await this.files.removeIfExists(user.identificationFilePath);
    await this.audit.log({
      action: AuditAction.user_rejected,
      actorUserId: admin.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        rejected_user_id: userId,
        rejected_user_email: user.email
      }
    });
    return { message: `Usuario ${user.nombreCompleto} ${user.apellidos} rechazado y eliminado exitosamente.` };
  }

  async promoteAdmin(userId: string, dto: PromoteAdminDto, admin: User, meta: Meta) {
    await this.verifyAdminPassword(admin, dto.password);
    const user = await this.findUser(userId);
    if (user.id === admin.id) throw new BadRequestException("No puedes modificar tu propia cuenta administrativa");
    if (user.role === Role.admin) throw new BadRequestException("El usuario ya es administrador");
    if (user.authorizationStatus !== AuthorizationStatus.authorized) {
      throw new BadRequestException("Solo se puede hacer administrador a un usuario autorizado");
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        role: Role.admin,
        isAuthorized: true,
        authorizationStatus: AuthorizationStatus.authorized,
        authorizationInfo: `Administrador asignado por ${admin.nombreCompleto} ${admin.apellidos}`,
        authorizedAt: new Date(),
        authorizedById: admin.id
      }
    });
    await this.audit.log({
      action: AuditAction.admin_promoted,
      actorUserId: admin.id,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { previous_role: user.role }
    });
    return {
      message: `${updated.nombreCompleto} ${updated.apellidos} ahora es administrador.`,
      user: detailedUserResponse(updated, { authorizedByName: `${admin.nombreCompleto} ${admin.apellidos}` }),
      action_by: `${admin.nombreCompleto} ${admin.apellidos}`
    };
  }

  async demoteAdmin(userId: string, dto: DemoteAdminDto, admin: User, meta: Meta) {
    if (!admin.isSuperAdmin) throw new ForbiddenException("Solo el superadministrador puede quitar administradores");
    await this.verifyAdminPassword(admin, dto.password);
    const user = await this.findUser(userId);
    if (user.id === admin.id) throw new BadRequestException("El superadministrador no puede quitarse sus propios permisos");
    if (user.role !== Role.admin) throw new BadRequestException("El usuario no es administrador");
    if (user.isSuperAdmin) throw new BadRequestException("No se puede quitar al superadministrador");

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        role: dto.role as Role,
        isSuperAdmin: false,
        authorizationInfo: `Administrador removido por ${admin.nombreCompleto} ${admin.apellidos}`
      }
    });
    await this.audit.log({
      action: AuditAction.admin_demoted,
      actorUserId: admin.id,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { new_role: dto.role }
    });
    return {
      message: `${updated.nombreCompleto} ${updated.apellidos} ya no es administrador.`,
      user: detailedUserResponse(updated),
      action_by: `${admin.nombreCompleto} ${admin.apellidos}`
    };
  }

  async resetUserPassword(userId: string, admin: User) {
    const user = await this.findUser(userId);
    if (user.role === Role.admin || user.isSuperAdmin) {
      throw new BadRequestException("Solo se permite recuperar contrasena de usuarios no administradores");
    }
    if (user.id === admin.id) {
      throw new BadRequestException("No puedes recuperar tu propia contrasena desde este endpoint");
    }

    const temporaryPassword = this.buildTemporaryPassword();
    const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangeRequired: true
        }
      });
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    });

    return {
      message: `Contrasena temporal generada para ${user.nombreCompleto} ${user.apellidos}`,
      temporary_password: temporaryPassword,
      user_id: user.id
    };
  }

  async identificationFile(userId: string, admin: User, response: Response, meta: Meta) {
    const user = await this.findUser(userId);
    if (!user.identificationFilePath) throw new NotFoundException("Fotografia de identificacion no encontrada");
    const file = await this.files.readPrivateFile(user.identificationFilePath);
    await this.audit.log({
      action: AuditAction.identification_viewed,
      actorUserId: admin.id,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    response.setHeader("Content-Type", this.files.contentType(user.identificationFilePath));
    response.setHeader("Cache-Control", "no-store");
    return response.send(file);
  }

  async stats() {
    const [total, authorized, pending, groups] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { authorizationStatus: AuthorizationStatus.authorized } }),
      this.prisma.user.count({ where: { authorizationStatus: AuthorizationStatus.pending } }),
      this.prisma.user.groupBy({ by: ["role"], _count: { role: true } })
    ]);
    const usersByRole = Object.fromEntries(Object.values(Role).map((role) => [role, 0]));
    for (const group of groups) usersByRole[group.role] = group._count.role;
    return { users_total: total, users_authorized: authorized, users_pending: pending, users_by_role: usersByRole };
  }

  async accessLogs(dto: AccessLogsDto) {
    const { start, end } = this.dateRange(dto.date, dto.date_from, dto.date_to);
    const page = dto.page ?? 1;
    const perPage = Math.min(dto.per_page ?? 50, 100);
    const where: Prisma.AccessLogWhereInput = {
      timestamp: { gte: start, lte: end },
      ...(dto.access_type ? { accessType: dto.access_type as AccessType } : {}),
      ...(dto.role ? { user: { role: dto.role as Role } } : {})
    };
    const allLogs = await this.prisma.accessLog.findMany({ where, orderBy: { timestamp: "asc" } });
    const totalEntries = allLogs.filter((log) => log.accessType === AccessType.entry).length;
    const totalExits = allLogs.filter((log) => log.accessType === AccessType.exit).length;
    const userStatus = new Map<string, boolean>();
    for (const log of allLogs) userStatus.set(log.userId, log.accessType === AccessType.entry);
    const logs = await this.prisma.accessLog.findMany({
      where,
      include: { user: true, manualByAdmin: true },
      orderBy: { timestamp: "desc" },
      skip: (page - 1) * perPage,
      take: perPage
    });
    return {
      total_entries: totalEntries,
      total_exits: totalExits,
      currently_inside: [...userStatus.values()].filter(Boolean).length,
      logs: logs.map((log) => ({
        id: log.id,
        user_id: log.userId,
        user_name: `${log.user.nombreCompleto} ${log.user.apellidos}`,
        user_email: log.user.email,
        qr_code_id: log.qrCodeId,
        access_type: log.accessType,
        timestamp: log.timestamp,
        notes: log.notes,
        is_manual: log.isManual,
        manual_by_admin_id: log.manualByAdminId,
        manual_by_admin_name: log.manualByAdmin ? `${log.manualByAdmin.nombreCompleto} ${log.manualByAdmin.apellidos}` : null
      }))
    };
  }

  async usersInside() {
    const users = await this.prisma.user.findMany({
      where: { isInside: true },
      include: {
        accessLogs: {
          orderBy: { timestamp: "desc" },
          take: 1
        }
      },
      orderBy: { nombreCompleto: "asc" }
    });
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      nombre_completo: user.nombreCompleto,
      apellidos: user.apellidos,
      role: user.role,
      profile_photo_url: user.profilePhotoPath ? `/profile/photo/${user.id}` : null,
      access_status: "in",
      entry_time: user.accessLogs[0]?.timestamp ?? null,
      entry_id: user.accessLogs[0]?.id ?? null
    }));
  }

  async manualExit(userId: string, dto: ManualExitDto, admin: User, meta: Meta) {
    return this.manualAccess(userId, { ...dto, access_type: "exit" }, admin, meta);
  }

  async manualAccess(userId: string, dto: ManualAccessDto, admin: User, meta: Meta) {
    const user = await this.findUser(userId);
    if (dto.access_type === "entry" && user.isInside) throw new BadRequestException("El usuario ya tiene una entrada registrada");
    if (dto.access_type === "exit" && !user.isInside) throw new BadRequestException("El usuario no tiene una entrada registrada");
    const currentQr = await this.qr.getOrCreateCurrentQr();
    const adminName = `${admin.nombreCompleto} ${admin.apellidos}`;
    const accessType = dto.access_type === "entry" ? AccessType.entry : AccessType.exit;
    const log = await this.prisma.$transaction(async (tx) => {
      const created = await tx.accessLog.create({
        data: {
          userId,
          qrCodeId: currentQr.id,
          accessType,
          notes: dto.notes || `${accessType === AccessType.entry ? "Entrada" : "Salida"} registrada manualmente por ${adminName}`,
          isManual: true,
          manualByAdminId: admin.id
        }
      });
      await tx.user.update({
        where: { id: userId },
        data: { isInside: accessType === AccessType.entry }
      });
      return created;
    });
    await this.audit.log({
      action: AuditAction.manual_exit,
      actorUserId: admin.id,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    await this.qr.broadcastInsideCount("success");
    return {
      message: `${accessType === AccessType.entry ? "Entrada" : "Salida"} registrada manualmente para ${user.nombreCompleto} ${user.apellidos}`,
      access_log: {
        id: log.id,
        user_name: `${user.nombreCompleto} ${user.apellidos}`,
        access_type: log.accessType,
        timestamp: log.timestamp,
        is_manual: log.isManual,
        notes: log.notes,
        manual_by_admin_id: admin.id,
        manual_by_admin_name: adminName
      },
      access_status: accessType === AccessType.entry ? "in" : "out"
    };
  }

  async accessLogsCsv(dto: AccessLogsExportDto) {
    const { start, end } = this.dateRange(undefined, dto.date_from, dto.date_to);
    const where: Prisma.AccessLogWhereInput = {
      timestamp: { gte: start, lte: end },
      ...(dto.access_type ? { accessType: dto.access_type as AccessType } : {}),
      ...(dto.role || dto.include_pending === "false"
        ? {
            user: {
              ...(dto.role ? { role: dto.role as Role } : {}),
              ...(dto.include_pending === "false" ? { authorizationStatus: AuthorizationStatus.authorized } : {})
            }
          }
        : {})
    };
    const logs = await this.prisma.accessLog.findMany({
      where,
      include: { user: true, manualByAdmin: true },
      orderBy: { timestamp: "desc" }
    });
    const rows = logs.map((log) => ({
      access_log_id: log.id,
      user_id: log.user.id,
      email: log.user.email,
      nombre_completo: log.user.nombreCompleto,
      apellidos: log.user.apellidos,
      direccion: log.user.direccion,
      edad: log.user.edad,
      telefono: log.user.telefono,
      role: log.user.role,
      authorization_status: log.user.authorizationStatus,
      access_status: log.user.isInside ? "in" : "out",
      access_type: log.accessType,
      timestamp: log.timestamp.toISOString(),
      is_manual: log.isManual ? "true" : "false",
      manual_by_admin_name: log.manualByAdmin ? `${log.manualByAdmin.nombreCompleto} ${log.manualByAdmin.apellidos}` : "",
      notes: log.notes ?? ""
    }));
    return this.toCsv(rows);
  }

  private async paginatedUsers(where: Prisma.UserWhereInput, page: number, perPage: number) {
    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: {
          accessLogs: {
            orderBy: { timestamp: "desc" },
            take: 1,
            include: { manualByAdmin: true }
          }
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * perPage,
        take: perPage
      })
    ]);
    return { users: users.map((user) => detailedUserResponse(user)), total, page, per_page: perPage, total_pages: Math.ceil(total / perPage) };
  }

  private async findUser(id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("Usuario no encontrado");
    return user;
  }

  private async verifyAdminPassword(admin: User, password: string) {
    if (!(await argon2.verify(admin.passwordHash, password))) {
      throw new UnauthorizedException("La contrasena del administrador no es correcta");
    }
  }

  private dateRange(date?: string, dateFrom?: string, dateTo?: string) {
    if (dateFrom || dateTo) {
      const from = dateFrom ? this.mexicoDayRangeUtc(dateFrom).start : new Date("1970-01-01T00:00:00.000Z");
      const to = dateTo ? this.mexicoDayRangeUtc(dateTo).end : new Date();
      return { start: from, end: to };
    }

    if (!date) {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
      return this.mexicoDayRangeUtc(today);
    }

    return this.mexicoDayRangeUtc(date);
  }

  private mexicoDayRangeUtc(dateInput: string) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
    if (!match) throw new BadRequestException("Formato de fecha invalido. Use YYYY-MM-DD");

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dayCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      Number.isNaN(dayCheck.getTime()) ||
      dayCheck.getUTCFullYear() !== year ||
      dayCheck.getUTCMonth() !== month - 1 ||
      dayCheck.getUTCDate() !== day
    ) {
      throw new BadRequestException("Formato de fecha invalido. Use YYYY-MM-DD");
    }

    // The dashboard operates in America/Mexico_City time (UTC-06:00).
    const start = new Date(Date.UTC(year, month - 1, day, 6, 0, 0, 0));
    const end = new Date(Date.UTC(year, month - 1, day + 1, 5, 59, 59, 999));
    return { start, end };
  }

  private toCsv(rows: Record<string, unknown>[]) {
    const headers = [
      "access_log_id",
      "user_id",
      "email",
      "nombre_completo",
      "apellidos",
      "direccion",
      "edad",
      "telefono",
      "role",
      "authorization_status",
      "access_status",
      "access_type",
      "timestamp",
      "is_manual",
      "manual_by_admin_name",
      "notes"
    ];
    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    return [headers.join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\r\n");
  }

  private buildTemporaryPassword() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Mexico_City",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).formatToParts(new Date());
    const day = parts.find((part) => part.type === "day")?.value ?? "01";
    const month = parts.find((part) => part.type === "month")?.value ?? "01";
    const year = parts.find((part) => part.type === "year")?.value ?? "1970";
    return `${day}${month}${year}CDSL`;
  }
}
