import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { getAdapter } from "../integrations/adapters";
import { JwtUser } from "../common/decorators";
import { CreatePatientDto } from "./dto";

@Injectable()
export class PatientsService {
  constructor(private prisma: PrismaService) {}

  // Patients are PHI: every query is scoped to the calling user. There is no
  // cross-account patient visibility, admin or otherwise.
  async list(user: JwtUser, source?: string) {
    if (source === "integration") {
      // Pull the worklist from the CALLER's connected, enabled integration —
      // never another user's RIS.
      const integration = await this.prisma.integration.findFirst({
        where: { status: "CONNECTED", enabled: true, ownerId: user.id },
      });
      if (!integration) return [];
      const adapter = getAdapter(integration.type, integration.config as any);
      const worklist = await adapter.fetchWorklist();
      return worklist.map((p) => ({ ...p, source: "integration" as const }));
    }
    return this.prisma.patient.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: "desc" },
    });
  }

  async create(user: JwtUser, dto: CreatePatientDto) {
    return this.prisma.patient.create({
      data: {
        ownerId: user.id,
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
