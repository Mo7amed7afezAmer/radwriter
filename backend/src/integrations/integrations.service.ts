import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { encryptJson, decryptJson, splitSecrets, maskSecrets } from "../common/crypto";
import { getAdapter } from "./adapters";

@Injectable()
export class IntegrationsService {
  constructor(private prisma: PrismaService, private config: ConfigService) {}

  private get key() {
    return this.config.get<string>("credentialsKey") || "dev-credentials-key";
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

  async list() {
    const rows = await this.prisma.integration.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map((r) => this.redact(this.withSecretKeys(r)));
  }

  private withSecretKeys(row: any) {
    const secrets = row.credentialsEnc ? decryptJson<Record<string, string>>(row.credentialsEnc, this.key) : null;
    return { ...row, _secretKeys: secrets ? Object.keys(secrets) : [] };
  }

  async create(body: any) {
    const { publicCfg, credentialsEnc } = this.store(body);
    const row = await this.prisma.integration.create({
      data: {
        type: String(body.type).toUpperCase() as any,
        name: body.name,
        status: "DISCONNECTED",
        config: publicCfg,
        credentialsEnc,
        enabled: body.enabled ?? true,
      },
    });
    return this.redact(this.withSecretKeys(row));
  }

  async update(id: string, body: any) {
    const existing = await this.prisma.integration.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Integration not found");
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
    return this.redact(this.withSecretKeys(row));
  }

  async remove(id: string) {
    await this.prisma.integration.delete({ where: { id } }).catch(() => null);
    return { ok: true };
  }

  async test(id: string) {
    const row = await this.prisma.integration.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Integration not found");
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
