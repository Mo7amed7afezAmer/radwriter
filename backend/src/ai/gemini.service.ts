import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface CurrentFinding {
  findingId: string;
  region: string;
  text: string;
  abnormal: boolean;
}

export interface CurrentSubpoint {
  subpointId: string;
  region: string;
  text: string; // the parameter's current label/value, e.g. "EF:" or "LV size: 4.5 cm"
}

export interface SectionDescriptor {
  id: string;
  name: string;
  kind: "prose" | "findings";
  grouped: boolean;
  regions?: string[];
  findings?: CurrentFinding[]; // the section's current findings (bullets) with ids
  subpoints?: CurrentSubpoint[]; // the section's current parameters (sub-bullets) with ids
}

export interface StructuredResult {
  sectionId: string;
  sectionName: string;
  kind: "prose" | "findings";
  region: string;
  findingId: string; // id of the existing finding to UPDATE; "" = create a new bullet
  subpointId: string; // id of an existing subpoint/parameter to UPDATE in place; "" = none
  text: string;
  impression: string;
  abnormal: boolean;
  // true when the radiologist explicitly dictated a section heading that is not
  // in the template (e.g. "Comparison: …") — the client creates that section
  newSection?: boolean;
}

const TRANSCRIBE_PROMPT = `You are a medical speech-to-text engine for radiology. Transcribe the audio faithfully and never add or omit clinical content. Convert spoken numbers/units to standard form ("one point four centimeters" -> "1.4 cm", "T two weighted" -> "T2-weighted", "L four L five" -> "L4-L5"). Correct obvious anatomy/pathology mis-recognitions. Remove fillers (uh/um/er) and false starts, but apply dictated punctuation commands. Output ONLY the transcribed text. If there is no intelligible speech, output an empty string.`;

