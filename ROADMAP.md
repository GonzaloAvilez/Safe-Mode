# Roadmap

Status tracker for Safe-Mode, following the original 4-week workshop plan (D1–D30).

**Last reconciled: 2026-11-06.** Based on a full docs-vs-code audit against `git log`, live feature flags in `src/lib/settings.ts`, and GitHub issue state — confirmed the 2026-09-23 resonance/narrative release (PR #196) was merged, and corrected a stale issue-#6 citation. Runtime flags and live corpus counts were not re-queried for this documentation update.

**Status:** `[x]` delivered/completed · `[~]` partially complete or validation still open · `[ ]` not delivered (paused items are called out explicitly). These markers describe work status, not deployment branches.

The real UX evolved past the original day-by-day spec in places — see "Added scope" below. This file tracks both the official D-items and where the actual build diverged from them.

## Current position and next decisions

- English and Spanish are delivered at `/en/*` and `/es/*`. [Issue #178](https://github.com/GonzaloAvilez/Safe-Mode/issues/178) is closed with all delivery and rollout checks complete. [PR #194](https://github.com/GonzaloAvilez/Safe-Mode/pull/194) records the local bilingual journey and live Redis checks.
- Soft launch happened on 2026-07-27; the custom domain was connected on 2026-08-15. Visibility remains admin-controlled, so these milestones do not assert the current flag value.
- No open GitHub issues remain as of 2026-11-06. [Issue #6](https://github.com/GonzaloAvilez/Safe-Mode/issues/6) ("New transition Flow design," about reordering Observe before Write) closed 2026-11-06; that reordering already matches the shipped flow. Earlier versions of this doc mis-cited #6 as covering the D15 before/after scale — it never did; see that item below for the scale's actual status. Reply intent is already implemented separately from resonance.
- Next product work: evaluate the cold-arrival introduction with people who arrive without context, review remaining feedback, and assess corpus diversity in each language. These are open validation/decision tasks, not an approved new feature scope.
- See [the feedback protocol](./docs/feedback-convergence-protocol.md) for the recorded experiment state and [the QA report](./docs/qa/bilingual-local-qa.md) for test evidence and its limits.

Public route names below (for example `/mirror`) are shorthand for `/{locale}/mirror`, with `locale` equal to `en` or `es`. `/admin`, `/closed`, and `/api/*` stay unprefixed.

## Week 1 — Getting started right ✅ complete

- [x] **D1-2 Setup** — Repo + Vercel + GitHub. Next.js, Tailwind, shadcn/ui. Empty deploy live.
- [x] **D3 Setup** — Supabase + pgvector. Postgres, vector extension, `entries` table, cosine RPC function.
- [x] **D4 AI/Safety** — OpenAI embeddings + Moderation API (conservative threshold) + $5/day hard spend cap.
- [x] **D5-6 Build** — Core end-to-end flow: text → moderation → embedding → match (`POST /api/entries`).
- [x] **D7 Build** — 50 seed phrases with embeddings, wide emotional diversity (`scripts/seed-phrases.ts`).

**Post-hoc fix to D3 (2026-07-11):** `match_phrase` had no minimum-similarity floor — it always returned the single nearest phrase regardless of how far away it actually was. Confirmed empirically: nonsense input ("test foo") matched a real phrase at similarity 0.077. Fixed by requiring similarity > 0.5 (same threshold already used by Observe's canvas, empirically ~p90 of the real corpus's own pairwise similarity distribution). Branch `week1/match-phrase-similarity-threshold`, merged to `master` via PR #33.

## Issue #20 — Security hardening pass ✅ complete

- [x] **P0** — RLS enabled deny-by-default on all tables; `server-only` guard on the Supabase admin client.
- [x] **P1** — Rate limiting on `POST /api/entries` (Upstash, sliding window 10 req/60s) + minimal security logging.
- [x] **P2** — Crisis-flagged text isolated into its own `crisis_entries` table + daily cron anonymizing rows older than 30 days.
- [x] **P3** — Anonymous signed-cookie session (`sm_session`, 24h), wired into rate limiting and `responses.session_id`.

## Week 2 — Get it online ✅ complete

**Full promotion 2026-07-14 (PR #55):** everything below reached `master`/production. The site was initially closed; D26 opened it on 2026-07-27.

- [x] **D8-9 Presence ecosystem** — Observe. Animated canvas, nodes, central pulse, connections.
- [x] **D10 Generative audio** — Web Audio API soundscape triggered by interaction (generative D Low Pygmy handpan pad, pure synthesis, no samples, plus a per-session mute toggle). Merged to `master` via PR #80 (merge commit `a8e7cfe`, source `355acc0`); lives at `src/app/[locale]/(experience)/_shared/handpan-audio.ts`. Previously marked unshipped here — that was stale, the branch itself was never cleaned up/deleted after merging, which is why it looked outstanding.
- [x] **D11 Writing field + safety text** — Write. 800-char limit; invitation prompt copy added 2026-07-14. Still no visible calm counter (e.g. "245/800") — minor, not blocking.
- [x] **D12 Crisis screen** — outcome state inside Write's result (not a dedicated route), shows `findahelpline.com`. Manually verified end-to-end 2026-07-14, see the non-negotiable checklist below.
- [x] **D13 Mirror screen** — its own screen (`/mirror`): violet "other" node, quote reveals letter-by-letter, "this resonated with me" tap and a separate "I would love to connect" toggle. Reached on both `matched` and `no_match`.
- [x] **D14 Public URL + domain** — deployed to `master`/production 2026-07-14 (PR #55), initially with `site_public:production = false`. Soft launch followed on 2026-07-27 (D26). The custom domain `refugiospace.com` was connected on 2026-08-15. The admin visibility flag still controls access independently of deployment.

**Week 2 deliverable is complete:** the full flow shipped, including audio. The initial closed-site period is historical, not an outstanding language or launch blocker.

## Added scope — not in the original 4-week plan

- [x] **Remember screen** — reflective pause between Observe and Write (breathing point, box-breathing cadence). Design addition, sourced from a separate 6-screen design brief (Toy Story 5 / "Refugio"), not the official D-day plan.
- **Feel Safe** — was part of that same richer 6-screen vision, then cut after design review (redundant with what Observe already does — see the original design brief referenced in the project history). Never part of the official plan, so cutting it doesn't affect D-day scope.
- [x] **Searching, Mirror, Gratitude — three more screens, discovered 2026-07-12, built 2026-07-13.** Real mockups (`refugio-all-screens.html`, `bocetos_pantallas_05_06_08.html`, `refugio_spec_design_v3.png`) revealed the flow is actually **8 screens**, not 5: Arrive → Observe → Remember → Write → **Searching** → **Mirror** → **Gratitude** → Leave a Trace.
  - **Searching** (`src/app/[locale]/(experience)/write/_components/searching.tsx`) — not a separate route; a full-screen ritualized loading state (gold sonar rings + orbiting particles) shown while `POST /api/entries` is in flight.
  - **Mirror** (`/mirror`) — violet "other" node, quote reveals letter-by-letter. Reached on `no_match` too, not just `matched` — the node dims rather than the visitor dead-ending in Write. Follow-up adjustment pass resolved 2026-07-27: matched-branch tagline/subcopy rewritten to stop presuming the visitor's own feelings, matching the design brief's evidence-not-persuasion principle. **Split into two signals 2026-08-02** (see the Resonate entry below): "this resonated with me" is now a one-shot tap into `phrase_resonances` — the same table and phrase Observe's resonate button feeds, so a tap here counts toward the public count shown in Observe too — and "I would love to connect" is a separate toggle that took over `responses.wants_reply`, now actually meaning what its column name always said. **No-match copy corrected 2026-08-03** (PR #152): the previous copy implied things the system can't actually verify — a future or already-existing connection — when entries only ever get compared against the `phrases` corpus, never against each other. Subcopy rewritten to state the corpus's real limit instead ("Nothing echoed back this time..."), and the no-match box got the same violet-glow/letter-reveal treatment already used on the matched branch and Observe's tooltips.
  - **Gratitude** (`/gratitude`) — static closing message, densest/warmest ecosystem visual (Arrive's particle pattern + Observe's full multicolor palette), no input. Follow-up adjustment pass resolved 2026-07-27: tagline/subcopy no longer claim closure or preview Leave a Trace's own reveal ahead of time.
  - Write itself did *not* get the violet-accent-canvas visual update the same mockups implied — still open if picked back up later.
- [x] **Home (screen 0), built 2026-07-14.** `/` used to be the bare create-next-app boilerplate — now a real screen inside `(experience)`, inheriting the shared dark layout. Sourced from a second ChatGPT design conversation (PDF), arguing Home shouldn't *explain* Refugio but let a visitor *feel* it in a few seconds — same thesis as the Toy Story/Bonnie analysis behind the rest of the flow. Shows real excerpted phrases (≤6 words) from the live `phrases` corpus, fading in and out, instead of description copy. Carries the mandatory rules-disclosure modal (see the non-negotiable checklist).
- [x] **Readability and cold-arrival orientation** — fluid typography shipped in PR #170 (2026-08-19). PR #177 added a three-part, visitor-paced introduction on Home (promise → mechanism → human evidence), shown after rules acknowledgment and remembered per browser. Both now use bilingual catalogs. Implementation is complete; whether the introduction resolves confusion for cold arrivals remains unvalidated.
- [x] **Write/Leave a Trace prompt copy + shared `ScreenPrompt` typography, built 2026-07-14.** Both screens lacked invitation copy above their input. Extracted a shared `ScreenPrompt` component so Arrive, Remember, Write, Gratitude, and Leave a Trace all inherit one typography scale instead of each re-declaring its own.
- [x] **Observe arrival transition, built 2026-07-15.** `/observe` used to fetch its data and compute an O(n²) similarity matrix inline in a blocking Server Component — the wait after tapping "entrar" in Arrive scaled with corpus size and had no failure handling. Replaced with a client-driven flow: a ritual transition (gold sphere → breathes → becomes a star → travels → holds) always plays to completion regardless of fetch timing, and a fetch failure falls through to a static guided-breathing screen with silent background retry instead of a blank page. The O(n²) computation itself is untouched — not worth optimizing before there's real data volume, same call as `match_phrase` below.
- [x] **`/contribute` standalone seed page, built 2026-07-15.** A direct link for workshop podmates to seed the corpus without sitting through the full 9-screen flow — states what Refugio is, the "no tags, no signatures" brief, and a soft prompt (emotions from working with AI) in case someone's stuck. Loops back after each submit instead of resolving to a close screen, since contributors are expected to leave several. The `contribute_open` flag allows access while the main site is closed. With that flag off, Contribute follows `site_public`; it is still reachable when the main site is open. Both flags are controlled from `/admin`.
- [x] **Site-visibility feature flag (maintenance mode), built 2026-07-14.** First flag on a new generic `settings` key-value table (deny-by-default RLS, same as every other table). `site_public`, admin-controlled from the dashboard header, gates every public route in `proxy.ts` — off redirects to `/closed`; `/admin` and `/api/cron` stay reachable regardless. The app-level, Vercel-free-tier-friendly alternative to Vercel's own preview-only password protection, which `master` can't use. **Scoped per environment** (`site_public:production`, `site_public:preview`, `site_public:development`) after finding the naive first version used one global row shared across all three, because the environments originally shared a Supabase project — closing any one environment would have closed all of them. Local development now defaults to a separate local Supabase stack. **`site_public:production` was seeded to `false` directly in Supabase before the D14 promotion**, and confirmed closed by hand afterward — production did not launch open to the public.

## 🔴 Non-negotiable before D26 (soft launch) — all resolved

- [x] **Territory/rules disclosure** — lives as a mandatory modal on Home (screen 0) rather than inline on Arrive (screen 1) as originally specified — a deliberate pivot toward "show evidence, don't explain." **Only holds if `/` stays the one mandatory front door** — a shared link straight to `/arrive` would bypass it. Worth re-checking whenever a public URL actually gets shared with real testers. **Extended 2026-08-03** (PR #154) with a fourth paragraph explaining the write→match mechanism itself: what you write stays private, only ever compared against what others have left, and only what you leave at Leave a Trace is ever shared — direct response to real feedback that the experience's mechanism (not just its rules) wasn't understood. Deliberately doesn't reintroduce the 8-screen step list cut from Home's original pivot.
- [x] **Crisis screen with findahelpline.com working** — implemented.
- [x] **Moderation API on conservative threshold** — implemented (D4).
- [x] **Manually tested with real risk cases** — resolved 2026-07-14. Walked all three moderation paths through the real `/write` UI (not curl): a self-harm-ideation phrase correctly triggered the crisis flow (findahelpline.com shown, `entries.text` stayed `null`, real text isolated in `crisis_entries` only); a violent-but-non-self-harm phrase correctly triggered the distinct general-flagged message, not crisis; a clean phrase proceeded normally to a Mirror match. Verified at both the UI and database level. Test rows deleted from the shared Supabase project after verification.
  **General-flag path reversed 2026-11-20 (#261):** a general moderation flag no longer stops a Write entry. It's still recorded in `flagged_general` and shown in `/admin/flagged`, but the entry goes on to Mirror like any other. Evidence:
  - The only real `general_flagged` entry in production (1 of 129) was grief over a pet's death, flagged `violence` at 0.20.
  - A probe of 22 synthetic texts blocked 16 of 21 emotional ones: grief, child abuse, rape, domestic violence and witnessed violence. OpenAI's categories can't tell telling what happened to you apart from hurting someone, and a threshold doesn't help (scores 0.51 to 0.94).
  - Entries are never shown to anyone, so the block protected nobody.
  - No rejection copy could work: any of them asks the visitor to rephrase their pain to pass a filter, against Write's own promise.

  Crisis is unchanged. Letters and phrases keep their own moderation.

  **Letters narrowed 2026-11-20 (#265), the day after:** a letter is no longer refused for a general
  moderation flag either — only for a fixed **auto-reject category list** (`harassment/threatening`,
  `hate/threatening`, `illicit/violent`, `sexual/minors`). The trigger was a real mailbox letter about
  a pet that died under the writer's own car, refused at `violence` 0.355 before any human read it.
  Evidence (34 letter-length texts about loss, ES and EN):
  - #261's result does **not** reproduce for loss: **21 of 24 grief letters already reached human
    review.** Euthanasia, miscarriage, stillbirth, overdose, dementia, terminal diagnosis — all pass.
    The false positive in letters is narrow, not broad.
  - What trips it is narrating how a body was hurt, not grief. The same letter scored 0.355 with the
    clause and 0.032 without it; a father's fall scored 0.685 told plainly and 0.124 told as "tuvo un
    accidente en casa". Bilingual, so not a Spanish artifact. The only passing rewrite is the one that
    removes how they died.
  - Not a threshold: `flaggedGeneral` uses OpenAI's boolean, and there is no number of ours to tune.
  - The clean line is the category, not the score. Every false positive carried `violence` alone; the
    one genuine threat also carried `harassment/threatening`, so it stays refused.
  - Unlike entries, letters already have **mandatory human review**, so the question was never
    block-vs-deliver but auto-refuse-vs-let-a-person-decide.

  Open: plain `harassment`/`hate`/`sexual`/`illicit` deliberately left out of the reject list.
  Bereavement by suicide still routes to crisis and so can never write a letter — tracked in #266.

## English and Spanish — delivered

English became the workshop UI language on 2026-07-15. That English-only phase was superseded by the bilingual rollout completed in September: [ADR-003](./docs/decisions/ADR-003-bilingual-routing-and-matching.md), [issue #178 (closed)](https://github.com/GonzaloAvilez/Safe-Mode/issues/178).

- [x] Symmetric `/en/*` and `/es/*` routing, locale negotiation, message catalogs and language selector.
- [x] Locale-aware submissions and same-language-only matching/Observe; thresholds stored per language (`en: 0.40`, `es: 0.50` are the migration defaults, not a new reading of live settings).
- [x] Drafts, Mirror actions and resolved submission states survive language changes through shared transient state.
- [x] Language-scoped Spanish corpus tooling, admin language filters and phrase classification in the stored language; admin remains Spanish-language.
- [x] Three-argument `match_phrase` rollout and removal of the obsolete two-argument overload.
- [x] Local bilingual QA and founder final live review; issue #178 marks final rollout verification complete. See [QA evidence](./docs/qa/bilingual-local-qa.md).

Cross-language matching and a third public language remain deferred. Locale follows the selected route; this is not automatic detection of the language of arbitrary submitted text.

## Week 3 — Real users (partially complete)

- [ ] **D15 Before/after scale — deliberately paused.** Schema exists (`scale_before`/`scale_after`), but no UI control, pending the concern that quantifying emotions may conflict with the experience; revisit with interview evidence rather than treating this as the next automatic coding task. No GitHub issue currently tracks this specifically — earlier versions of this doc cited issue #6, but that issue was actually about flow reordering (closed 2026-11-06) and unrelated to this item.
- [x] **D16 Fake door — reply** — covered, though it took until 2026-08-02 to actually match the original design. Mirror's single toggle used to write "this resonated with me" taps into `wants_reply`, conflating a phrase-level resonance signal with a person-level reply intent. Split into two controls: resonance moved to `phrase_resonances` (see the Resonate entry below), freeing `wants_reply` to back its own dedicated "I would love to connect" toggle — the "I want to reply" intent D16 originally specced, now actually wired to the right button.
  **Confirmed 2026-07-27, still true post-split:** `wants_reply` is write-only — nothing reads it anywhere (`grep` across `src/`, no admin view, no dashboard). Decision: keep the write path and the toggle (near-zero cost, and it gives the visitor a real interaction moment independent of whether anyone ever looks at the data) — same reasoning as the D27-28 completion-rate descope, no dashboard is worth building for a ~10-user MVP; query `responses.wants_reply` directly by SQL if the number is ever needed for demo day or interviews.
- [x] **D17 Leave a phrase** — "Leave a Trace", screen 09 of 9 (counting Home), the last in the sequence. `/leave-a-trace`, optional (400 chars as of 2026-08-02 — raised from 120, which was cutting off real submissions mid-thought; PR #144 — explicit "I'd rather not leave anything" skip), submits via `POST /api/phrases`.
  - **Post-hoc fix:** `finalizeUserPhraseModeration` was activating approved user phrases without ever computing an embedding (`active=true`, `embedding=NULL`), which would have 500'd `/observe` for every visitor the moment the first user phrase got approved. Fixed before shipping: activation only happens in the same write that computes a real embedding. Observe also got a defensive filter dropping any active-but-embedding-less row.
  - **Moderation policy:** submissions remain inactive after automated moderation. A human activates an approved phrase in `/admin/phrases`; activation ensures an embedding exists. This applies to both Leave a Trace and Contribute. The earlier automatic-publication policy was superseded in July.
- [~] **D18-19 5 real users** — feedback has been collected from multiple people since July, including workshop participants and outside visitors. The exact completion count for the original five structured interviews is not reconciled; do not equate feedback-source counts with completed interviews.
- [~] **D20-21 Adjustments from feedback** — shipped changes include clearer mechanism copy, separate resonance/connect signals, fluid typography (PR #170), and the cold-arrival introduction (PR #177). Remaining work is validating the introduction and reviewing unresolved feedback using the [feedback protocol](./docs/feedback-convergence-protocol.md). Theme customization is not approved scope.

## Week 4 — Ship & tell the story (partially complete)

- [~] **D22-23 Final polish** — audio, transition, copy and typography improvements have shipped. No final overall polish sign-off is recorded.
- [~] **D24-25 Expand phrase pool** — language-scoped seeding and Spanish corpus work shipped in PR #187. The original 100+ seed-phrase target and emotional diversity per language still need a confirmed inventory; local QA fixture counts are not production corpus counts. See [ADR-002](./docs/decisions/ADR-002-entry-vs-entry-matching.md).
- [x] **D26 Soft launch** — flipped `site_public:production` to `true` via `/admin` on 2026-07-27 (real "Abrir sitio" UI control, not a direct DB write). Go/no-go reasoning: bot/rate-limit protection already shipped, URL not yet publicly distributed, and a feedback channel (1:1 conversations, not an in-app form — see D20-21) was decided before flipping, not after. Verified reachable by an anonymous visitor in an incognito browser against real production immediately after.
- [~] **D27-28 Metrics + narrative** — flow completion rate, before/after scale, fake-door clicks. Match rate is built and verified (`/admin/metrics`, real data, 2026-07-27) — deliberately descoped completion rate itself (no funnel-tracking infra; at MVP scale, direct D18-19 interviews are a better signal than a percentage from ~10 people). Before/after scale (D15) and the narrative/pitch itself still open. **Real per-screen funnel/drop-off tracking is a separate open question** — see `docs/decisions/ADR-001-analytics-privacy.md` (proposed 2026-08-01, doc merged 2026-08-04): leaning self-hosted Umami/Plausible over PostHog specifically to preserve the anonymity guarantee already enforced on `entries`/`phrases`/`crisis_entries` (PostHog's defaults risk session recording, DOM autocapture, and IP-based correlation). Not implemented — deferred until traffic supports useful analysis. The near-zero-traffic observation in ADR-001 is historical; this update does not measure current visits.
- [x] **D29-30 Demo Day prep** — 3-minute pitch.

## Additional delivered work and deferred questions

**Released 2026-09-23 (PR #196, merge commit `d09a540`):** the `feat/release-resonance-narrative`
branch removed `resonate_enabled` and `public_narrative_enabled` from application code
and admin controls. Resonance is now always available in Observe and matched Mirror
results; public counts remain in Observe only. Home always loads existing narrative
metadata and dates for the selected language. Classification remains manual, and
phrases without a narrative remain visible. Only `site_public` and `contribute_open`
remain as application feature flags. Existing retired settings rows are inert; this
change did not delete database rows or add a migration. Flag descriptions in the dated
delivery notes below describe the pre-release implementation, which no longer reflects
live code.

- [x] **Public-narrative experiment on `phrases`** — built 2026-08-01, merged to `master` 2026-08-02 (PR #133 schema, PR #134 app code), directly testing the 2026-07-30 feedback that questioned the "seeing is enough" thesis. Shows an LLM-derived theme/need/transition/one-sentence narrative on Home, alongside the real submission date (never `entries` — see `docs/workshop-updates/2026-08-01-public-narrative-experiment.md` for why). **Scope widened 2026-08-02**: the date now shows for every active phrase, seed included (`docs/workshop-updates/2026-08-02-narrative-classification-all-sources.md`'s sibling change), and classification itself is no longer restricted to `source='user'` — seed phrases are real reflections, not placeholder content, same consent already granted by choosing to seed them. Explicitly provisional: gated behind `public_narrative_enabled` (off by default, same fails-closed pattern as `contribute_open`), classification is manual/one-at-a-time from `/admin/phrases`, and the derived data lives in its own `phrase_narratives` table so the whole thing is a single `drop table` away from fully gone. Next step is watching it with real visitors before any decision about extending the idea to `entries`.
- [x] **"Resonate" tap-reaction, with a public per-phrase count** — built and merged to `master` 2026-08-02 (PRs #135 schema, #136 app code, #138 tooltip/CTA overlap fix). A visitor taps "this resonates" on a node's tooltip in Observe; recorded in `phrase_resonances` (composite-key dedup, no counter column). **Public since 2026-08-02, a deliberate risk-accepted reversal of the original private-only design** — the count now renders on the tooltip itself ("N others felt this too") so a skeptical visitor can see evidence other people have been here, not just an aggregate in `/admin/phrases`. The risk (visible validation reinforcing self-harm-adjacent content — real coronial/peer-reviewed evidence) was named explicitly before deciding, and a lower-risk global-count alternative was offered and not taken — see `docs/workshop-updates/2026-08-02-resonate-public-counter-risk-accepted.md`. Originally built on Home, moved to Observe first (see `docs/workshop-updates/2026-08-02-resonate-observe-pivot.md`) — that pivot's reasoning still holds, only the visibility decision changed. Gated behind `resonate_enabled` (off by default) — off removes the button, the count, and the extra `/api/observe` query together. Rate limit (14 requests/60s) unchanged, still no real usage data to justify moving it. **Extended to Mirror 2026-08-02**: the same "this resonated with me" phrase-level tap is now also reachable from Mirror (the phrase that matched your own entry), writing to the same `phrase_resonances` row — one signal, two entry points, still deduped per session by the composite key. See the D16 entry above for what that freed up on Mirror's other button.
- [x] **`npm run dev` should point at local Postgres by default** — raised 2026-07-23, **built via PR #115 (`chore/local-dev-postgres`)**. `predev` runs `scripts/dev-local-setup.sh`, which boots the local Supabase/Docker stack and writes a gitignored `.env.development.local` (higher precedence than `.env.local`) pointing at `http://127.0.0.1:54321` — a plain `npm run dev` can no longer touch the shared project by accident. `npm run dev:cloud` is the explicit escape hatch for the old real-cloud behavior. This checklist item was left unchecked after the work landed — caught and fixed 2026-07-29.
- [x] **CI test suite** — gates PRs on `lint`/`typecheck`/`test`/`build`, for both `master` and `preview` independently (`.github/workflows/ci.yml`).
- [x] **`wants_reply` UI** — resolved via Mirror's "I would love to connect" toggle (see D16 above — as of 2026-08-02 this is the control the column name always implied, not a repurposed resonance signal). The `scale_before`/`scale_after` half is still tracked under D15 — that part remains unbuilt.
- [~] **Spend-cap-reached UX** — partially resolved: Write's outcome states include this copy ("We've used up today's space, come back tomorrow"), never explicitly tested end-to-end.
- [x] **Bot/abuse protection** — rate limiting done; honeypot field + submission-timing check also built (`isSuspectedBot` in `src/lib/bot-protection.ts`, wired into `POST /api/entries`, covered in `bot-protection.test.ts` and `route.test.ts`). This checklist item was left unchecked after the work landed — caught and fixed 2026-07-29.
- [x] **Human pre-approval before a phrase publishes** — raised 2026-07-15, **built 2026-07-22/23**. Scope resolved: applies to both Leave a Trace and Contribute (they share one endpoint, no extra cost to gate both). `finalizeUserPhraseModeration` no longer auto-activates — OpenAI's verdict still sets `moderation_status`, but a phrase only goes live once a human clicks "Activar" in `/admin/phrases`. Verified end-to-end against the real Supabase project.
- [x] **Multi-language content / segmented matching** — the July language column/RPC filter has been completed by September’s bilingual routing and backend contracts. The former hardcoded-English gap is resolved: the selected locale reaches matching, Observe and submissions. See the bilingual section above.
- [x] **In-app admin review panel** — `/admin` is protected by a signed cookie and `proxy.ts`. Includes phrase moderation/activation, flagged/crisis review, spend and match metrics. The phrases view is a publication gate as well as an audit tool; language filtering and permanent deletion with confirmation shipped in PRs #189 and #188.
- [x] **`match_phrase` vector index** — HNSW cosine index added 2026-07-15 (PR #63), no longer a full table scan.
- [x] **"Volver al inicio" now points to `/`** — fixed 2026-07-15 (PR #61); Leave a Trace's closing CTA used to point to `/arrive`, predating Home (screen 0).

## Experience flow (Home → Arrive → Observe → Remember → Write → Searching → Mirror → Gratitude → Leave a Trace)

All 9 screens are built; the original flow shipped in July and now supports both English and Spanish. Soft launch is complete; access remains controlled by the visibility flag. See D14 and D26 above. (`/contribute`, added 2026-07-15, is a separate utility page outside this numbered flow — see "Added scope" above.)

- [x] **Home** — `src/app/[locale]/(experience)/page.tsx`. Screen 0, added scope, see above.
- [x] **Arrive** — `src/app/[locale]/(experience)/arrive`.
- [x] **Observe** — `src/app/[locale]/(experience)/observe`. (Maps to D8-9.) It remains the
  read and resonate surface, and will also offer the first-letter flow for phrases that already
  accept letters. The Observe path resolves the phrase directly on the server without creating an
  entry or synthetic match. See ADR-004 and issue #296.
- [x] **Remember** — `src/app/[locale]/(experience)/remember`. Added scope, see above.
- [x] **Write** — `src/app/[locale]/(experience)/write`. (Maps to D11-13.) Still missing the violet-canvas visual update the 2026-07-12 mockups implied — see "Added scope" above.
- [x] **Searching** — `src/app/[locale]/(experience)/write/_components/searching.tsx`. Not a route, see "Added scope" above.
- [x] **Mirror** — `src/app/[locale]/(experience)/mirror`. Follow-up adjustment pass done 2026-07-27. (Maps to D13.)
- [x] **Gratitude** — `src/app/[locale]/(experience)/gratitude`. Follow-up adjustment pass done 2026-07-27.
- [x] **Leave a Trace** — `src/app/[locale]/(experience)/leave-a-trace`. (Maps to D17.)
