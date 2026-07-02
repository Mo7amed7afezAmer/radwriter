import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { getAdapter } from "../integrations/adapters";

@Injectable()
export class PatientsService {
  constructor(private prisma: PrismaService) {}

  async list(source?: string) {
    if (source === "integration") {
      // Pull the worklist from the first connected, enabled integration.
      const integration = await this.prisma.integration.findFirst({
        where: { status: "CONNECTED", enabled: true },
      });
      if (!integration) return [];
      const adapter = getAdapter(integration.type, integration.config as any);
      const worklist = await adapter.fetchWorklist();
      return worklist.map((p) => ({ ...p, source: "integration" as const }));
    }
    return this.prisma.patient.findMany({ orderBy: { createdAt: "desc" } });
  }

  async create(dto: any) {
    return this.prisma.patient.create({
      data: {
        name: dto.name,
        mrn: dto.mrn,
        dob: dto.dob || null,
        sex: dto.sex || null,
        accession: dto.accession || null,
        studyDescription: dto.studyDescription || null,
        modality: dto.modality || null,
        status: dto.status || "Scheduled",
        source: "LOCAL",
      },
    });
  }
}
