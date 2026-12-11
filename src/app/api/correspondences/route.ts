import { startCorrespondence, type StartCorrespondenceResult } from "@/lib/correspondences";
import { LETTER_MAX_LENGTH } from "@/lib/letters";
import { botGuard, lettersOpenGuard, textLengthGuard } from "@/lib/public-submission-guards";
import { isLetterRateLimited } from "@/lib/rate-limit";
import { readJsonObject } from "@/lib/request-body";
import { getRequestIp } from "@/lib/request-ip";
import { getRequestReturnKey } from "@/lib/request-return-key";
import { getOrCreateSessionId } from "@/lib/session";
import { resolveLocale } from "@/lib/locale";
import { isUuid } from "@/lib/uuid";

const STATUS_BY_RESULT: Record<StartCorrespondenceResult["type"], number> = {
  started: 201, // `letter.type` in the body says what happened to the letter itself
  entry_not_found: 404,
  phrase_not_connectable: 403,
  return_key_not_recognized: 401,
  return_key_not_confirmed: 403,
  own_phrase: 403,
};

// ADR-004 #211 and #212: a visitor starts a correspondence by writing the first letter. Mirror
// sends entryId and Observe sends phraseId, both with locale. They already kept and confirmed
// their seal (POST /api/return-key, then /api/return-key/confirm), and it goes in
// "Authorization: Bearer <seal>", never in the URL. Trying again with the same seal writes into
// the same correspondence.
export async function POST(request: Request) {
  const closed = await lettersOpenGuard();
  if (closed) return closed;

  const ip = getRequestIp(request);
  const sessionId = await getOrCreateSessionId();

  if (await isLetterRateLimited({ ip, sessionId })) {
    return Response.json({ error: "too many requests" }, { status: 429 });
  }

  const returnKey = getRequestReturnKey(request);
  if (!returnKey) return Response.json({ error: "return key required" }, { status: 401 });

  const body = await readJsonObject(request);
  if (!body) return Response.json({ error: "body must be a JSON object" }, { status: 400 });

  const blocked = botGuard(ip, body.honeypot, body.formRenderedAt) ?? textLengthGuard(body.text, LETTER_MAX_LENGTH);
  if (blocked) return blocked;

  // textLengthGuard above only lets a non-empty string through.
  const text = body.text as string;
  const locale = resolveLocale(body.locale);
  if (!locale) return Response.json({ error: "locale doesn't have the correct value" }, { status: 400 });

  const result = isUuid(body.entryId)
    ? await startCorrespondence({ entryId: body.entryId, sessionId, returnKey, body: text })
    : isUuid(body.phraseId)
      ? await startCorrespondence({ phraseId: body.phraseId, locale, returnKey, body: text })
      : null;
  if (!result) return Response.json({ error: "entryId or phraseId must be a uuid" }, { status: 400 });

  return Response.json(result, { status: STATUS_BY_RESULT[result.type] });
}
