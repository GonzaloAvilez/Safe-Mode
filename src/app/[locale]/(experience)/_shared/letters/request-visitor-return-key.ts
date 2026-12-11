import { parseSeal } from "@/lib/parse-seal";
import type { ReturnKeyWithSentence } from "@/app/_components/experience-state/ritual";

export type RequestVisitorReturnKeyResult =
  | ({ type: "created" } & ReturnKeyWithSentence)
  | { type: "unavailable" }
  | { type: "letters_closed" }
  | { type: "error"; reason: "too_many" | "failed" | "offline" };

export type RequestVisitorReturnKeyInput = { entryId: string; locale: string } | { phraseId: string; locale: string };

const FAILED: RequestVisitorReturnKeyResult = { type: "error", reason: "failed" };

function readCreatedSeal(body: unknown): ReturnKeyWithSentence | null {
  if (typeof body !== "object" || body === null) return null;
  const { returnKey, returnKeySentence } = body as { returnKey?: unknown; returnKeySentence?: unknown };
  if (typeof returnKey !== "string" || typeof returnKeySentence !== "string") return null;
  if (parseSeal(returnKey) !== returnKey) return null;
  return { returnKey, sentence: returnKeySentence };
}

export async function requestVisitorReturnKey(input: RequestVisitorReturnKeyInput): Promise<RequestVisitorReturnKeyResult> {
  let response: Response;
  try {
    response = await fetch("/api/return-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...( "entryId" in input ? { entryId: input.entryId } : { phraseId: input.phraseId }), locale: input.locale }),
    });
  } catch {
    return { type: "error", reason: "offline" };
  }

  if (response.status === 201) {
    const seal = readCreatedSeal(await response.json().catch(() => null));
    return seal ? { type: "created", ...seal } : FAILED;
  }
  if (response.status === 404 || response.status === 403) return { type: "unavailable" };
  if (response.status === 503) return { type: "letters_closed" };
  if (response.status === 429) return { type: "error", reason: "too_many" };
  return FAILED;
}
