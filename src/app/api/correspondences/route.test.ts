import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { startCorrespondenceMock, isLetterRateLimitedMock, isSuspectedBotMock, isLettersOpenMock } = vi.hoisted(() => ({
  startCorrespondenceMock: vi.fn(),
  isLetterRateLimitedMock: vi.fn(),
  isSuspectedBotMock: vi.fn(),
  isLettersOpenMock: vi.fn(),
}));

vi.mock("@/lib/correspondences", () => ({ startCorrespondence: startCorrespondenceMock }));
vi.mock("@/lib/settings", () => ({ isLettersOpen: isLettersOpenMock }));
// letters.ts is loaded for real (the route uses its LETTER_MAX_LENGTH); these stop its
// imports from building real Supabase/OpenAI clients at load time.
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/openai", () => ({ moderateText: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ isLetterRateLimited: isLetterRateLimitedMock, isRateLimited: vi.fn() }));
vi.mock("@/lib/bot-protection", () => ({ isSuspectedBot: isSuspectedBotMock }));
vi.mock("@/lib/logging", () => ({ logRequestOutcome: vi.fn() }));
vi.mock("@/lib/session", () => ({ getOrCreateSessionId: vi.fn().mockResolvedValue("session-1") }));
vi.mock("@/lib/request-ip", () => ({ getRequestIp: vi.fn().mockReturnValue("203.0.113.10") }));

const { POST } = await import("@/app/api/correspondences/route");

const ENTRY_ID = "6f1c2c8e-8a7b-4c1e-9d5a-2b3c4d5e6f70";
const PHRASE_ID = "7f2d3c9e-9b8c-4d2e-a6f1-3c4d5e6f7081";
const VALID = { entryId: ENTRY_ID, text: "Gracias por tu frase.", honeypot: "", formRenderedAt: 0 };

const SEAL = "48213 39017 56229";

function start(body: unknown, authorization: string | null = `Bearer ${SEAL}`) {
  return startWithRawBody(JSON.stringify(body), authorization);
}

function startWithRawBody(raw: string, authorization: string | null = `Bearer ${SEAL}`) {
  const headers = new Headers();
  if (authorization !== null) headers.set("authorization", authorization);
  return POST(new Request("http://localhost/api/correspondences", { method: "POST", headers, body: raw }));
}

beforeEach(() => {
  isLettersOpenMock.mockResolvedValue(true);
  isLetterRateLimitedMock.mockResolvedValue(false);
  isSuspectedBotMock.mockReturnValue(false);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/correspondences", () => {
  it("starts a correspondence with the seal from the Authorization header and answers 201", async () => {
    const started = { type: "started", correspondenceId: "c1", letter: { type: "held" } };
    startCorrespondenceMock.mockResolvedValueOnce(started);

    const response = await start(VALID);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(started);
    expect(startCorrespondenceMock).toHaveBeenCalledWith({
      entryId: ENTRY_ID,
      sessionId: "session-1",
      returnKey: SEAL,
      body: VALID.text,
    });
  });

  it("starts a correspondence for a phrase selected directly in Observe", async () => {
    const started = { type: "started", correspondenceId: "c1", letter: { type: "held" } };
    startCorrespondenceMock.mockResolvedValueOnce(started);

    const response = await start({ ...VALID, entryId: undefined, phraseId: PHRASE_ID, locale: "es" });

    expect(response.status).toBe(201);
    expect(startCorrespondenceMock).toHaveBeenCalledWith({
      phraseId: PHRASE_ID,
      locale: "es",
      returnKey: SEAL,
      body: VALID.text,
    });
  });

  it.each([
    ["no Authorization header", null],
    ["another auth scheme", `Basic ${SEAL}`],
  ])("answers 401 and starts nothing with %s", async (_label, authorization) => {
    const response = await start(VALID, authorization);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "return key required" });
    expect(startCorrespondenceMock).not.toHaveBeenCalled();
  });

  it("checks the seal is present before reading the body", async () => {
    const response = await startWithRawBody("{", null);

    expect(response.status).toBe(401);
  });

  it.each([
    [{ type: "entry_not_found" }, 404],
    [{ type: "phrase_not_connectable" }, 403],
    [{ type: "return_key_not_recognized" }, 401],
    [{ type: "return_key_not_confirmed" }, 403],
    [{ type: "own_phrase" }, 403],
    [{ type: "started", correspondenceId: "c1", letter: { type: "rejected", reason: "moderation" } }, 201],
  ])("maps %j to %s", async (result, status) => {
    startCorrespondenceMock.mockResolvedValueOnce(result);

    const response = await start(VALID);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(result);
  });

  it("answers 503 and starts nothing while letters are closed, before spending any rate limit", async () => {
    isLettersOpenMock.mockResolvedValueOnce(false);

    const response = await start(VALID);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "letters are closed" });
    expect(isLetterRateLimitedMock).not.toHaveBeenCalled();
    expect(startCorrespondenceMock).not.toHaveBeenCalled();
  });

  it("answers 429 and starts nothing when rate limited", async () => {
    isLetterRateLimitedMock.mockResolvedValueOnce(true);

    expect((await start(VALID)).status).toBe(429);
    expect(startCorrespondenceMock).not.toHaveBeenCalled();
  });

  it("answers 429 and starts nothing for a suspected bot", async () => {
    isSuspectedBotMock.mockReturnValueOnce(true);

    expect((await start(VALID)).status).toBe(429);
    expect(startCorrespondenceMock).not.toHaveBeenCalled();
  });

  it.each([
    ["empty text", { ...VALID, text: "   " }],
    ["text over 1200 characters", { ...VALID, text: "a".repeat(1201) }],
    ["missing entryId", { ...VALID, entryId: undefined }],
    ["entryId that isn't a uuid", { ...VALID, entryId: "entry-1" }],
  ])("answers 400 and starts nothing for %s", async (_label, body) => {
    expect((await start(body)).status).toBe(400);
    expect(startCorrespondenceMock).not.toHaveBeenCalled();
  });

  it.each([
    ["malformed JSON", "{"],
    ["a null body", "null"],
    ["an array body", JSON.stringify([VALID])],
  ])("answers 400 (not 500) and starts nothing for %s", async (_label, raw) => {
    const response = await startWithRawBody(raw);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "body must be a JSON object" });
    expect(startCorrespondenceMock).not.toHaveBeenCalled();
  });

  it("accepts a letter of exactly 1200 characters", async () => {
    startCorrespondenceMock.mockResolvedValueOnce({ type: "entry_not_found" });

    expect((await start({ ...VALID, text: "a".repeat(1200) })).status).not.toBe(400);
  });
});
