import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AccessType, AuditAction, QRCode, User } from "@prisma/client";
import { createHmac, randomBytes } from "crypto";
import * as qrcode from "qrcode";
import { AuditService } from "../audit/audit.service";
import { PrismaService } from "../common/prisma.service";
import { appEnv } from "../config/env";
import { KioskGateway } from "./kiosk.gateway";

type Meta = { ipAddress?: string; userAgent?: string };

@Injectable()
export class QRService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly gateway: KioskGateway
  ) {}

  async getOrCreateCurrentQr(): Promise<QRCode> {
    const now = new Date();
    await this.prisma.qRCode.updateMany({
      where: { expiresAt: { lt: now }, isActive: true },
      data: { isActive: false }
    });
    const existing = await this.prisma.qRCode.findFirst({
      where: { isActive: true, expiresAt: { gt: now } },
      orderBy: { expiresAt: "desc" }
    });
    if (existing) return existing;

    return this.prisma.qRCode.create({
      data: {
        code: this.generateCode(),
        expiresAt: new Date(Date.now() + appEnv.qrTtlSeconds * 1000),
        isActive: true
      }
    });
  }

  async currentQrForAdmin() {
    const qr = await this.getOrCreateCurrentQr();
    const qrUrl = this.qrLoginUrl(qr.code);
    return {
      qr_image: await this.qrImage(qrUrl),
      code: qr.code,
      qr_url: qrUrl,
      expires_at: qr.expiresAt
    };
  }

  async currentQrForPublic() {
    const qr = await this.getOrCreateCurrentQr();
    const qrUrl = this.qrLoginUrl(qr.code);
    const remainingSeconds = Math.max(0, Math.floor((qr.expiresAt.getTime() - Date.now()) / 1000));
    const insideCount = await this.prisma.user.count({ where: { isInside: true } });
    this.gateway.setInsideCount(insideCount);
    return {
      code: qr.code,
      qr_url: qrUrl,
      image: `data:image/png;base64,${await this.qrImage(qrUrl)}`,
      expires_at: qr.expiresAt,
      expires_in_seconds: remainingSeconds,
      refresh_interval: appEnv.qrTtlSeconds,
      inside_count: insideCount
    };
  }

  async scan(userId: string, qrCode: string, accessType: "entry" | "exit", meta: Meta) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      await this.broadcastScan("failure");
      throw new NotFoundException("Usuario no encontrado");
    }
    if (user.authorizationStatus !== "authorized") {
      await this.broadcastScan("failure");
      throw new ForbiddenException("Tu cuenta no esta autorizada para usar QR");
    }

    const qr = await this.prisma.qRCode.findFirst({
      where: { code: qrCode, isActive: true }
    });
    if (!qr) {
      await this.broadcastScan("failure");
      throw new NotFoundException("Codigo QR no valido");
    }
    if (qr.expiresAt <= new Date()) {
      await this.broadcastScan("failure");
      throw new BadRequestException("Codigo QR expirado");
    }

    const log = await this.prisma.$transaction(async (tx) => {
      const lastAccess = await tx.accessLog.findFirst({
        where: { userId },
        orderBy: { timestamp: "desc" }
      });

      if (accessType === "entry" && lastAccess?.accessType === AccessType.entry) {
        await this.broadcastScan("failure");
        throw new BadRequestException("Ya tienes una entrada registrada. Debes salir primero.");
      }
      if (accessType === "exit" && (!lastAccess || lastAccess.accessType === AccessType.exit)) {
        await this.broadcastScan("failure");
        throw new BadRequestException("No tienes una entrada registrada. Debes entrar primero.");
      }

      const log = await tx.accessLog.create({
        data: {
          userId,
          qrCodeId: qr.id,
          accessType: accessType === "entry" ? AccessType.entry : AccessType.exit,
          isManual: false
        }
      });
      await tx.user.update({
        where: { id: userId },
        data: { isInside: accessType === "entry" }
      });
      return log;
    });

    await this.audit.log({
      action: AuditAction.qr_scanned,
      actorUserId: userId,
      targetUserId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { accessType, qrCodeId: qr.id }
    });
    await this.broadcastScan("success");
    return {
      message: `${accessType === "entry" ? "Entrada" : "Salida"} registrada exitosamente`,
      access_log: {
        id: log.id,
        access_type: log.accessType,
        timestamp: log.timestamp,
        user_name: `${user.nombreCompleto} ${user.apellidos}`
      },
      access_status: accessType === "entry" ? "in" : "out"
    };
  }

  private generateCode(): string {
    const nonce = randomBytes(32).toString("base64url");
    return createHmac("sha256", appEnv.qrSecret).update(`${Date.now()}:${nonce}`).digest("hex");
  }

  private async qrImage(data: string): Promise<string> {
    const dataUrl = await qrcode.toDataURL(data, { errorCorrectionLevel: "M", margin: 2 });
    return dataUrl.replace(/^data:image\/png;base64,/, "");
  }

  private qrLoginUrl(code: string): string {
    const url = new URL(appEnv.qrLoginUrl);
    url.searchParams.set("qr", code);
    return url.toString();
  }

  private async broadcastScan(status: "success" | "failure") {
    const insideCount = await this.prisma.user.count({ where: { isInside: true } });
    this.gateway.broadcast({ type: "SCAN_RESULT", status, inside_count: insideCount });
  }

  async broadcastInsideCount(status: "success" | "failure" = "success") {
    await this.broadcastScan(status);
  }
}
