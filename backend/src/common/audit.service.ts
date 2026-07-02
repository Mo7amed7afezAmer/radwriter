import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

// Writes AuditLog rows. Fire-and-forget: an audit failure must never break the
// user-facing operation, but it is logged so operators notice.
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private prisma: PrismaService) {}

  log(userId: string | null, action: string, resource: string, meta?: Record<string, unknown>) {
    this.prisma.auditLog
      .create({ data: { userId, action, resource, meta: (meta as any) ?? undefined } })
      .catch((e) => this.logger.error(`audit write failed: ${action} ${resource}`, e?.stack));
  }
}