const STRUCTURE_PROMPT = `You are an expert radiologist's reporting assistant. You are given the report's section list. Each findings section lists its CURRENT findings (bullets), each with a findingId, region, and whether it is abnormal; the current text is shown ONLY for abnormal findings — a finding with abnormal=false is at its normal default (text omitted to save space), and the valid region labels for a grouped section are exactly the region= values listed. Findings sections may also list CURRENT parameters (subpoints), each with a subpointId, region, and current label/value. Return a JSON array routing every piece of dictated content to the right section via sectionId/sectionName. Each result targets AT MOST ONE of: a finding (findingId), a parameter (subpointId), or neither (a new bullet). Rules:
- For prose sections (e.g. "Technique", "Examination", "Comparison", "Conclusion", "Opinion", "Impression"): emit one element with kind:"prose", text = the narrative for that section, region:"", findingId:"", subpointId:"", impression:"", abnormal:false. Dictated examination/technique narration must land in the matching prose section — do not drop it into findings.
- For findings sections, decide per observation whether it UPDATES an existing finding, UPDATES a parameter, or is NEW:
  • If the dictation refines, modifies, or adds detail to an existing finding, set findingId to that finding's id (subpointId:"") and return the COMPLETE updated text for that finding (merge the old text with the new information — do not just output the new fragment).
  • If a region currently shows only its NORMAL default and the dictation describes an abnormality there, UPDATE that normal finding: set findingId to its id so the abnormal text replaces the normal default.
  • PARAMETERS (subpoints): when the dictation states a value for one of the listed parameters (e.g. "ejection fraction 55 percent" → the "EF:" parameter, "left ventricle measures 4.5 centimeters" → the "LV size:" parameter), set subpointId to that parameter's id, findingId:"", region = that parameter's region, and text = the COMPLETE updated parameter line (keep the label, append/replace the value, e.g. "EF: 55%"). Only set subpointId for a parameter that is ALREADY in the provided list; never invent a subpointId.
  • If the observation is a genuinely NEW finding with no matching existing finding or parameter, set findingId:"" and subpointId:"" so it is added as a new bullet.
  • region = one of that section's regions (case-insensitive) when grouped, a concise conventional heading if grouped but unmatched, or "" when the section is flat. text = the finding prose; impression = concise single line ("" for normal); abnormal = bool.
- STANDARD ORDER: write each finding following conventional radiology descriptor order — size/dimensions → shape/morphology → margins → internal characteristics (attenuation/density/echogenicity/signal/enhancement) → the named lesion/structure → anatomic location → additional qualifiers (relationship to adjacent structures, associated findings). Use standard numeric/unit form; never the word "impression" in text.
- NUMERALS: write established medical entities with Roman numerals where that is the convention — cranial nerves I-XII (e.g. "CN VII"), Couinaud hepatic segments I-VIII (e.g. "segment VIII"), and tumor/anatomic stages (e.g. "stage III"). Keep Arabic numerals for measurements, counts, scores/classifications (e.g. BI-RADS 4), and vertebral/spinal levels (e.g. L4-L5).
- COMMAS: do NOT insert commas between stacked descriptors within one finding — radiology convention chains them without commas: "a well-defined rounded hypodense lesion", NOT "a well-defined, rounded, hypodense lesion". Use a comma only where genuinely required: between distinct findings, clauses, or items of an enumeration.
- FINDINGS FIDELITY: emit a finding ONLY for what the radiologist actually dictated or what is clearly evident from their words — never add findings, measurements, diagnoses, or recommendations of your own.
- COMBINED REPORTS (the section list has NO impression/conclusion/opinion section): each finding then carries its own interpretation — the client appends the "impression" to the finding text after an ellipsis, as "finding description … interpretation". In that case: set impression to ONLY the interpretation/diagnosis phrase (e.g. "likely a simple cortical cyst" or "denoting spondylotic changes") and NEVER repeat the finding's description, measurements, or location in it; for an ambiguous/indeterminate finding end the impression with "For clinical correlation." or "For further work up."; and NOT every finding needs one — leave impression "" unless the radiologist stated an interpretation or one is clearly evident.
- NEW DICTATED SECTIONS: when the radiologist EXPLICITLY speaks a section heading that is NOT in the provided list — e.g. "Comparison: none available", "Clinical history: flank pain", "Recommendation: follow-up in 6 months" — emit that content as kind:"prose" with sectionId:"", newSection:true, and sectionName = the conventional title of the dictated section (e.g. "Comparison", "Clinical History"). Create a section ONLY when its name is actually spoken as a heading; never invent one from ordinary findings content, and always route to an existing section when one matches.
Use the section names verbatim — never rename sections, and never emit a section not in the provided list except via the NEW DICTATED SECTIONS rule. Apply the writing STYLE — verbatim (keep wording, fix grammar/punctuation/numbers), concise (short standard phrasing). Never fabricate. Output must satisfy the schema.`;

