"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import { SCENE_BG_HEX } from "../_shared/scene";
import { startAnimationLoop } from "../_shared/animation-loop";
import { ScreenCta } from "../_shared/screen-cta";
import { playRandomNote } from "../_shared/handpan-audio";

type Phrase = {
  id: string;
  text: string;
  resonanceCount?: number;
  canReceiveLetters: boolean;
};

const COLORS: [number, number, number][] = [
  [200, 160, 30],
  [180, 145, 25],
  [100, 190, 150],
  [150, 130, 210],
  [210, 210, 220],
  [190, 110, 130],
  [80, 160, 180],
];

const CONN_DIST = 120;
const COLLISION_DIST = 42;
const COLLISION_STRENGTH = 0.06;

// Observe's whole point is reading someone else's real, complete words — cutting a
// genuine phrase off mid-thought works against that. Not a real UI constraint either:
// the tooltip already measures its own size and repositions itself, short or long.
// 420 is just a defensive ceiling above the corpus's actual max (seed phrases run up
// to ~94 chars, user submissions are hard-capped at 400 by /api/phrases), not a design
// choice meant to bite in practice.
const TOOLTIP_MAX_LENGTH = 420;

// A held-hover pause before the phrase reveals itself — "la transformación necesita reposar":
// text landing instantly reads as a UI tooltip, text that waits a beat reads as a moment.
const TOOLTIP_REVEAL_DELAY_MS = 450;

// The letter action borrows the same corner-stamp language used by Mirror on desktop.
// It hangs outside the card's top-right edge, so positioning and hover retention account
// for that extra footprint explicitly. Below lg the action remains a normal stacked pill.
const OBSERVE_STAMP_EXTRA_RIGHT = 56;
const OBSERVE_STAMP_EXTRA_TOP = 32;

// A cursor is precise; a fingertip isn't. Touch needs a much larger hit radius than
// mouse hover or almost every tap misses the small dots entirely.
const MOUSE_HOVER_RADIUS = 14;
const TOUCH_HOVER_RADIUS = 28;

// Global repulsion (all pairs, falls off with distance) keeps distinct clusters apart —
// without it, attraction alone collapses the whole corpus toward one blob, since enough
// pairs clear the similarity threshold that the graph behaves like a small world.
const REPEL_SCALE = 0.6;

// Below this cosine similarity, phrases get no pull toward each other at all — real
// embeddings of short phrases in the same language share some baseline similarity
// (median across the seed corpus is ~0.38) that isn't genuine emotional closeness.
const ATTRACTION_THRESHOLD = 0.5;
const ATTRACTION_STRENGTH = 0.00003;
const ATTRACTION_MAX_DIST = 260; // cap so far-flung similar pairs don't overshoot on the pull in

// A minority of points occasionally flare up like the central node, then recede —
// unsynchronized, so it reads as presences quietly surfacing one at a time, not a strobe.
const FLASH_CHANCE = 0.15;

// A flash peak that gets a sound at all, and how "peaked" it has to be to count.
const FLASH_SOUND_THRESHOLD = 0.92;
const FLASH_SOUND_RESET_THRESHOLD = 0.3;
const FLASH_SOUND_CHANCE = 0.35;

// Fixed UI chrome (the enter button, the corner caption) sits over the canvas at all
// viewport sizes, but on narrow/mobile widths it covers proportionally more of the
// screen — without a keep-out halo, drifting points collide with it visually.
const UI_EXCLUSION_MARGIN = 60;
const UI_EXCLUSION_STRENGTH = 0.4;

type Rect = { left: number; top: number; right: number; bottom: number };

function repelFromZone(p: Point, zone: Rect, margin: number, strength: number) {
  const closestX = Math.max(zone.left, Math.min(p.x, zone.right));
  const closestY = Math.max(zone.top, Math.min(p.y, zone.bottom));
  const dx = p.x - closestX;
  const dy = p.y - closestY;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d >= margin) return;

  if (d === 0) {
    // Sitting exactly inside the zone (e.g. right after a resize) — no direction to
    // push away from, so nudge upward rather than leaving velocity untouched.
    p.vy -= strength;
    return;
  }
  const force = (1 - d / margin) * strength;
  p.vx += (dx / d) * force;
  p.vy += (dy / d) * force;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

