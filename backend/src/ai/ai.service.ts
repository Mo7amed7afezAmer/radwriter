import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { GeminiService, SectionDescriptor, StructuredResult } from "./gemini.service";
import { TranscribeDto, StructureDto } from "./dto";

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
    private gemini: GeminiService
  ) {}

  private get useGemini(): boolean {
    return this.config.get<string>("ai.provider") === "gemini" && this.gemini.hasKey();
  }

  // Normalize the client's dynamic section list into the descriptor the Gemini
  // structuring prompt consumes (findings + subpoints carry their stable ids so
  // dictation can update an existing bullet or parameter in place).
  private mapSections(raw?: any[]): SectionDescriptor[] {
    return (raw || []).map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind === "prose" ? "prose" : "findings",
      grouped: !!s.grouped,
      regions: s.regions || [],
      findings: Array.isArray(s.findings) ? s.findings : [],
      subpoints: Array.isArray(s.subpoints) ? s.subpoints : [],
    }));
  }

  private async meter(task: any, status: any, latencyMs: number) {
    try {
      await this.prisma.aiUsage.create({
        data: {
          task,
          model: this.config.get<string>("ai.geminiModel") || "mock",
          status,
          latencyMs,
        },
      });
    } catch {
      /* metering best-effort */
    }
  }

  async transcribe(dto: TranscribeDto): Promise<{ text: string }> {
    const start = Date.now();
    if (!this.useGemini) {
      await this.meter("TRANSCRIBE", "SUCCESS", Date.now() - start);
      // No key → cannot transcribe audio; return empty so the client can
      // prompt the user to type instead.
      return { text: "" };
    }
    try {
      const text = await this.gemini.transcribe(dto.audioBase64, dto.mimeType);
      await this.meter("TRANSCRIBE", "SUCCESS", Date.now() - start);
      return { text };
    } catch (err) {
      this.logger.error(`transcribe failed: ${(err as Error).message}`);
      await this.meter("TRANSCRIBE", "ERROR", Date.now() - start);
      return { text: "" };
    }
  }

  async structure(dto: StructureDto): Promise<{ results: StructuredResult[]; mode: string; model: string }> {
    const start = Date.now();
    const mode = (dto.mode || "CONCISE").toLowerCase();
    const sections = this.mapSections(dto.sections);

    const model = this.config.get<string>("ai.geminiModel") || "gemini-3.1-flash-lite";

    // REAL Gemini structuring only — no demo/heuristic fallback.
    if (!this.useGemini) {
      await this.meter("STRUCTURE", "ERROR", Date.now() - start);
      throw new ServiceUnavailableException("AI is not configured (missing Gemini API key).");
    }
    if (!sections.length) return { results: [], mode, model };

    try {
      const results = await this.gemini.structure(dto.transcript, mode, sections);
      await this.meter("STRUCTURE", "SUCCESS", Date.now() - start);
      return { results, mode, model };
    } catch (err) {
      this.logger.error(`Gemini structure failed: ${(err as Error).message}`);
      await this.meter("STRUCTURE", "ERROR", Date.now() - start);
      throw new ServiceUnavailableException(
        `Structuring failed: ${(err as Error).message}`.slice(0, 200)
      );
    }
  }
}