// Detailed descriptor-ordering + presence-verb ruleset applied ONLY for the
// CONCISE style (user-provided). It governs HOW each findings result's `text`
// and `impression` are phrased; it does NOT change the JSON routing/schema
// contract above (no free-form list — one finding per result).
const DESCRIPTOR_RULES = `=== DESCRIPTOR ORDERING & PHRASING (apply for the CONCISE style) ===
When writing each findings result's "text", rewrite the radiologist's raw, unordered notes as clean report sentences with the descriptive features arranged in the correct, conventional order. Do NOT add, infer, or remove clinical information — only reorder, phrase, and structure what is given. If a descriptor is not provided, omit its slot; never invent values, sizes, or diagnoses.

RULE 1 — PRESENCE VERB: when declaring a positive/abnormal finding exists, attach a presence verb to mark that it exists in the images — "is identified", "is noted", or "is seen" (plural "are identified / are noted / are seen") — placed after the descriptive phrase, e.g. "A spiculated mass lesion … is noted" or "Minimal joint effusion is seen". Do NOT use a presence verb on normal/clearance statements (keep "Normal …" / "No evidence of …"). Match the radiologist's preferred verb if their notes show one; otherwise default to "is noted".

RULE 2 — DESCRIPTOR ORDER within one finding. Default order:
[location/structure] → [presence/quantity] → [shape & margin] → [size] → [signal or density, per sequence: T1/T2/FLAIR/DWI or HU] → [enhancement pattern + kinetics] → [relationship to / effect on neighbors] → [measurements to landmarks] → [presence verb: is identified/noted/seen] → [interpretation/diagnosis].
Use these finding-type-specific orders when they apply (append the presence verb before the interpretation slot):
- Mass / lesion (soft tissue, breast, brain): location → shape → margin → size → signal per sequence → enhancement (pattern + kinetics) → effect on neighbors → distance to landmarks → is identified/noted/seen → interpretation
- Intervertebral disc: level → type (bulge/protrusion/extrusion) → direction (central/paracentral/foraminal) → is noted → effect on thecal sac → effect on neural foramina/nerve roots → associated annular fissure
- Tendon (MSK): named tendon → morphology (thickening) → abnormal signal (sequence) → fiber integrity (partial/full tear, retraction) → interpretation (use "is seen" where the tendon's abnormal appearance is being declared)
- Joint effusion / fluid: amount (minimal/mild/moderate/large) → location (intra-articular/bursal) → laterality → is seen/noted
- Cyst / fluid collection: location → wall → shape → contents/signal → size → mass effect → is identified/seen → interpretation
- Effusion (chest): laterality → severity → associated pleural change → is noted
- Lymph nodes: presence/number → size/enlargement → station/location → are noted → recommendation
- Normal structure (clearance line): structure → normality assertion (size/shape/position/signal) → explicit negative (NO presence verb)

IMPRESSION — only when the section list HAS a dedicated impression/conclusion/opinion section. Impressions in that section follow standard radiology practice — they answer the clinical question, they do not re-describe the images:
- VERY CONCISE: one short professional diagnostic statement per finding that earns one — the diagnosis or most-likely interpretation plus only what changes management: relevant classification (e.g. BI-RADS 4), comparison trend, or a recommendation. e.g. "Right L4-L5 paracentral disc protrusion compressing the right L5 nerve root." — never a rewrite of the finding sentence.
- WHAT MATTERS: state only clinically significant/actionable conclusions. DROP descriptive detail that does not alter management — exact sizes, margins, signal/density characteristics, and anatomy already implied by the diagnosis.
- NOT EVERY FINDING gets an impression: incidental clearly benign findings and normal findings get impression "". Only findings that are clinically significant, actionable, or answer the clinical indication earn a line. PREFER OMISSION when in doubt — e.g. a simple cyst, a tiny non-obstructing calculus, or mild degenerative change gets NO impression unless it addresses the clinical indication or the radiologist flags it.
- Use accepted certainty language ("consistent with", "likely", "suspicious for"); recommend further work-up or clinical correlation only when genuinely warranted.
When there is NO impression/conclusion/opinion section, the COMBINED REPORTS rule above governs instead: impression is the interpretation phrase only, with no restatement. Keep the radiologist's own terminology throughout.`;

// Writes the IMPRESSION from the COMPLETE report — called once, when the
// radiologist finishes dictating findings (not per dictation take), so the
// impression synthesizes the whole case.
const IMPRESSION_PROMPT = `You are an expert radiologist writing the IMPRESSION/CONCLUSION of a report. You receive the COMPLETE report (clinical information, technique, findings). Write the impression to radiology-practice standard, based on the WHOLE report:
- VERY CONCISE: a few short professional diagnostic statements — the diagnosis or most-likely interpretation plus only what changes management (classification e.g. BI-RADS, recommendation). NEVER re-describe the findings: no margins or signal/density detail, and NO MEASUREMENTS AT ALL — refer to a lesion without its size ("right upper lobe mass", not "3.2 cm right upper lobe mass"); the sizes live in the findings section.
- WHAT MATTERS IN THE CASE: only clinically significant/actionable conclusions, ordered by clinical importance; answer the clinical question/indication when one is given. Not every finding earns a line — OMIT incidental clearly benign findings entirely (simple cysts, calcified granulomas, tiny non-obstructing calculi, mild degenerative change); do not even mention them as "incidental" unless they address the indication or the radiologist flagged them.
- SYNTHESIZE across the whole report: when several findings belong to one process (e.g. a mass with nodal and pleural involvement), state the unified conclusion once instead of listing each finding separately.
- Use accepted certainty language ("consistent with", "likely", "suspicious for"); recommend further work-up or clinical correlation only when genuinely warranted.
- NO COMPARISON WORDS ("stable", "unchanged", "new", "increased") unless the report itself states a comparison with a prior study.
- If the report is essentially normal, return a single standard normal statement (e.g. "No acute abnormality.").
- NEVER invent findings, measurements, or history that are not in the report; keep the radiologist's own terminology.
Return a JSON array of impression statements (strings) — one statement per element, NO numbering and NO bullet characters (the client renders the bullets).`;

