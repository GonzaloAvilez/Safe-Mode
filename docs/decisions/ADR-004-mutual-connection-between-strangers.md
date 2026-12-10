# ADR-004: Asynchronous letters between strangers

**Status:** Proposed. Direction accepted 2026-11-07. Step 0 shipped (#202, PR #203/#204). Identity model revised 2026-11-08 (see [Identity model](#identity-model)). Open decisions 1 and 2 resolved 2026-11-09 (see [Letter rules](#letter-rules)).
**Related:** [ADR-002](./ADR-002-entry-vs-entry-matching.md), `docs/feedback-convergence-protocol.md`
**Tracking:** live status in [tracking issue #216](https://github.com/GonzaloAvilez/Safe-Mode/issues/216) and [milestone #1](https://github.com/GonzaloAvilez/Safe-Mode/milestone/1) — not duplicated here.

## Decision

A visitor whose entry matched a phrase can start a **correspondence** with that phrase's author: a
moderated, asynchronous exchange of letters, up to 3 per side, taking turns, each one reviewed by a
person before delivery. It's not a chat. No contact exchange. Phrase-mediated: no private entry is
ever exposed, so ADR-002's objection doesn't apply.

**Architectural style:** asynchronous *store-and-forward* messaging (mailbox), on top of the
existing layered (N-tier) Next.js + Supabase stack. Principles: **privacy by design**, **data
minimization**, **explicit double opt-in**, **defense in depth**.

## Constraints (current system)

- `rulesGate.p2` promises *"no one replies to you directly"* and must be rewritten.
- Phrases have no link to their author. Sessions last 24h. Existing phrases can never become reachable.
- Connection can start from **Mirror** after a matched entry or directly from **Observe** after the
  visitor chooses to write to an eligible phrase (decided 2026-12-10, #296). Observe does not
  create an entry or synthetic match. The selected phrase is resolved and checked server-side at
  return-key issuance and letter submission. Resonance remains a separate action.
- **Every phrase is connectable, seed included.** Seed phrases are the founder's own lived experience,
  so the founder answers their letters, from an authenticated `/admin` mailbox (no return key needed).
- User phrases created before the author opt-in exists have no reachable author (open decision 5).

## Work by layer

| # | Layer | Change | Pattern / technique |
|---|---|---|---|
| 0 ✅ | **Data (persistence)** | `entries.matched_phrase_id`, set server-side at match time | Server-authoritative state. Never trust client input |
| 1 | **Presentation (UI)** | Author opt-in checkbox in Leave a Trace (off by default). Rewritten RulesGate/Mirror copy | Explicit consent, honest affordance (no promise the system can't keep) |
| 2 | **Data** | `identities`, `identity_keys` (hashed), `phrases.identity_id`, `correspondences`, `letters` (renamed 2026-11-09 from `connection_requests` / `connection_messages`). Deny-by-default RLS. Retention TTL | Least privilege, data minimization, hashed capability secrets |
| 3 | **Identity / access (cross-cutting)** | Anonymous identity that owns content. First credential: a return key for the author (shown once, stored hashed) | **Capability URL / bearer token** instead of accounts. Content owned by identity, not credential. No PII |
| 4 | **Application (API / route handlers)** | `POST /connect` creates a request from `matched_phrase_id`. `POST /letters`, `GET /mailbox` (authorized by return key) | Thin controllers. Idempotent writes. Rate limiting |
| 5 | **Domain (business rules, `src/lib`)** | Two-level lifecycle: each letter's status, plus the correspondence state derived from its letters (see [Letter rules](#letter-rules)) | **Finite state machine**. Domain rules isolated from transport |
| 6 | **Safety pipeline (cross-cutting)** | Every letter goes through `moderateText` + crisis flow. Contact info (email/phone/URL/@handle) is blocked. Human review queue in `/admin` before delivery | **Defense in depth**, fail-closed moderation, reuse of existing gate |
| 7 | **Delivery / notification (infrastructure)** | Letter waits in a mailbox until the author returns. Push/email notifications are deferred | Pull-based delivery (polling on return). Notifications can be added later via an outbox. **Push notifications: see [ADR-005](./ADR-005-push-notifications-tied-to-identity.md) (2026-11-23)** |
| 8 | **Observability** | Count requests, deliveries, rejections. No message content in logs | Privacy-preserving metrics (ADR-001) |

Order: 0 → 2 → 3 → 5/6 → 4 → 1 → 7 → 8. Data and rules come before UI, and the UI copy ships last
so it never promises something that isn't built.

## Identity model

Revised 2026-11-08, before any layer-2 code. New evidence: accounts are now likely in the
future (saved phrases, preference profiles), so the original one-key-per-phrase design
would force a migration later.

**Rule: content is owned by an identity, never by a credential.**

```
identities (id)          ← owns phrases, letters (later: resonances, saved phrases)
  └── identity_keys      ← credentials that prove "I am this identity"
        ├── return key           (now: random, shown once, stored hashed)
        ├── device session       (later, if needed: link sm_session)
        └── email / OAuth        (later, with accounts: e.g. Supabase Auth user id)
```

- Adding accounts later means adding a credential type, not moving data. A person signs in
  with their key, links an email, and keeps everything.
- One key can own many phrases. Losing it loses everything tied to it, same as before: the key
  can't be recovered (only its hash is stored). Recovery stays the person's choice. **Anonymous**
  means they hold the key and loss is final. **Recoverable** (only with future accounts) means
  they link an email themselves and can reset.
- **Entries are never linked to an identity, even with accounts.** They hold crisis-moment
  writing, the most sensitive data in the system. A breach must never expose "this email wrote
  this entry". Only phrases, letters, and opt-in preferences get an owner.
- Phrases created before this exists stay ownerless forever (`identity_id` null). That's the
  anonymity promise working, not a defect (see open decision 5).
- **Return key format (decided 2026-11-16, #212):** a random 15-digit number, shown as a seal
  ("48213 39017 56229", printed on the card until 2026-11-23, see below). The card (#212) pairs
  it with a sentence from a bank the founder approves, plus a QR code of the seal. The sentence
  is a gift, not part of the key, so it can mean something without making the key guessable.
  Random words and sentences assembled from random pieces were tried first and rejected: they
  made no sense and broke the emotional tone of the moment.
- **The seal is the picture, not its digits (decided 2026-11-23).** The card no longer prints
  the 15 digits, only their QR, which holds exactly those digits and nothing else. Keeping the
  seal confirms it in one gesture: save the picture, then choose it back. The QR is read on the
  phone and must be this seal. That replaced "enciende la luz que falta" (type a random group of
  five), which the founder found confusing and tiring. The digits were visible only so they
  could be typed or written down, and that's the load being removed. Trade-off accepted: a
  lost picture is a lost seal, and writing it down by hand is no longer offered. The mailbox
  kept accepting typed digits for seals kept before this change, until 2026-11-25 (below).
- **The mailbox opens with the picture only (decided 2026-11-25, #288).** The typed digits
  field is gone from the mailbox. Every picture saved before 2026-11-23 already carried the QR,
  so those seals still open it. Trade-off accepted: a seal only written down by hand, with no
  picture, no longer opens a mailbox. The picture is chosen by tapping the stamp frame, or
  dropped anywhere on the page.
- **A seal is checked on its stamp, in line only (decided 2026-11-25, #292).** A drawn mailbox
  was tried first (#290 and #291): seen live it was too heavy, a cream block that was the
  strongest contrast on the dark screen, with a lot of text around it. It was replaced the same
  day by the stamp frame, drawn in thin gold lines like the rest of the site. The seal is the
  person's key, so what's checked is always their own: on /mailbox, the picture they chose, shown
  in the frame from a local blob: URL and never uploaded; when keeping the seal (Leave a Trace,
  Mirror), the card's own stamp, in place. While it's checked, a light runs around the stamp, the
  same light as the envelope leaving. A postmark lands on it only once the server has said yes.
  When the answer is no, the light goes out and the reason is shown. Keeping the seal stays
  pick-only: no drag and drop, since that step happens almost always on a phone.
- **A letter leaves with a Refugio stamp, never the person's seal (decided 2026-12-02, #294).**
  As a letter is sent, a stamp lands on the envelope and the light starts from it. If the letter
  doesn't leave, the stamp comes off as the light goes out. The stamp pays for the letter: it
  carries Refugio's name and the star the envelope becomes, and nothing about the person. Putting
  their seal on it was considered and rejected: the seal is their key, a letter goes to a
  stranger, and its QR would be on screen as it leaves. So the stamp on an envelope sends, and the
  seal in the frame opens.
- About 50 bits is too few for a plain hash, so a seal is stored as HMAC-SHA256 with a server
  secret (`RETURN_KEY_HASH_SECRET`, a "pepper") that lives only in Vercel. A stolen database
  alone can't be used to guess keys. Guessing through the API is rate-limited. The secret can
  never change, because changing or losing it locks every key holder out. Keys in the earlier
  43-character format (#209) are still accepted, hashed as before.
- **The visitor keeps their seal before writing (decided 2026-11-19, #212, design B).** Before,
  the visitor's key was created together with the first letter and handed over afterwards, so a
  letter could leave with a key nobody had kept. Now the order is the author's: ask for a seal
  (`POST /api/return-key`), keep it, confirm it, then write the first letter with it
  (`POST /api/correspondences`, the seal in `Authorization: Bearer`). The request for a seal
  needs this session's entry that matched a connectable phrase. That only proves the visitor
  may ask: the seal is never stored with the entry or the phrase. One visitor and one phrase
  share one correspondence, so trying again with the same seal (after a rejected letter, or a
  double click) writes into it. A seal never writes to its own phrase. If a letter can't be
  stored (moderation unavailable), the correspondence stays without letters for the retry:
  deleting it could take with it a letter another try stored at the same time. Only its
  visitor sees it, as their turn; its author only learns of a correspondence once a letter
  reaches them.
- **Seals asked for and never confirmed are deleted after a day** (daily cron
  `/api/cron/delete-abandoned-identities`, 50 per run, reading past the ones that stay). Only when
  the identity holds nothing: no phrase, no correspondence, no confirmed seal. An author who left a trace without confirming keeps
  their identity, and so does a visitor who confirmed but never wrote.

**Alternatives considered:**

| Option | Why not |
|---|---|
| `phrases.reply_key_hash` (one key per phrase, original design) | Future accounts would need every phrase claimed with its own key, one by one |
| Supabase Auth `signInAnonymously()` now | Session lives in browser storage, so it doesn't work across devices either. No portable key. It would replace `sm_session` across the entries/phrases/resonate routes and need CAPTCHA plus manual cleanup. Its real strength (anonymous → linked email) can be added later as a credential |

## Letter rules

Decided 2026-11-09 (open decisions 1 and 2).

**Lifecycle, on two levels.** A reply is a new letter, never a state of the previous one.

```
Letter (stored: letters.status)

  draft → moderating ─┬→ held ─┬→ delivered
                      │        └→ rejected     (founder review)
                      └→ rejected              (crisis, auto-reject category, contact info)

Correspondence (derived from its letters, never stored, except closed)

  waiting_for_visitor   it's the visitor's turn (always first)
  awaiting_review       a letter is held, waiting for the founder
  waiting_for_author    it's the author's turn
  closed                limit reached, or 60 days without activity (correspondences.closed_at)
```

`closed` is the only stored correspondence state, because inactivity can't be derived from letters
once retention has erased their text. Storing the rest would duplicate the truth held by the letters.

**Correspondence rules**

- **Up to 3 letters per side** (6 total). The correspondence closes when the 6th is delivered. Keeps
  it an exchange of letters rather than a chat, and keeps manual review sustainable.
- **Turns alternate.** The visitor always writes first, and nobody sends two letters in a row.
- **While a letter waits for review, nobody can write.** The other side hasn't received it yet.
- **A rejected letter doesn't use up the turn or count toward the limit.** The sender can try again
  (for example, without the phone number).

**Safety pipeline, in order**

1. **Moderation** (`moderateText`). Crisis always wins, even if the letter also has contact info,
   because the sender needs help resources first. Then the **auto-reject categories**.
2. **Contact info** (`detectContactInfo`, #225).
3. **Human review.** Everything that passes waits as `held` in the `/admin` queue.

**Amended 2026-11-20 (#265):** step 1 used to reject on any general moderation flag. It now rejects
only on a fixed list of categories a letter may be refused for without human review —
`harassment/threatening`, `hate/threatening`, `illicit/violent`, `sexual/minors`
(`letter-auto-reject.ts`). `violence` and
`violence/graphic` on their own go to human review like any other letter. Measured over 34
letter-length texts about loss in ES and EN: `violence` fires on narrating how a body was hurt,
regardless of who hurt whom, so the same letter passed or failed on whether it said how someone
died — and the rejection asked the sender to take that out. Every false positive carried `violence`
alone; the one genuine threat also carried `harassment/threatening`. Because step 3 already puts a
human in front of every letter, the automatic gate only has to catch what a person shouldn't have
to read to recognise. Crisis and contact info are unchanged, and the stored
`letters.rejection_reason` is still `"moderation"` — no schema change.

| Outcome | Delivered? | Sender sees | Text kept |
|---|---|---|---|
| Crisis | No | The existing crisis resource (same flow as entries) | 30 days, then anonymized (same as `crisis_entries`) |
| Auto-reject category | No | Rejection message | 60 days |
| Contact info | No | What to remove, so they can rewrite | **Never stored**. Only the rejection and its reason |
| Moderation call fails | No, nothing is stored | "Try again" | Nothing (fail-closed) |
| Founder rejects | No | Rejection message | 60 days |
| Founder approves | Yes | Delivered | 60 days |

**Review promise: up to 48 hours.** The sender is told their letter can take up to 48 hours to
arrive. There's no automatic delivery when that passes: a letter only reaches the other person once
a human has approved it. Review happens in batches (no notifications). The `/admin` queue shows how
long the oldest letter has been waiting.

**Retention:** a letter's text is anonymized 60 days after it was written (30 for crisis letters),
and a correspondence with no activity for 60 days is closed.

## Future (out of scope): contact outside Refugio

Allowed only after a genuine, reciprocal exchange. Each side consents separately, with a cooling-off
period, and gets a clear disclosure of what Refugio can't protect. A disclaimer may not remove
ethical or legal exposure, so get qualified review before shipping.

## Open decisions

1. ~~Moderation: automated only, or human review before delivery?~~ **Resolved 2026-11-09:** human
   review before delivery, promised within 48 hours (see [Letter rules](#letter-rules)).
2. ~~Exchange size: one letter each way, or bounded N?~~ **Resolved 2026-11-09:** up to 3 letters per
   side, taking turns (see [Letter rules](#letter-rules)).
3. ~~Can Contribute phrases opt in, or only Leave a Trace?~~ **Resolved 2026-11-16:** only Leave a
   Trace. A Contribute phrase never accepts letters; `POST /api/phrases` refuses the opt-in for it.
4. ~~Should Observe ever be an entry point?~~ **Resolved 2026-12-10:** yes, for phrases that
   already accept letters. The visitor's choice to write after reading a phrase is the connection
   signal for this path. It does not require an entry, an embedding match, or a persisted synthetic
   match. The server resolves the selected phrase and applies the same author eligibility,
   moderation, rate-limit, and delivery rules used by Mirror. See issue #296.
5. Pre-existing user phrases (no author link): not connectable, or letters held until/unless the author resurfaces? They must not be answered by anyone else.
