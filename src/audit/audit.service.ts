import { Injectable } from "@nestjs/common";
import { AuditAction, Prisma } from "@prisma/client";
import { PrismaService } from "../common/prisma.service";

type AuditInput = {
  action: AuditAction;
  actorUserId?: string;
  targetUserId?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Prisma.InputJsonValue;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        action: input.action,
        actorUserId: input.actorUserId,
        targetUserId: input.targetUserId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        metadata: input.metadata
      }
    });
  }
}