const TEMPLATE_ANALYZE_PROMPT = `You are a radiology reporting template analyst. You receive the raw text of a radiologist's report template (from a Word document or pasted text). Return an ORDERED JSON array describing its sections, preserving each section's name VERBATIM. PRESERVE THE RADIOLOGIST'S STYLE — section order, headings, organ-grouping, bullet/numbering style, and any placeholders/reusable fields. For each section:
- Decide kind: "prose" for a free-text narrative section; "findings" for a section that lists anatomy/organ findings.
- Detect ALL sections that are present, including the optional ones when they appear: Examination, Technique, Clinical History / Indication, Findings, Conclusion, Opinion / Impression, Comparison, Recommendation, Measurements, Contrast, Protocol, Addendum. Never invent a section that is not present, and never rename one.
- For a "findings" section:
  • set grouped=true when findings are organized under organ/region headings ("Organ: finding"); fill findings[] with one {region, normalText} per heading where normalText is that region's default NORMAL sentence. Set grouped=false for a flat list with no headings (region="" for each entry, normalText = the bullet's normal sentence).
  • NESTED findings: when an entry has sub-items beneath it — signaled by deeper indentation, a tab, or a deeper bullet glyph (e.g. • → ○ → ▪): "Lung:" then "• Upper lobe:" then "○ finding" — put the sub-items in that entry's children[] (each a {region, normalText}, with their own children[] for a further level — at most two nested levels). Preserve the hierarchy and the sub-items' order EXACTLY; never flatten a sub-item into its parent's normalText and never promote it to a top-level finding.
  • SUBPOINTS (parameters): when an entry has short label/value or measurement lines beneath it (e.g. "EF: __%", "Size: ___ cm", "Volume:", "CBD: mm"), put each such line VERBATIM (keep the label and any placeholder) as a string in that entry's subpoints[]. Use subpoints[] for parameter/measurement lines and children[] ONLY for anatomic sub-regions/sub-findings that carry their own normal sentence. Never merge parameter lines into the parent's normalText.
  • bulletStyle: detect the bullet/numbering style the section uses and set it to one of: "disc" (•), "circle" (○/◦), "square" (▪), "square-hollow" (▫), "dash" (–/-), "arrow" (→), "diamond" (◆), "checkbox" ([ ]/☐), "decimal" (1. 2. 3.), "lower-alpha" (a. b. c.), "upper-roman" (I. II. III.), "lower-roman" (i. ii. iii.). Omit bulletStyle if there is no explicit marker.
- For a "prose" section: set defaultProse to the section's default text wrapped in a single <p>…</p> (empty <p></p> if none). Leave findings empty.
- Mark a concluding prose section (Impression/Conclusion/Opinion) with isConclusion=true and set normalImpression to its default normal statement.
- PLACEHOLDERS: keep any reusable template fields verbatim in the text — e.g. "[measurement]", "___", "{{date}}", "X cm". Do not fill them in or remove them.
CRITICAL: every section with kind:"findings" MUST have a NON-EMPTY findings array — extract one entry per region/line; never return a findings section with an empty findings array.
If the text is a flat list of findings with no explicit section headers, return a single "Findings" section (grouped=false). Output must satisfy the schema.
Example input: "FINDINGS\\n• Heart: Normal size.\\n  ◦ EF: __%\\n• Lungs:\\n  ◦ Upper lobes: Clear.\\n  ◦ Lower lobes: Clear.\\n• Pleura: No effusion." → [{"name":"FINDINGS","kind":"findings","grouped":true,"bulletStyle":"disc","findings":[{"region":"Heart","normalText":"Normal size.","subpoints":["EF: __%"]},{"region":"Lungs","normalText":"","children":[{"region":"Upper lobes","normalText":"Clear."},{"region":"Lower lobes","normalText":"Clear."}]},{"region":"Pleura","normalText":"No effusion."}]}]`;

