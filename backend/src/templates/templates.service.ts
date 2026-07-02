import { Injectable, Logger } from "@nestjs/common";
import * as mammoth from "mammoth";
import { PrismaService } from "../prisma/prisma.service";
import { GeminiService, RawTemplateSection } from "../ai/gemini.service";

@Injectable()
export class TemplatesService {
  private readonly logger = new Logger(TemplatesService.name);
  constructor(private prisma: PrismaService, private gemini: GeminiService) {}

  async extract(fileBase64: string): Promise<{ text: string }> {
    try {
      const buffer = Buffer.from(fileBase64, "base64");
      const result = await mammoth.extractRawText({ buffer });
      return { text: result.value || "" };
    } catch (err) {
      this.logger.error(`docx extract failed: ${(err as Error).message}`);
      return { text: "" };
    }
  }

  // AI-analyze raw template text into the dynamic section model. Returns an
  // empty array when no key / on error, so the client falls back to its parser.
  async analyze(text: string): Promise<{ sections: RawTemplateSection[]; ai: boolean }> {
    if (!text?.trim() || !this.gemini.hasKey()) return { sections: [], ai: false };
    try {
      const sections = await this.gemini.analyzeTemplate(text);
      return { sections, ai: sections.length > 0 };
    } catch (err) {
      this.logger.error(`template analyze failed: ${(err as Error).message}`);
      return { sections: [], ai: false };
    }
  }

  async list() {
    return this.prisma.template.findMany({
      include: { sections: { include: { findings: true }, orderBy: { orderIndex: "asc" } } },
      orderBy: { updatedAt: "desc" },
    });
  }

  // Persist a parsed template + its dynamic sections (§14).
  async save(ownerId: string, body: any) {
    const { name, modality, bodyPart, sections = [] } = body || {};
    const template = await this.prisma.template.create({
      data: {
        name,
        modality,
        bodyPart,
        ownerId,
        sections: {
          create: sections.map((s: any, i: number) => ({
            name: s.name,
            kind: s.kind === "findings" ? "FINDINGS" : "PROSE",
            grouped: !!s.grouped,
            orderIndex: i,
            defaultProse: s.defaultProse ?? null,
            normalImpression: s.normalImpression ?? null,
            isConclusion: !!s.isConclusion,
            findings: {
              create: (s.findings || []).map((f: any, fi: number) => ({
                region: f.region ?? "",
                normalText: f.normalText ?? "",
                orderIndex: fi,
              })),
            },
          })),
        },
      },
      include: { sections: { include: { findings: true } } },
    });
    return template;
  }
}
