import { supabaseAdmin } from "@/lib/supabase";
import { resolveLocale } from "@/lib/locale";

// pgvector returns embeddings either as a real array or a "[0.1,0.2,...]" string, depending on driver path.
function parseEmbedding(raw: unknown): number[] {
  return Array.isArray(raw) ? raw : JSON.parse(raw as string);
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Fetched client-side by ObserveScreen so the ritual transition can run independently
// of how long this takes — see observe-screen.tsx. Previously this ran inline in
// observe/page.tsx as a blocking Server Component; moved here unchanged otherwise.
export async function GET(request?: Request) {
  const locale = resolveLocale(request ? new URL(request.url).searchParams.get("locale") : undefined);
  if (!locale) {
    return Response.json({ error: "locale doesn't have the correct value" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("phrases")
    .select("id, text, embedding, identity_id, source")
    .eq("active", true)
    .eq("language", locale)
    .order("created_at", { ascending: true });

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  // An active row with no embedding shouldn't exist (finalizeUserPhraseModeration
  // only ever sets active:true alongside a real embedding, in the same write) — but
  // this is exactly the null that made this page 500 for every visitor before that
  // fix (2026-07-12), so it stays defensive here too: drop rather than crash on it.
  const rows = (data ?? []).filter((row) => row.embedding !== null);
  const embeddings = rows.map((row) => parseEmbedding(row.embedding));

  const authorIds = rows.flatMap((row) => (row.identity_id ? [row.identity_id] : []));
  const confirmedAuthorIds = new Set<string>();
  if (authorIds.length > 0) {
    const { data: confirmedKeys, error: confirmedKeysError } = await supabaseAdmin
      .from("identity_keys")
      .select("identity_id")
      .eq("kind", "return_key")
      .not("confirmed_at", "is", null)
      .in("identity_id", authorIds);
    if (confirmedKeysError) return Response.json({ error: confirmedKeysError.message }, { status: 500 });
    for (const row of confirmedKeys ?? []) confirmedAuthorIds.add(row.identity_id);
  }

  // Precompute the full pairwise similarity matrix server-side — the client only ever
  // needs these scores, never the 1536-dim vectors themselves.
  const similarities: number[][] = rows.map(() => new Array(rows.length).fill(0));
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const sim = cosineSimilarity(embeddings[i], embeddings[j]);
      similarities[i][j] = sim;
      similarities[j][i] = sim;
    }
  }

  // Public per-phrase resonate count — deliberate risk-accepted decision 2026-08-02
  // (see docs/workshop-updates/2026-08-02-resonate-public-counter-risk-accepted.md).
  const resonanceCountByPhraseId = new Map<string, number>();
  if (rows.length > 0) {
    const { data: resonanceRows } = await supabaseAdmin
      .from("phrase_resonances")
      .select("phrase_id")
      .in(
        "phrase_id",
        rows.map((row) => row.id)
      );
    for (const r of resonanceRows ?? []) {
      resonanceCountByPhraseId.set(r.phrase_id, (resonanceCountByPhraseId.get(r.phrase_id) ?? 0) + 1);
    }
  }

  const phrases = rows.map((row) => ({
    id: row.id,
    text: row.text,
    resonanceCount: resonanceCountByPhraseId.get(row.id) ?? 0,
    canReceiveLetters: row.source === "seed" && row.identity_id === null || (row.identity_id !== null && confirmedAuthorIds.has(row.identity_id)),
  }));

  return Response.json({ phrases, similarities });
}
