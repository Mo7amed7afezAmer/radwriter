import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { encryptJson, decryptJson, splitSecrets, maskSecrets } from "../common/crypto";
import { getAdapter } from "./adapters";
import { hasPermission } from "../common/guards";
import { JwtUser } from "../common/decorators";
import { AuditService } from "../common/audit.service";

@Injectable()
export class IntegrationsService {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private audit: AuditService
  ) {}

  private get key() {
    return this.config.get<string>("credentialsKey") || "dev-credentials-key";
  }

  // Admins manage every integration; radiologists only their own.
  private ownerFilter(user: JwtUser) {
    return hasPermission(user.permissions, "manage:integrations") ? {} : { ownerId: user.id };
  }

  // Never return plaintext credentials to the client.
  private redact(integration: any) {
    const secretKeys: string[] = integration._secretKeys || [];
    const { credentialsEnc, ...rest } = integration;
    return {
      id: rest.id,
      type: String(rest.type).toLowerCase(),
      name: rest.name,
      status: String(rest.status).toLowerCase(),
      enabled: rest.enabled,
      lastSyncAt: rest.lastSyncAt,
      config: maskSecrets(rest.config || {}, secretKeys),
    };
  }

  private store(input: any) {
    const { publicCfg, secrets } = splitSecrets(input.config || {});
    return {
      publicCfg,
      secretKeys: Object.keys(secrets),
      credentialsEnc: Object.keys(secrets).length ? encryptJson(secrets, this.key) : null,
    };
  }

  private async findOwned(id: string, user: JwtUser) {
    const row = await this.prisma.integration.findFirst({
      where: { id, ...this.ownerFilter(user) },
    });
    if (!row) throw new NotFoundException("Integration not found");
    return row;
  }

  async list(user: JwtUser) {
    const rows = await this.prisma.integration.findMany({
      where: this.ownerFilter(user),
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.redact(this.withSecretKeys(r)));
  }

  private withSecretKeys(row: any) {
    const secrets = row.credentialsEnc ? decryptJson<Record<string, string>>(row.credentialsEnc, this.key) : null;
    return { ...row, _secretKeys: secrets ? Object.keys(secrets) : [] };
  }

  async create(user: JwtUser, body: any) {
    const { publicCfg, credentialsEnc } = this.store(body);
    const row = await this.prisma.integration.create({
      data: {
        ownerId: user.id,
        type: String(body.type).toUpperCase() as any,
        name: body.name,
        status: "DISCONNECTED",
        config: publicCfg,
        credentialsEnc,
        enabled: body.enabled ?? true,
      },
    });
    this.audit.log(user.id, "create", "integration", { integrationId: row.id, type: row.type });
    return this.redact(this.withSecretKeys(row));
  }

  async update(user: JwtUser, id: string, body: any) {
    const existing = await this.findOwned(id, user);
    const { publicCfg, credentialsEnc } = this.store({
      config: { ...(existing.config as any), ...(body.config || {}) },
    });
    const row = await this.prisma.integration.update({
      where: { id },
      data: {
        name: body.name ?? existing.name,
        enabled: body.enabled ?? existing.enabled,
        config: publicCfg,
        ...(credentialsEnc ? { credentialsEnc } : {}),
        ...(body.status ? { status: String(body.status).toUpperCase() as any } : {}),
      },
    });
    this.audit.log(user.id, "update", "integration", { integrationId: id });
    return this.redact(this.withSecretKeys(row));
  }

  async remove(user: JwtUser, id: string) {
    await this.findOwned(id, user);
    await this.prisma.integration.delete({ where: { id } });
    this.audit.log(user.id, "delete", "integration", { integrationId: id });
    return { ok: true };
  }

  async test(user: JwtUser, id: string) {
    const row = await this.findOwned(id, user);
    const secrets = row.credentialsEnc ? decryptJson<Record<string, string>>(row.credentialsEnc, this.key) : {};
    const adapter = getAdapter(row.type, { ...(row.config as any), ...(secrets || {}) });
    const ok = await adapter.test();
    await this.prisma.integration.update({
      where: { id },
      data: { status: ok ? "CONNECTED" : "ERROR", lastSyncAt: new Date() },
    });
    return { ok };
  }
}