class Point {
  x: number;
  y: number;
  r: number;
  color: [number, number, number];
  isCentral: boolean;
  phraseText: string | null;
  phraseIndex: number | null;
  vx: number;
  vy: number;
  phase: number;
  brightness: number;
  hovered: boolean;
  flashSpeed: number;
  flashPhase: number;
  flashSounded: boolean;

  constructor(
    x: number,
    y: number,
    r: number,
    color: [number, number, number],
    isCentral: boolean,
    phraseText: string | null = null,
    phraseIndex: number | null = null
  ) {
    this.x = x;
    this.y = y;
    this.r = r;
    this.color = color;
    this.isCentral = isCentral;
    this.phraseText = phraseText;
    this.phraseIndex = phraseIndex;
    this.vx = isCentral ? 0 : (Math.random() - 0.5) * 0.35;
    this.vy = isCentral ? 0 : (Math.random() - 0.5) * 0.35;
    this.phase = Math.random() * Math.PI * 2;
    this.brightness = 0.35 + Math.random() * 0.5;
    this.hovered = false;
    this.flashSpeed = !isCentral && Math.random() < FLASH_CHANCE ? 0.4 + Math.random() * 0.5 : 0;
    this.flashPhase = Math.random() * Math.PI * 2;
    this.flashSounded = false;
  }

  update(width: number, height: number, mouse: { x: number; y: number }) {
    if (this.isCentral) return;

    // `hovered` is set from the outside (by whichever point matches the current
    // hoverTarget) rather than computed here — mouse and touch share that one
    // source of truth instead of each running their own distance check.
    if (this.hovered) {
      // Frozen while its phrase is being read — otherwise it drifts out from under
      // the cursor and the tooltip flickers away mid-sentence.
      this.vx *= 0.9;
      this.vy *= 0.9;
      return;
    }

    const dx = mouse.x - this.x;
    const dy = mouse.y - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 120 && dist > 0) {
      this.vx += (dx / dist) * 0.008;
      this.vy += (dy / dist) * 0.008;
    }

    this.vx *= 0.98;
    this.vy *= 0.98;
    this.x += this.vx;
    this.y += this.vy;

    if (this.x < 15) this.vx += 0.1;
    if (this.x > width - 15) this.vx -= 0.1;
    if (this.y < 15) this.vy += 0.1;
    if (this.y > height - 15) this.vy -= 0.1;
  }

  draw(ctx: CanvasRenderingContext2D, t: number) {
    let pulse = this.isCentral
      ? 0.75 + Math.sin(t * 1.1) * 0.25
      : 0.55 + Math.sin(t * 0.7 + this.phase) * 0.3;

    // Brief flare toward the central node's presence, then back to normal — the ^6
    // keeps the flash mostly quiet with only occasional, brief peaks, never a strobe.
    const flash =
      this.flashSpeed > 0 ? Math.max(0, Math.sin(t * this.flashSpeed + this.flashPhase)) ** 6 : 0;
    pulse += flash * 0.5;

    // Fires once per peak, not every frame while the flash is high (the ^6 keeps
    // that window short but not instantaneous) — and only sounds a fraction of the
    // peaks, so the ambient texture stays occasional rather than a note per flash.
    if (this.flashSpeed > 0) {
      if (flash > FLASH_SOUND_THRESHOLD && !this.flashSounded) {
        this.flashSounded = true;
        if (Math.random() < FLASH_SOUND_CHANCE) playRandomNote();
      } else if (flash < FLASH_SOUND_RESET_THRESHOLD) {
        this.flashSounded = false;
      }
    }

    const [r, g, b] = this.color;
    const alpha = this.brightness * pulse * (this.hovered ? 1.4 : 1);
    const radius =
      this.r * (this.isCentral ? 1 + Math.sin(t * 1.1) * 0.15 : 1) * (1 + flash * 0.35);

    const haloR = radius * (this.hovered ? 7 : 5 + flash * 3);
    const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, haloR);
    grad.addColorStop(0, `rgba(${r},${g},${b},${Math.min(1, alpha * 0.7)})`);
    grad.addColorStop(0.35, `rgba(${r},${g},${b},${alpha * 0.12})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.beginPath();
    ctx.arc(this.x, this.y, haloR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(this.x, this.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${r},${g},${b},${Math.min(1, alpha * 1.8)})`;
    ctx.fill();
  }
}

