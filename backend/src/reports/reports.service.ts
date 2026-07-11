import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../common/audit.service";
import {
  CreateReportDto,
  UpdateReportDto,
  SetSectionsDto,
  SetItemsDto,
  SetContentDto,
} from "./dto";

const LIST_PAGE_DEFAULT = 20;
const LIST_PAGE_MAX = 50;

// List payloads stay slim: item `images` hold base64 data URLs and are only
// returned by the single-report GET.
const LIST_ITEM_SELECT = {
  id: true,
  sectionId: true,
  region: true,
  text: true,
  impressionLine: true,
  abnormal: true,
  score: true,
  subpoints: true,
  orderIndex: true,
} as const;

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  // A report may only ever link to a patient the caller owns.
  private async assertPatientOwned(ownerId: string, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, ownerId },
      select: { id: true },
    });
    if (!patient) throw new BadRequestException("Unknown patient");
  }

  async create(ownerId: string, dto: CreateReportDto) {
    if (dto.patientId) await this.assertPatientOwned(ownerId, dto.patientId);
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
    await this.ensureEditable(ownerId, id);
    if (dto.patientId) await this.assertPatientOwned(ownerId, dto.patientId);
    await this.prisma.report.update({
      where: { id },
      data: {
        ...(dto.clinicalInfo !== undefined ? { clinicalInfo: dto.clinicalInfo } : {}),
        ...(dto.patientId !== undefined ? { patientId: dto.patientId || null } : {}),
      },
    });
    return { id };
  }

  private sectionsCreateMany(id: string, dto: SetSectionsDto) {
    return this.prisma.reportSection.createMany({
      data: dto.sections.map((s) => ({
        reportId: id,
        sectionId: s.sectionId,
        name: s.name,
        kind: s.kind === "FINDINGS" ? ("FINDINGS" as const) : ("PROSE" as const),
        grouped: !!s.grouped,
        orderIndex: s.orderIndex,
        html: s.html ?? "",
      })),
    });
  }

  private itemsCreateMany(id: string, dto: SetItemsDto) {
    return this.prisma.reportItem.createMany({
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
    });
  }

  async setSections(ownerId: string, id: string, dto: SetSectionsDto) {
    await this.ensureEditable(ownerId, id);
    await this.prisma.$transaction([
      this.prisma.reportSection.deleteMany({ where: { reportId: id } }),
      this.sectionsCreateMany(id, dto),
    ]);
    return { ok: true };
  }

  async setItems(ownerId: string, id: string, dto: SetItemsDto) {
    await this.ensureEditable(ownerId, id);
    await this.prisma.$transaction([
      this.prisma.reportItem.deleteMany({ where: { reportId: id } }),
      this.itemsCreateMany(id, dto),
    ]);
    return { ok: true };
  }

  // Autosave path: clinicalInfo + sections + items replaced atomically. A save
  // either fully lands or doesn't — no interleaving of two in-flight saves.
  async setContent(ownerId: string, id: string, dto: SetContentDto) {
    await this.ensureEditable(ownerId, id);
    await this.prisma.$transaction([
      ...(dto.clinicalInfo !== undefined
        ? [this.prisma.report.update({ where: { id }, data: { clinicalInfo: dto.clinicalInfo } })]
        : []),
      this.prisma.reportSection.deleteMany({ where: { reportId: id } }),
      this.sectionsCreateMany(id, { sections: dto.sections }),
      this.prisma.reportItem.deleteMany({ where: { reportId: id } }),
      this.itemsCreateMany(id, { items: dto.items }),
    ]);
    return { ok: true };
  }

  async sign(ownerId: string, id: string) {
    const current = await this.ensureOwned(ownerId, id);
    // A FINAL report is immutable — re-signing must not spawn duplicate FINAL
    // versions. Corrections go through a new report / explicit addendum flow.
    if (current.status === "FINAL")
      throw new ConflictException("Report is already signed");
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: { sections: true, items: true },
    });
    // Guarded update: if a concurrent sign won the race, change nothing.
    const [, updated] = await this.prisma.$transaction([
      this.prisma.reportVersion.create({
        data: { reportId: id, status: "FINAL", snapshot: report as any },
      }),
      this.prisma.report.updateMany({
        where: { id, status: { not: "FINAL" } },
        data: { status: "FINAL" },
      }),
    ]);
    if (updated.count === 0) throw new ConflictException("Report is already signed");
    this.audit.log(ownerId, "sign", "report", { reportId: id });
    return { ok: true };
  }

  async get(ownerId: string, id: string) {
    const report = await this.prisma.report.findFirst({
      where: { id, ownerId },
      include: {
        sections: { orderBy: { orderIndex: "asc" } },
        items: { orderBy: { orderIndex: "asc" } },
        patient: true,
      },
    });
    if (!report) throw new NotFoundException("Report not found");
    return report;
  }

  // Cursor-paginated, slim (no base64 images). Fetch a single report for the
  // full payload.
  async list(ownerId: string, opts: { take?: number; cursor?: string } = {}) {
    const take = Math.min(Math.max(opts.take ?? LIST_PAGE_DEFAULT, 1), LIST_PAGE_MAX);
    const reports = await this.prisma.report.findMany({
      where: { ownerId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: take + 1, // one extra row tells us whether a next page exists
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
      include: {
        sections: { orderBy: { orderIndex: "asc" } },
        items: { select: LIST_ITEM_SELECT, orderBy: { orderIndex: "asc" } },
        patient: true,
      },
    });
    const hasMore = reports.length > take;
    const page = hasMore ? reports.slice(0, take) : reports;
    return { reports: page, nextCursor: hasMore ? page[page.length - 1].id : null };
  }

  private async ensureOwned(ownerId: string, id: string) {
    const r = await this.prisma.report.findFirst({ where: { id, ownerId } });
    if (!r) throw new NotFoundException("Report not found");
    return r;
  }

  // A signed (FINAL) report is immutable — content changes need an addendum /
  // a new report, so autosave can never silently rewrite the legal record.
  private async ensureEditable(ownerId: string, id: string) {
    const r = await this.ensureOwned(ownerId, id);
    if (r.status === "FINAL")
      throw new ConflictException("Report is signed and can no longer be edited");
    return r;
  }
}
