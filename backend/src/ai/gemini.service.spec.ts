import { ConfigService } from "@nestjs/config";
import { GeminiService } from "./gemini.service";

// Unit tests for the Gemini client's production robustness: retry/backoff on
// transient failures, fail-fast on client errors, and refusal filtering in
// transcription. `fetch` is mocked — no real network.

function makeService(): GeminiService {
  const config = {
    get: (key: string) =>
      ({ "ai.geminiApiKey": "test-key", "ai.geminiModel": "gemini-test" })[key] || "",
  } as unknown as ConfigService;
  return new GeminiService(config);
}

function geminiResponse(text: string) {
  return {
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
  };
}

describe("GeminiService.call (via transcribe)", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it("retries transient 429/5xx failures and succeeds", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429, text: async () => "rate limited" })
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => "overloaded" })
      .mockResolvedValueOnce(geminiResponse("The lungs are clear."));
    global.fetch = fetchMock as any;

    const svc = makeService();
    await expect(svc.transcribe("QUJD", "audio/wav")).resolves.toBe("The lungs are clear.");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 15_000);

  it("does NOT retry non-transient 4xx errors", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 400, text: async () => "bad request" });
    global.fetch = fetchMock as any;

    const svc = makeService();
    await expect(svc.transcribe("QUJD", "audio/wav")).rejects.toThrow("Gemini 400");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after exhausting retries", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 500, text: async () => "boom" });
    global.fetch = fetchMock as any;

    const svc = makeService();
    await expect(svc.transcribe("QUJD", "audio/wav")).rejects.toThrow("Gemini 500");
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 try + 2 retries
  }, 15_000);
});

describe("GeminiService.transcribe refusal filtering", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it.each([
    "[Please provide the audio file]",
    "I'm sorry, I cannot transcribe that.",
    "No intelligible speech detected.",
    "",
  ])("maps model refusal/placeholder %j to an empty transcript", async (refusal) => {
    global.fetch = jest.fn().mockResolvedValue(geminiResponse(refusal)) as any;
    const svc = makeService();
    await expect(svc.transcribe("QUJD", "audio/wav")).resolves.toBe("");
  });

  it("passes real transcripts through untouched", async () => {
    global.fetch = jest.fn().mockResolvedValue(geminiResponse("A 1.4 cm nodule at L4-L5.")) as any;
    const svc = makeService();
    await expect(svc.transcribe("QUJD", "audio/wav")).resolves.toBe("A 1.4 cm nodule at L4-L5.");
  });
});

describe("GeminiService.structure routing contract", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  const sections = [
    {
      id: "tech",
      name: "Technique",
      kind: "prose" as const,
      grouped: false,
      text: "CT chest without contrast.",
    },
    {
      id: "abd",
      name: "Abdominal Findings",
      kind: "findings" as const,
      grouped: true,
      findings: [
        { findingId: "liver-1", region: "Liver", text: "Existing lesion.", abnormal: true },
      ],
      subpoints: [{ subpointId: "ef-1", region: "Cardiac Function", text: "EF:" }],
    },
    {
      id: "chest",
      name: "Chest Findings",
      kind: "findings" as const,
      grouped: true,
      findings: [{ findingId: "lung-1", region: "Lungs", text: "", abnormal: false }],
      subpoints: [],
    },
  ];

  it("uses a compact tuple map and a fully required output contract", async () => {
    const fetchMock = jest.fn().mockResolvedValue(geminiResponse("[]"));
    global.fetch = fetchMock as any;
    const svc = makeService();

    await svc.structure("No focal pulmonary opacity.", "concise", sections);

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    const message = body.contents[0].parts[0].text as string;
    expect(message).toContain(
      'map=[["tech","Technique","p","CT chest without contrast."]'
    );
    expect(message).toContain('["liver-1","Liver",1,"Existing lesion."]');
    expect(message).toContain('["lung-1","Lungs",0,""]');
    expect(message).not.toContain("current findings");
    expect(body.generationConfig.responseSchema.items.required).toEqual(
      expect.arrayContaining(["sectionId", "subpointId", "impression", "newSection"])
    );
  });

  it("canonicalizes valid IDs and rejects stale or ambiguous targets", async () => {
    const raw = JSON.stringify([
      {
        sectionId: "chest",
        sectionName: "Chest Findings",
        kind: "findings",
        region: "Lungs",
        findingId: "liver-1",
        subpointId: "",
        text: "Existing lesion now measures 2 cm.",
        impression: "",
        abnormal: true,
        newSection: false,
      },
      {
        sectionId: "abd",
        sectionName: "Abdominal Findings",
        kind: "findings",
        region: "Liver",
        findingId: "stale-id",
        subpointId: "",
        text: "Unsafe stale update.",
        impression: "",
        abnormal: true,
        newSection: false,
      },
      {
        sectionId: "abd",
        sectionName: "Abdominal Findings",
        kind: "findings",
        region: "Liver",
        findingId: "liver-1",
        subpointId: "ef-1",
        text: "Unsafe multi-target update.",
        impression: "",
        abnormal: true,
        newSection: false,
      },
      {
        sectionId: "missing",
        sectionName: "Missing",
        kind: "findings",
        region: "",
        findingId: "",
        subpointId: "",
        text: "Unsafe fallback.",
        impression: "",
        abnormal: true,
        newSection: false,
      },
    ]);
    global.fetch = jest.fn().mockResolvedValue(geminiResponse(raw)) as any;

    const result = await makeService().structure("update the liver lesion", "concise", sections);

    expect(result).toEqual([
      expect.objectContaining({
        sectionId: "abd",
        sectionName: "Abdominal Findings",
        region: "Liver",
        findingId: "liver-1",
      }),
    ]);
  });
});