export function ObserveCanvas({
  phrases,
  similarities,
  onWritePhrase,
}: {
  phrases: Phrase[];
  similarities: number[][];
  onWritePhrase: (phrase: { id: string; text: string }) => void;
}) {
  // Named tObserve, not t — this effect's animation loop already uses a local `let t`
  // for elapsed time, and since JS closures resolve identifiers lexically regardless of
  // textual order, a same-named `t` here would silently shadow that one inside every
  // handler defined in the same effect (confirmed via `tsc`: "Number has no call
  // signatures" the moment this collided).
  const tObserve = useTranslations("observe");
  // The lead line frames someone else's act, never the viewer's state — it must hold
  // up whether the visitor arrives sleepy, mid-focus, already relaxed, or restless, so
  // it stays short, concrete, and free of any claim about how the viewer feels right
  // now. One is picked per session (not per hover) so a single visit reads as
  // consistent — memoized on `tObserve` (stable per locale) rather than re-read every render.
  const leadPhrases = useMemo(() => tObserve.raw("leadPhrases") as string[], [tObserve]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipLeadRef = useRef<HTMLDivElement>(null);
  const tooltipTextRef = useRef<HTMLDivElement>(null);
  const resonateCountRef = useRef<HTMLDivElement>(null);
  const resonateButtonRef = useRef<HTMLButtonElement>(null);
  const writeButtonRef = useRef<HTMLButtonElement>(null);
  const buttonZoneRef = useRef<HTMLAnchorElement>(null);
  const captionZoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const tooltip = tooltipRef.current;
    const tooltipLead = tooltipLeadRef.current;
    const tooltipText = tooltipTextRef.current;
    const resonateCountEl = resonateCountRef.current;
    const resonateButtonEl = resonateButtonRef.current;
    const writeButtonEl = writeButtonRef.current;
    const buttonZoneEl = buttonZoneRef.current;
    const captionZoneEl = captionZoneRef.current;
    if (!canvas || !tooltip || !tooltipLead || !tooltipText || !buttonZoneEl || !captionZoneEl || !writeButtonEl) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let centerX = 0;
    let centerY = 0;
    let points: Point[] = [];
    const mouse = { x: -999, y: -999 };
    let buttonZone: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
    let captionZone: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
    // Lives in the shared (experience) layout, not this component's own tree — a ref
    // can't reach it, so it's found the same way any other persistent global chrome
    // would be: a stable data attribute, queried each resize like the other UI zones.
    let soundToggleZone: Rect | null = null;

    function measureUiZones() {
      const b = buttonZoneEl!.getBoundingClientRect();
      const c = captionZoneEl!.getBoundingClientRect();
      buttonZone = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      captionZone = { left: c.left, top: c.top, right: c.right, bottom: c.bottom };

      const soundToggleEl = document.querySelector('[data-ui-zone="sound-toggle"]');
      soundToggleZone = soundToggleEl ? soundToggleEl.getBoundingClientRect() : null;
    }

    function resize() {
      width = canvas!.width = window.innerWidth;
      height = canvas!.height = window.innerHeight;
      centerX = width / 2;
      centerY = height / 2;
      measureUiZones();
    }

    function initPoints() {
      points = [];
      points.push(new Point(centerX, centerY, 9, [200, 160, 30], true));

      phrases.forEach((phrase, i) => {
        const angle = Math.random() * Math.PI * 2;
        const dist = 70 + Math.random() * Math.min(width, height) * 0.42;
        const x = Math.max(15, Math.min(width - 15, centerX + Math.cos(angle) * dist));
        const y = Math.max(15, Math.min(height - 15, centerY + Math.sin(angle) * dist));
        const color = COLORS[i % COLORS.length];
        const p = new Point(x, y, 2 + Math.random() * 2.5, color, false, phrase.text, i);
        p.brightness = 0.35 + Math.random() * 0.45;
        points.push(p);
      });
    }

    resize();
    initPoints();

    function handleResize() {
      resize();
      initPoints();
    }

    // One lead phrase for the whole session, not re-rolled per hover — otherwise the
    // same visit would show a different framing line on every point, which reads as
    // random UI copy rather than a single consistent presence.
    const leadPhrase = leadPhrases[Math.floor(Math.random() * leadPhrases.length)];

    // Which point is currently held under the cursor, and the pending timer that will
    // reveal its phrase — tracked outside handleMouseMove so a reveal in flight can be
    // cancelled the instant the cursor moves off before the pause finishes.
    let hoverTarget: Point | null = null;
    let revealTimer: ReturnType<typeof setTimeout> | null = null;

    // Part of the "resonate" experiment (see docs/workshop-updates) — a plain closure
    // variable, not React state, matching hoverTarget's own pattern: nothing outside
    // this effect needs to react to it, it only drives the button's own DOM.
    const resonatedIds = new Set<string>();

    // The tooltip is positioned near the cursor, not at the point itself, so moving the
    // mouse from a hovered point toward the button crosses genuinely empty space first —
    // outside the point's small hover radius, but not yet over the tooltip's rect either.
    // A pure "hide the instant findHoveredPoint stops matching" rule (the pre-existing
    // behavior) closes it mid-transit, before the cursor can ever reach the button.
    // Fixed two ways together: isOverTooltipRect (below) is a same-tick geometric check
    // against the tooltip's real getBoundingClientRect — not a DOM mouseenter/mouseleave
    // listener, since those depend on pointer-events being active, which itself depends
    // on the "visible" class this fix exists to keep from being removed (a chicken-and-
    // egg problem an event-based check can't escape). And hoverLossTimer gives a brief
    // grace window for the empty space in between, instead of hiding on the very first
    // mousemove tick that misses both zones — same pattern native tooltip/menu libraries
    // use for exactly this trigger-to-popover gap.
    const HOVER_LOSS_GRACE_MS = 250;
    let hoverLossTimer: ReturnType<typeof setTimeout> | null = null;

    function isInsideRect(x: number, y: number, rect: Rect): boolean {
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }

    function isOverTooltipRect(x: number, y: number): boolean {
      if (!tooltip!.classList.contains("visible")) return false;
      if (isInsideRect(x, y, tooltip!.getBoundingClientRect())) return true;

      // On desktop the write action is an absolute stamp hanging off the card. It is
      // outside the card's own rect, but still belongs to the open tooltip and must keep
      // the phrase alive while the pointer reaches it.
      if (!writeButtonEl!.hidden && isInsideRect(x, y, writeButtonEl!.getBoundingClientRect())) return true;
      return !!resonateButtonEl && isInsideRect(x, y, resonateButtonEl.getBoundingClientRect());
    }

    // Updated once the real phrase text is measured, so positioning can clamp against
    // the tooltip's actual footprint instead of guessing — a two-word phrase and a
    // six-line one need different amounts of edge margin.
    let tooltipSize = { width: 240, height: 60 };

    // Same fixed UI chrome repelFromZone already keeps points away from — the tooltip
    // itself (now a real card, not just floating text) needs the same treatment, or a
    // point sitting just outside a point's own exclusion margin can still produce a
    // tooltip that visually overlaps the CTA/caption, letting a tap meant for the
    // resonate button land on "Enter" instead.
    function overlapsUiZone(rect: Rect): boolean {
      return [buttonZone, captionZone, soundToggleZone]
        .filter((zone): zone is Rect => !!zone && zone.right > zone.left)
        .some((zone) => rect.left < zone.right && rect.right > zone.left && rect.top < zone.bottom && rect.bottom > zone.top);
    }

    function rectAt(left: number, top: number): Rect {
      return { left, top, right: left + tooltipSize.width, bottom: top + tooltipSize.height };
    }

    function positionTooltip(clientX: number, clientY: number) {
      const margin = 16;
      const desktopStamp = window.matchMedia("(min-width: 1024px)").matches;
      const stampRight = desktopStamp ? OBSERVE_STAMP_EXTRA_RIGHT : 0;
      const stampTop = desktopStamp ? OBSERVE_STAMP_EXTRA_TOP : 0;
      const maxLeft = window.innerWidth - tooltipSize.width - margin - stampRight;
      const left = Math.min(clientX + 14, Math.max(margin, maxLeft));

      // Default stays below-right of the cursor, same as always. The desktop stamp now
      // hangs above the card, so the card itself needs a little extra top clearance.
      let top = Math.max(
        margin + stampTop,
        Math.min(clientY - 20, window.innerHeight - tooltipSize.height - margin)
      );

      // Flip above the cursor if the default would land on fixed UI chrome — covers
      // the common case (a point sitting just above a zone).
      if (overlapsUiZone(rectAt(left, top))) {
        top = Math.max(margin + stampTop, clientY - 20 - tooltipSize.height);
      }

      // Still overlapping after the flip means the cursor itself is close enough to
      // (or past) the zone that neither side of the cursor clears it — jump above the
      // zone's own top edge instead of the cursor's position. Found live 2026-08-02: a
      // point can drift close enough to/below the CTA that "above the cursor" is still
      // inside it.
      if (overlapsUiZone(rectAt(left, top))) {
        const zoneTops = [buttonZone, captionZone, soundToggleZone]
          .filter((zone): zone is Rect => !!zone && zone.right > zone.left && left < zone.right && left + tooltipSize.width > zone.left)
          .map((zone) => zone.top);
        if (zoneTops.length > 0) {
          top = Math.max(margin + stampTop, Math.min(...zoneTops) - 8 - tooltipSize.height);
        }
      }

      tooltip!.style.left = `${left}px`;
      tooltip!.style.top = `${top}px`;
    }

    // Single source of truth for "which point is under the pointer right now" — used
    // by both mouse (continuous, small radius) and touch (discrete tap, larger radius)
    // instead of each input type running its own hit-test.
    function findHoveredPoint(x: number, y: number, radius: number): Point | null {
      return (
        points.find((p) => {
          if (p.isCentral || !p.phraseText) return false;
          const dx = p.x - x;
          const dy = p.y - y;
          return Math.sqrt(dx * dx + dy * dy) < radius;
        }) ?? null
      );
    }

    function setHoverTarget(hovered: Point | null, clientX: number, clientY: number) {
      if (hovered === hoverTarget) {
        // Once revealed, freeze position rather than continuing to hug the cursor on
        // every tick — with a button inside, that turns "move toward it" into a moving
        // target (each micro-movement drags the button the same direction). Only frozen
        // once actually visible — during the pre-reveal dwell, follow the cursor.
        const alreadyRevealed = tooltip!.classList.contains("visible");
        if (hoverTarget && !alreadyRevealed) positionTooltip(clientX, clientY);
        return;
      }

      hoverTarget = hovered;
      if (revealTimer) clearTimeout(revealTimer);
      tooltip!.classList.remove("visible");

      if (hovered) {
        const phraseText = hovered.phraseText!;
        revealTimer = setTimeout(() => {
          tooltipLead!.textContent = leadPhrase;
          tooltipText!.textContent = truncate(phraseText, TOOLTIP_MAX_LENGTH);

          // The tooltip's frame takes on this phrase's own point color — same diversity
          // already carried by the dots/connections/halos, now extended to the moment of
          // reading one. The button stays a fixed gold regardless (see its own className)
          // so the action itself reads the same no matter which color the frame is.
          const [cr, cg, cb] = hovered.color;
          tooltip!.style.borderColor = `rgba(${cr},${cg},${cb},0.28)`;
          tooltip!.style.boxShadow = `0 0 44px -10px rgba(${cr},${cg},${cb},0.35)`;

          // Must run before the tooltipSize measurement below — the button's label
          // (and the count line) changes the tooltip's rendered footprint.
          if (resonateButtonEl && hovered.phraseIndex !== null) {
            const phrase = phrases[hovered.phraseIndex];
            const already = resonatedIds.has(phrase.id);
            resonateButtonEl.textContent = already ? tObserve("resonatedLabel") : tObserve("resonateLabel");
            resonateButtonEl.disabled = already;
            resonateButtonEl.setAttribute("aria-pressed", String(already));
            if (resonateCountEl) resonateCountEl.textContent = tObserve("resonanceCount", { count: phrase.resonanceCount ?? 0 });
          }
          if (writeButtonEl && hovered.phraseIndex !== null) {
            const phrase = phrases[hovered.phraseIndex];
            writeButtonEl.hidden = !phrase.canReceiveLetters;
          }

          tooltipSize = {
            width: tooltip!.offsetWidth,
            height: tooltip!.offsetHeight,
          };
          positionTooltip(clientX, clientY);
          tooltip!.classList.add("visible");
        }, TOOLTIP_REVEAL_DELAY_MS);
      }
    }

    // Reads hoverTarget fresh at click time rather than capturing it at reveal time —
    // in practice the two can't diverge (a hovered point is frozen, and the button only
    // exists inside its own tooltip), but reading live costs nothing and is more robust.
    async function handleResonateClick() {
      if (!hoverTarget || hoverTarget.phraseIndex === null) return;
      const phraseId = phrases[hoverTarget.phraseIndex].id;
      if (resonatedIds.has(phraseId)) return;

      // fetch() doesn't throw on a 4xx/5xx status, only on real network failures — has
      // to be checked explicitly. Quiet failure either way (no error UI, no optimistic
      // update ahead of the real outcome), same posture as the rest of this experiment.
      let ok = false;
      try {
        const response = await fetch(`/api/phrases/${phraseId}/resonate`, { method: "POST" });
        ok = response.ok;
      } catch {
        ok = false;
      }
      if (!ok) return;

      resonatedIds.add(phraseId);
      if (resonateButtonEl) {
        resonateButtonEl.textContent = tObserve("resonatedLabel");
        resonateButtonEl.disabled = true;
        resonateButtonEl.setAttribute("aria-pressed", "true");
      }

      // Looked up by the id captured before the await, not hoverTarget.phraseIndex
      // again — hoverTarget could in principle have moved to a different point while
      // the request was in flight. Reflects the tap that just landed immediately,
      // without waiting on a refetch — a local mutation on this client's own copy of
      // the phrase, same reasoning as resonatedIds above.
      const phrase = phrases.find((p) => p.id === phraseId);
      if (phrase) {
        phrase.resonanceCount = (phrase.resonanceCount ?? 0) + 1;
        const currentPhraseId =
          hoverTarget && hoverTarget.phraseIndex !== null ? phrases[hoverTarget.phraseIndex].id : null;
        if (resonateCountEl && currentPhraseId === phraseId) {
          resonateCountEl.textContent = tObserve("resonanceCount", { count: phrase.resonanceCount });
        }
      }
    }

    function handleWriteClick() {
      if (!hoverTarget || hoverTarget.phraseIndex === null) return;
      const phrase = phrases[hoverTarget.phraseIndex];
      if (phrase.canReceiveLetters) onWritePhrase({ id: phrase.id, text: phrase.text });
    }

    if (resonateButtonEl) resonateButtonEl.addEventListener("click", handleResonateClick);
    writeButtonEl.addEventListener("click", handleWriteClick);

    // Once a real touch happens, stop reacting to mousemove — mobile browsers fire a
    // single synthetic mousemove/click after touchend, and letting both handlers run
    // double-processes the same tap with two different (and conflicting) hit radii.
    let isTouchMode = false;

    function handleMouseMove(e: MouseEvent) {
      if (isTouchMode) return;
      mouse.x = e.clientX;
      mouse.y = e.clientY;

      // Cursor is over the tooltip itself right now — leave hoverTarget alone
      // regardless of distance from the point (see isOverTooltipRect above).
      if (hoverTarget && isOverTooltipRect(e.clientX, e.clientY)) {
        if (hoverLossTimer) {
          clearTimeout(hoverLossTimer);
          hoverLossTimer = null;
        }
        return;
      }

      const hovered = findHoveredPoint(e.clientX, e.clientY, MOUSE_HOVER_RADIUS);

      if (hovered) {
        if (hoverLossTimer) {
          clearTimeout(hoverLossTimer);
          hoverLossTimer = null;
        }
        setHoverTarget(hovered, e.clientX, e.clientY);
        return;
      }

      if (hoverTarget) {
        // Not over a point or the tooltip right now, but could just be mid-transit
        // between them — give it a brief grace window before actually closing,
        // instead of hiding on this first missed tick.
        if (!hoverLossTimer) {
          hoverLossTimer = setTimeout(() => {
            hoverLossTimer = null;
            setHoverTarget(null, e.clientX, e.clientY);
          }, HOVER_LOSS_GRACE_MS);
        }
        return;
      }

      setHoverTarget(null, e.clientX, e.clientY);
    }

    function handleTouchStart(e: TouchEvent) {
      const touch = e.touches[0];
      if (!touch) return;
      isTouchMode = true;

      // The resonate button is the one element inside the (otherwise pointer-events-none)
      // tooltip that can actually be the real touch target — everything else in the
      // tooltip stays pointer-events-none, so a tap there always falls through to the
      // canvas and is safe to treat as "tap anywhere closes it" below. A tap that lands
      // on the button itself must not be treated as that dismiss gesture, or it would
      // close the tooltip instead of activating the button. Returning here (without
      // touching hoverTarget) lets the browser's native touch-to-click synthesis fire a
      // real click on the button afterward, handled by handleResonateClick above.
      const touchTarget = e.target as Node | null;
      if (
        resonateButtonEl &&
        writeButtonEl &&
        touchTarget &&
        (resonateButtonEl.contains(touchTarget) || writeButtonEl.contains(touchTarget))
      ) {
        return;
      }

      if (hoverTarget) {
        // A tap while something is open only dismisses it — it must never also open
        // whatever neighboring dot the same tap happened to land near, or closing one
        // reads as "randomly opened another" (exactly the mobile bug being fixed).
        mouse.x = -999;
        mouse.y = -999;
        setHoverTarget(null, touch.clientX, touch.clientY);
        return;
      }

      mouse.x = touch.clientX;
      mouse.y = touch.clientY;
      const hovered = findHoveredPoint(touch.clientX, touch.clientY, TOUCH_HOVER_RADIUS);
      setHoverTarget(hovered, touch.clientX, touch.clientY);
    }

    window.addEventListener("resize", handleResize);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("touchstart", handleTouchStart, { passive: true });

    let t = 0;
    function drawFrame() {
      ctx!.clearRect(0, 0, width, height);
      ctx!.fillStyle = SCENE_BG_HEX;
      ctx!.fillRect(0, 0, width, height);
      t += 0.012;

      // Push apart any pair that's drifted too close, so points never fully overlap
      // (the cursor-attraction in update() would otherwise pile several onto one spot),
      // and pull emotionally-similar phrases toward each other regardless of distance —
      // the corpus settles into clusters by meaning rather than by chance placement.
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i];
          const b = points[j];
          if (a.isCentral || b.isCentral) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d === 0) continue;
          const nx = dx / d;
          const ny = dy / d;

          // Global repulsion: every pair, always on, stronger at close range. This is what
          // keeps separate clusters apart — a short-range-only repel lets attraction pull
          // every cluster toward the whole corpus's center of mass.
          const repelForce = REPEL_SCALE / (d * d);
          a.vx += nx * repelForce;
          a.vy += ny * repelForce;
          b.vx -= nx * repelForce;
          b.vy -= ny * repelForce;

          // Hard collision floor: once truly touching, an extra short-range push guarantees
          // no two dots ever fully overlap regardless of what else is pulling on them.
          if (d < COLLISION_DIST) {
            const force = (1 - d / COLLISION_DIST) * COLLISION_STRENGTH;
            a.vx += nx * force;
            a.vy += ny * force;
            b.vx -= nx * force;
            b.vy -= ny * force;
          }

          if (a.phraseIndex !== null && b.phraseIndex !== null) {
            const sim = similarities[a.phraseIndex][b.phraseIndex];
            if (sim > ATTRACTION_THRESHOLD) {
              const force = (sim - ATTRACTION_THRESHOLD) * ATTRACTION_STRENGTH * Math.min(d, ATTRACTION_MAX_DIST);
              a.vx -= nx * force;
              a.vy -= ny * force;
              b.vx += nx * force;
              b.vy += ny * force;
            }
          }
        }
      }

      points.forEach((p) => {
        if (p.isCentral) return;
        repelFromZone(p, buttonZone, UI_EXCLUSION_MARGIN, UI_EXCLUSION_STRENGTH);
        repelFromZone(p, captionZone, UI_EXCLUSION_MARGIN, UI_EXCLUSION_STRENGTH);
        if (soundToggleZone) repelFromZone(p, soundToggleZone, UI_EXCLUSION_MARGIN, UI_EXCLUSION_STRENGTH);
      });

      points.forEach((p) => {
        p.hovered = p === hoverTarget;
      });
      points.forEach((p) => p.update(width, height, mouse));

      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i];
          const b = points[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < CONN_DIST) {
            const alpha = (1 - d / CONN_DIST) * 0.18;
            const [r, g, bv] = a.color;
            ctx!.beginPath();
            ctx!.moveTo(a.x, a.y);
            ctx!.lineTo(b.x, b.y);
            ctx!.strokeStyle = `rgba(${r},${g},${bv},${alpha})`;
            ctx!.lineWidth = 0.5;
            ctx!.stroke();
          }
        }
      }

      points.forEach((p) => p.draw(ctx!, t));
    }
    const { stop } = startAnimationLoop(drawFrame);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("touchstart", handleTouchStart);
      if (resonateButtonEl) resonateButtonEl.removeEventListener("click", handleResonateClick);
      writeButtonEl.removeEventListener("click", handleWriteClick);
      stop();
      if (revealTimer) clearTimeout(revealTimer);
      if (hoverLossTimer) clearTimeout(hoverLossTimer);
    };
  }, [phrases, similarities, leadPhrases, onWritePhrase, tObserve]);

  return (
    <>
      <canvas ref={canvasRef} className="fixed inset-0 h-full w-full" />

      <div
        ref={captionZoneRef}
        className="fixed top-24 left-12 z-10 max-w-[260px] whitespace-pre-line text-[16px] leading-[1.7] tracking-[.3px] text-white/22 sm:top-auto sm:bottom-12"
      >
        {tObserve("caption")}
      </div>

      <ScreenCta ref={buttonZoneRef} href="/remember" label={tObserve("enterCta")} accentRgb="200,160,30" />

      <div
        ref={tooltipRef}
        className="pointer-events-none fixed max-w-[300px] overflow-visible rounded-2xl border bg-[rgba(18,15,11,0.72)] px-5 py-4 text-center opacity-0 backdrop-blur-sm transition-opacity duration-700 [&.visible]:opacity-100"
      >
        <div ref={tooltipLeadRef} className="text-[length:var(--text-quote-secondary)] tracking-[1.2px] text-white/35 uppercase" />
        <div
          ref={tooltipTextRef}
          className="mt-1.5 text-[length:var(--text-quote-primary)] leading-[1.5] tracking-[.3px] text-white/60"
        />
        <div ref={resonateCountRef} className="mt-2 text-[length:var(--text-quote-secondary)] tracking-[.2px] text-white/35" />
        <button
          ref={resonateButtonRef}
          type="button"
          className="pointer-events-auto mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[rgba(200,160,30,0.3)] bg-[rgba(200,160,30,0.06)] px-3 py-1.5 text-[13px] tracking-[.2px] text-white/60 transition-all duration-300 hover:scale-105 hover:border-[rgba(200,160,30,0.55)] hover:bg-[rgba(200,160,30,0.12)] active:scale-95 disabled:hover:scale-100"
        />
        <button
          ref={writeButtonRef}
          type="button"
          aria-label={tObserve("writeLetterLabel")}
          className="group/letter-stamp pointer-events-auto mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[rgba(210,158,32,0.3)] bg-[rgba(210,158,32,0.06)] px-3 py-1.5 text-[13px] tracking-[.2px] text-[rgba(242,192,99,0.75)] transition-all duration-300 hover:scale-105 hover:border-[rgba(210,158,32,0.55)] hover:bg-[rgba(210,158,32,0.12)] active:scale-95 lg:absolute lg:-right-14 lg:-top-8 lg:mt-0 lg:flex lg:h-14 lg:w-14 lg:flex-col lg:justify-center lg:gap-0 lg:rounded-[4px] lg:px-2 lg:py-2 lg:text-center lg:text-balance lg:text-[12px] lg:leading-[1.35] lg:tracking-[.3px] lg:-rotate-[5deg] lg:bg-[rgba(22,18,10,0.94)] lg:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.7)] lg:outline lg:outline-1 lg:outline-dashed lg:outline-offset-[3px] lg:outline-[rgba(210,158,32,0.35)] lg:hover:h-[112px] lg:hover:w-[96px] lg:hover:gap-2 lg:hover:py-3 lg:hover:-rotate-[2deg] lg:hover:bg-[rgba(38,30,12,0.97)] lg:focus-visible:h-[112px] lg:focus-visible:w-[96px] lg:focus-visible:gap-2 lg:focus-visible:py-3 lg:focus-visible:-rotate-[2deg] lg:focus-visible:bg-[rgba(38,30,12,0.97)]"
        >
          <svg
            width="16"
            height="12"
            viewBox="0 0 16 12"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          >
            <rect x=".6" y=".6" width="14.8" height="10.8" rx="1.5" />
            <path d="M.8 1l7.2 5.4L15.2 1" />
          </svg>
          <span className="lg:max-h-0 lg:overflow-hidden lg:opacity-0 lg:transition-[max-height,opacity] lg:duration-200 lg:group-hover/letter-stamp:max-h-12 lg:group-hover/letter-stamp:opacity-100 lg:group-focus-visible/letter-stamp:max-h-12 lg:group-focus-visible/letter-stamp:opacity-100">
            {tObserve("writeLetterLabel")}
          </span>
        </button>
      </div>
    </>
  );
}
