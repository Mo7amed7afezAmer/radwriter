import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import {
  CreateReportDto,
  UpdateReportDto,
  SetSectionsDto,
  SetItemsDto,
} from "./dto";

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async create(ownerId: string, dto: CreateReportDto) {
    const report = await this.prisma.report.create({
      data: {
        ownerId,
        studyDescription: dto.studyDescription,
        modality: dto.modality,
        bodyPart: dto.bodyPart,
        clinicalInfo: dto.clinicalInfo ?? "", // set in code (no literal default)
        patientId: dto.patientId || null,
        templateId: dto.templateId || null,
      },
    });
    return { id: report.id };
  }

  async update(ownerId: string, id: string, dto: UpdateReportDto) {
    await this.ensureOwned(ownerId, id);
    await this.prisma.report.update({
      where: { id },
      data: {
        ...(dto.clinicalInfo !== undefined ? { clinicalInfo: dto.clinicalInfo } : {}),
        ...(dto.patientId !== undefined ? { patientId: dto.patientId } : {}),
      },
    });
    return { id };
  }

  async setSections(ownerId: string, id: string, dto: SetSectionsDto) {
    await this.ensureOwned(ownerId, id);
    await this.prisma.$transaction([
      this.prisma.reportSection.deleteMany({ where: { reportId: id } }),
      this.prisma.reportSection.createMany({
        data: dto.sections.map((s) => ({
          reportId: id,
          sectionId: s.sectionId,
          name: s.name,
          kind: s.kind === "FINDINGS" ? "FINDINGS" : "PROSE",
          grouped: !!s.grouped,
          orderIndex: s.orderIndex,
          html: s.html ?? "",
        })),
      }),
    ]);
    return { ok: true };
  }

  async setItems(ownerId: string, id: string, dto: SetItemsDto) {
    await this.ensureOwned(ownerId, id);
    await this.prisma.$transaction([
      this.prisma.reportItem.deleteMany({ where: { reportId: id } }),
      this.prisma.reportItem.createMany({
        data: dto.items.map((it) => ({
          reportId: id,
          sectionId: it.sectionId,
          region: it.region,
          text: it.text,
          impressionLine: it.impressionLine ?? "",
          abnormal: !!it.abnormal,
          score: it.score || null,
          images: (it.images as any) ?? undefined,
          subpoints: (it.subpoints as any) ?? undefined,
          orderIndex: it.orderIndex,
        })),
      }),
    ]);
    return { ok: true };
  }

  async sign(ownerId: string, id: string) {
    await this.ensureOwned(ownerId, id);
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: { sections: true, items: true },
    });
    await this.prisma.$transaction([
      this.prisma.reportVersion.create({
        data: { reportId: id, status: "FINAL", snapshot: report as any },
      }),
      this.prisma.report.update({ where: { id }, data: { status: "FINAL" } }),
    ]);
    this.audit.log(ownerId, "sign", "report", { reportId: id });
    return { ok: true };
  }

  async list(ownerId: string) {
    return this.prisma.report.findMany({
      where: { ownerId },
      orderBy: { updatedAt: "desc" },
      include: { sections: { orderBy: { orderIndex: "asc" } }, items: true, patient: true },
    });
  }

  private async ensureOwned(ownerId: string, id: string) {
    const r = await this.prisma.report.findFirst({ where: { id, ownerId } });
    if (!r) throw new NotFoundException("Report not found");
    return r;
  }
}