describe("GeminiService document-tree routing contract", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  const document = {
    type: "doc",
    children: [
      { id: "heading-findings", type: "heading", attrs: { level: 2 }, children: [{ type: "text", text: "FINDINGS" }] },
      {
        id: "list-1",
        type: "bulletList",
        children: [
          {
            id: "item-lungs",
            type: "listItem",
            children: [
              {
                id: "paragraph-lungs",
                type: "paragraph",
                children: [
                  { type: "text", text: "Lungs:", marks: ["bold"] },
                  { type: "text", text: " Clear bilaterally." },
                ],
              },
            ],
          },
        ],
      },
      { id: "heading-impression", type: "heading", attrs: { level: 2 }, children: [{ type: "text", text: "IMPRESSION" }] },
      { id: "paragraph-impression", type: "paragraph", children: [{ type: "text", text: "No acute abnormality." }] },
    ],
  };

  it("sends the complete hierarchical tree in compact form and asks only for node edits", async () => {
    const fetchMock = jest.fn().mockResolvedValue(geminiResponse("[]"));
    global.fetch = fetchMock as any;

    await makeService().structureDocument("7 mm right upper lobe nodule", "concise", document);

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    const message = body.contents[0].parts[0].text as string;
    expect(message).toContain('"i":"heading-findings","a":{"level":2}');
    expect(message).toContain('"i":"paragraph-lungs"');
    expect(message).toContain('"x":"Lungs:","m":["bold"]');
    expect(message).toContain('"i":"paragraph-impression"');
    expect(message).not.toContain("sectionId");
    expect(body.generationConfig.responseSchema.items.required).toEqual([
      "targetNodeId",
      "operation",
      "text",
    ]);
  });

  it("adds the user's customization to the text structuring prompt", async () => {
    const fetchMock = jest.fn().mockResolvedValue(geminiResponse("[]"));
    global.fetch = fetchMock as any;

    await makeService().structureDocument(
      "7 mm right upper lobe nodule",
      "concise",
      document,
      "Put measurements after the finding and use complete sentences."
    );

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    const systemPrompt = body.systemInstruction.parts[0].text as string;
    const userMessage = body.contents[0].parts[0].text as string;
    expect(systemPrompt).toContain("USER TEXT STRUCTURING PREFERENCES");
    expect(systemPrompt).toContain(
      'preference="Put measurements after the finding and use complete sentences."'
    );
    expect(userMessage).not.toContain("Put measurements after the finding");
  });

  it("accepts exact compatible ids and rejects stale, heading, duplicate, and repeated targets", async () => {
    const raw = JSON.stringify([
      { targetNodeId: "paragraph-lungs", operation: "replace", text: "A 7 mm nodule is present." },
      { targetNodeId: "missing", operation: "replace", text: "Unsafe." },
      { targetNodeId: "heading-impression", operation: "replace", text: "Unsafe heading edit." },
      { targetNodeId: "paragraph-lungs", operation: "insertAfter", text: "Second edit to same target." },
      { targetNodeId: "list-1", operation: "insertAfter", text: "Mediastinum is unremarkable." },
    ]);
    global.fetch = jest.fn().mockResolvedValue(geminiResponse(raw)) as any;

    await expect(
      makeService().structureDocument("dictation", "concise", document)
    ).resolves.toEqual([
      { targetNodeId: "paragraph-lungs", operation: "replace", text: "A 7 mm nodule is present." },
      { targetNodeId: "list-1", operation: "insertAfter", text: "Mediastinum is unremarkable." },
    ]);
  });
});