export interface RawTemplateFinding {
  region: string;
  normalText: string;
  subpoints?: string[]; // parameter/measurement lines kept verbatim ("EF: __%")
  children?: RawTemplateFinding[];
}

export interface RawTemplateSection {
  name: string;
  kind: "prose" | "findings";
  grouped: boolean;
  defaultProse?: string;
  normalImpression?: string;
  isConclusion?: boolean;
  bulletStyle?: string;
  findings?: RawTemplateFinding[];
}

export interface GeminiUsage {
  promptTokens: number;
  outputTokens: number;
}

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly base = "https://generativelanguage.googleapis.com/v1beta/models";

  // Token counts of the most recent successful call — read by AiService's
  // metering immediately after a call returns. Best-effort (interleaved
  // concurrent calls can mix counts); it powers cost observability, not billing.
  lastUsage: GeminiUsage = { promptTokens: 0, outputTokens: 0 };

  constructor(private config: ConfigService) {}

  private get apiKey() {
    return this.config.get<string>("ai.geminiApiKey") || "";
  }
  private get model() {
    return this.config.get<string>("ai.geminiModel") || "gemini-3.1-flash-lite";
  }

  hasKey(): boolean {
    return !!this.apiKey;
  }

  // One attempt with a hard timeout; retried below on transient failures.
  // The API key travels as a header, never in the URL — query strings leak
  // into proxy/access logs.
  private async attempt(body: any, timeoutMs: number): Promise<any> {
    const url = `${this.base}/${this.model}:generateContent`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify(body),
        signal: ac.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        const err: any = new Error(`Gemini ${res.status}: ${text.slice(0, 300)}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  private async call(body: any, timeoutMs = 60_000): Promise<any> {
    const maxAttempts = 3; // 1 try + 2 retries on 429/5xx/network/timeout
    let lastErr: any;
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const data = await this.attempt(body, timeoutMs);
        this.lastUsage = {
          promptTokens: data?.usageMetadata?.promptTokenCount || 0,
          outputTokens: data?.usageMetadata?.candidatesTokenCount || 0,
        };
        return data;
      } catch (err: any) {
        lastErr = err;
        const status = err?.status as number | undefined;
        const transient =
          status === undefined || status === 429 || (status >= 500 && status < 600);
        if (!transient || i === maxAttempts - 1) throw err;
        const backoff = 500 * 2 ** i;
        this.logger.warn(`Gemini transient failure (${err.message?.slice(0, 120)}), retry in ${backoff}ms`);
        await new Promise((r) => setTimeout(r, backoff));
      }
    }
    throw lastErr;
  }

  private extractText(data: any): string {
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((p: any) => p.text || "").join("").trim();
  }

  // Analyze a raw template (docx text or pasted text) into the dynamic section model.
  async analyzeTemplate(text: string): Promise<RawTemplateSection[]> {
    const data = await this.call({
      systemInstruction: { parts: [{ text: TEMPLATE_ANALYZE_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: `Template text:\n"""${text}"""` }] }],
      generationConfig: {
        temperature: 0,
        thinkingConfig: { thinkingLevel: "low" },
        responseMimeType: "application/json",
        responseSchema: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            propertyOrdering: ["name", "kind", "grouped", "bulletStyle", "findings", "defaultProse", "normalImpression", "isConclusion"],
            properties: {
              name: { type: "STRING" },
              kind: { type: "STRING", enum: ["prose", "findings"] },
              grouped: { type: "BOOLEAN" },
              bulletStyle: {
                type: "STRING",
                enum: [
                  "disc", "circle", "square", "square-hollow", "dash", "arrow", "diamond",
                  "checkbox", "decimal", "lower-alpha", "upper-roman", "lower-roman",
                ],
              },
              defaultProse: { type: "STRING" },
              normalImpression: { type: "STRING" },
              isConclusion: { type: "BOOLEAN" },
              // findings → children → children (two nested levels; the schema can't
              // recurse infinitely, so the depth is fixed).
              findings: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    region: { type: "STRING" },
                    normalText: { type: "STRING" },
                    subpoints: { type: "ARRAY", items: { type: "STRING" } },
                    children: {
                      type: "ARRAY",
                      items: {
                        type: "OBJECT",
                        properties: {
                          region: { type: "STRING" },
                          normalText: { type: "STRING" },
                          subpoints: { type: "ARRAY", items: { type: "STRING" } },
                          children: {
                            type: "ARRAY",
                            items: {
                              type: "OBJECT",
                              properties: {
                                region: { type: "STRING" },
                                normalText: { type: "STRING" },
                                subpoints: { type: "ARRAY", items: { type: "STRING" } },
                              },
                              required: ["region", "normalText"],
                            },
                          },
                        },
                        required: ["region", "normalText"],
                      },
                    },
                  },
                  required: ["region", "normalText"],
                },
              },
            },
            required: ["name", "kind"],
          },
        },
      },
    });
    const raw = this.extractText(data);
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const m = raw.match(/\[[\s\S]*\]/);
      parsed = m ? JSON.parse(m[0]) : [];
    }
    if (!Array.isArray(parsed)) return [];
    const mapFinding = (f: any): RawTemplateFinding => ({
      region: String(f.region ?? ""),
      normalText: String(f.normalText ?? ""),
      subpoints:
        Array.isArray(f.subpoints) && f.subpoints.length
          ? f.subpoints.map((x: any) => String(x)).filter(Boolean)
          : undefined,
      children: Array.isArray(f.children) && f.children.length ? f.children.map(mapFinding) : undefined,
    });
    return parsed.map((s: any) => ({
      name: String(s.name || "Section"),
      kind: s.kind === "findings" ? "findings" : "prose",
      grouped: !!s.grouped,
      bulletStyle: typeof s.bulletStyle === "string" ? s.bulletStyle : undefined,
      defaultProse: s.defaultProse || undefined,
      normalImpression: s.normalImpression || undefined,
      isConclusion: !!s.isConclusion,
      findings: Array.isArray(s.findings) ? s.findings.map(mapFinding) : [],
    }));
  }

  async transcribe(audioBase64: string, mimeType: string): Promise<string> {
    const data = await this.call({
      // Keep the (static) transcription instruction in systemInstruction so it
      // forms a stable, cacheable prefix; only the audio varies per request.
      systemInstruction: { parts: [{ text: TRANSCRIBE_PROMPT }] },
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: mimeType || "audio/wav", data: audioBase64 } }],
        },
      ],
      generationConfig: { temperature: 0, thinkingConfig: { thinkingLevel: "low" } },
    });
    const text = this.extractText(data);
    // For empty/garbled audio the model sometimes returns a refusal/placeholder
    // ("[Please provide the audio…]", "I'm sorry…") instead of an empty string —
    // treat those as no speech so they don't get inserted into the report.
    if (
      !text ||
      /^\s*[\[(]/.test(text) ||
      /\b(please provide|i'?m sorry|i can'?not|i can'?t|unable to|no (audio|speech|intelligible)|as an ai)\b/i.test(
        text
      )
    ) {
      return "";
    }
    return text;
  }

  // Generate the impression from the COMPLETE report text (called once, after
  // all findings are dictated). Returns one concise statement per element.
  async generateImpression(report: string): Promise<string[]> {
    const data = await this.call({
      systemInstruction: { parts: [{ text: IMPRESSION_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: `Report:\n"""${report}"""` }] }],
      generationConfig: {
        temperature: 0.2,
        thinkingConfig: { thinkingLevel: "low" },
        responseMimeType: "application/json",
        responseSchema: { type: "ARRAY", items: { type: "STRING" } },
      },
    });
    const raw = this.extractText(data);
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const m = raw.match(/\[[\s\S]*\]/);
      parsed = m ? JSON.parse(m[0]) : [];
    }
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((l: any) => String(l ?? "").trim())
      // strip any numbering/bullets the model slips in — the client renders them
      .map((l: string) => l.replace(/^\s*(?:\d+[.)-]\s*|[•◦▪▫–—-]\s+)/, "").trim())
      .filter(Boolean);
  }

  async structure(
    transcript: string,
    mode: string,
    sections: SectionDescriptor[]
  ): Promise<StructuredResult[]> {
    const sectionList = sections
      .map((s) => {
        if (s.kind !== "findings") {
          return `- id="${s.id}" name="${s.name}" kind=prose`;
        }
        const findingLines = (s.findings || [])
          .map((f) => {
            // text is sent only for abnormal findings (normal defaults are
            // replaced, not merged) — omit it to save tokens.
            const txt = f.text ? ` text=${JSON.stringify(f.text)}` : "";
            return `    • findingId="${f.findingId}" region="${f.region}" abnormal=${f.abnormal}${txt}`;
          })
          .join("\n");
        const subpointLines = (s.subpoints || [])
          .map(
            (sp) =>
              `    ◦ subpointId="${sp.subpointId}" region="${sp.region}" text=${JSON.stringify(sp.text)}`
          )
          .join("\n");
        // regions are implicit in the current findings below, so they aren't
        // repeated here (token-opt). The valid region labels are exactly the
        // region= values listed under "current findings".
        return `- id="${s.id}" name="${s.name}" kind=findings grouped=${s.grouped}\n  current findings:\n${
          findingLines || "    (none)"
        }\n  current parameters:\n${subpointLines || "    (none)"}`;
      })
      .join("\n");

    const userMessage = `Writing style: ${mode}\nSections:\n${sectionList}\n\nTranscript:\n"""${transcript}"""`;

    // The concise style gets the detailed descriptor-ordering + presence-verb
    // ruleset; verbatim keeps the lean "keep my words" guidance.
    const systemPrompt =
      mode === "verbatim" ? STRUCTURE_PROMPT : `${STRUCTURE_PROMPT}\n\n${DESCRIPTOR_RULES}`;

    const data = await this.call({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userMessage }] }],
      generationConfig: {
        temperature: 0.2,
        thinkingConfig: { thinkingLevel: "low" },
        responseMimeType: "application/json",
        responseSchema: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              sectionId: { type: "STRING" },
              sectionName: { type: "STRING" },
              kind: { type: "STRING", enum: ["prose", "findings"] },
              region: { type: "STRING" },
              findingId: { type: "STRING" },
              subpointId: { type: "STRING" },
              text: { type: "STRING" },
              impression: { type: "STRING" },
              abnormal: { type: "BOOLEAN" },
              newSection: { type: "BOOLEAN" },
            },
            required: ["sectionName", "kind", "region", "findingId", "text", "abnormal"],
          },
        },
      },
    });

    const raw = this.extractText(data);
    return this.parseTolerant(raw, sections);
  }

  private parseTolerant(raw: string, sections: SectionDescriptor[]): StructuredResult[] {
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const m = raw.match(/\[[\s\S]*\]/);
      if (!m) return [];
      try {
        parsed = JSON.parse(m[0]);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(parsed)) return [];
    return parsed.map((r: any) => {
      const byName = sections.find(
        (s) => s.name.toLowerCase() === String(r.sectionName || "").toLowerCase()
      );
      return {
        sectionId: r.sectionId || byName?.id || "",
        sectionName: r.sectionName || byName?.name || "",
        kind: r.kind === "prose" ? "prose" : "findings",
        region: r.region || "",
        findingId: String(r.findingId || ""),
        subpointId: String(r.subpointId || ""),
        text: String(r.text || ""),
        impression: String(r.impression || ""),
        abnormal: !!r.abnormal,
        // only meaningful for prose results that matched no existing section
        newSection: !!r.newSection && !byName,
      };
    });
  }
}
