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
