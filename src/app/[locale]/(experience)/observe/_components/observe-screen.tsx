"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRitualState } from "@/app/_components/experience-state/ritual";
import { ScreenHeader } from "../../_shared/screen-header";
import { requestVisitorReturnKey } from "../../_shared/letters/request-visitor-return-key";
import { FirstLetterFlow, useObserveLetterFor } from "../../mirror/_components/first-letter-flow";
import { ObserveCanvas } from "../observe-canvas";
import { ObserveTransition } from "./observe-transition";
import { ObserveMeditation } from "./observe-meditation";

type Phrase = { id: string; text: string; resonanceCount?: number; canReceiveLetters: boolean };
type ObserveData = { phrases: Phrase[]; similarities: number[][] };
type FetchState = "loading" | "ready" | "error";

const INITIAL_TIMEOUT_MS = 10000;
const RETRY_INTERVAL_MS = 6000;

// Orchestrates the handoff from /arrive: the ritual transition always plays to
// completion regardless of how long /api/observe takes, and the real canvas only
// mounts once both the ritual and the fetch are done — whichever finishes last. A
// fetch that fails or times out falls through to a static meditation screen instead
// of a dead end, retried silently in the background; see observe-meditation.tsx for
// how a recovery mid-meditation is offered rather than forced.
export function ObserveScreen() {
  const t = useTranslations("observe");
  const locale = useLocale();
  const [animationDone, setAnimationDone] = useState(false);
  const [fetchState, setFetchState] = useState<FetchState>("loading");
  const [data, setData] = useState<ObserveData | null>(null);
  const [showMeditation, setShowMeditation] = useState(false);
  const [selectedPhrase, setSelectedPhrase] = useState<Phrase | null>(null);

  // Whether the meditation fallback should trigger this render — latched below rather
  // than in an effect, since a later retry succeeding must not un-trigger it; only
  // ObserveMeditation's onResume can turn showMeditation back off.
  const meditationTriggered = animationDone && fetchState === "error";
  const [committedMeditationTriggered, setCommittedMeditationTriggered] = useState(meditationTriggered);

  useEffect(() => {
    let cancelled = false;
    let attempting = false;
    let retryId: ReturnType<typeof setInterval> | null = null;

    async function attempt(timeoutMs: number | null) {
      if (attempting) return;
      attempting = true;

      const controller = timeoutMs ? new AbortController() : undefined;
      const timeoutId = timeoutMs ? window.setTimeout(() => controller!.abort(), timeoutMs) : null;

      try {
        const res = await fetch(`/api/observe?locale=${locale}`, { signal: controller?.signal });
        if (timeoutId) clearTimeout(timeoutId);
        if (!res.ok) throw new Error("server error");
        const body = (await res.json()) as ObserveData;
        if (cancelled) return;

        setData(body);
        setFetchState("ready");
        if (retryId) {
          clearInterval(retryId);
          retryId = null;
        }
      } catch {
        if (timeoutId) clearTimeout(timeoutId);
        if (cancelled) return;

        setFetchState("error");
        if (!retryId) {
          retryId = setInterval(() => attempt(null), RETRY_INTERVAL_MS);
        }
      } finally {
        attempting = false;
      }
    }

    attempt(INITIAL_TIMEOUT_MS);

    return () => {
      cancelled = true;
      if (retryId) clearInterval(retryId);
    };
  }, [locale]);

  // Adjusting state during render (React's recommended alternative to an effect here:
  // https://react.dev/learn/you-might-not-need-an-effect) — fires exactly once, the
  // render where meditationTriggered first flips true.
  if (meditationTriggered !== committedMeditationTriggered) {
    setCommittedMeditationTriggered(meditationTriggered);
    if (meditationTriggered) {
      setShowMeditation(true);
    }
  }

  const outcomeReady = animationDone && fetchState !== "loading";

  if (!outcomeReady) {
    return <ObserveTransition onComplete={() => setAnimationDone(true)} />;
  }

  if (showMeditation) {
    return <ObserveMeditation readyToResume={fetchState === "ready"} onResume={() => setShowMeditation(false)} />;
  }

  if (selectedPhrase) {
    return <ObserveLetterEntry phrase={selectedPhrase} onBack={() => setSelectedPhrase(null)} />;
  }

  if (data) {
    return (
      <>
        <ObserveCanvas
          phrases={data.phrases}
          similarities={data.similarities}
          onWritePhrase={({ id }) => setSelectedPhrase(data.phrases.find((phrase) => phrase.id === id) ?? null)}
        />
        <ScreenHeader tagline={t("tagline")} />
      </>
    );
  }

  return null;
}

function ObserveLetterEntry({ phrase, onBack }: { phrase: Phrase; onBack: () => void }) {
  const t = useTranslations("mirror.letter");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { setObserveLetter, startRitualOperation } = useRitualState();
  const letter = useObserveLetterFor(phrase.id);
  const mounted = useRef(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (letter?.backOnPhrase) {
      setObserveLetter(null);
      onBack();
    }
  }, [letter?.backOnPhrase, onBack, setObserveLetter]);

  useEffect(() => {
    if (letter || message) return;
    const isCurrentRitual = startRitualOperation();
    let cancelled = false;

    async function requestSeal() {
      const result = await requestVisitorReturnKey({ phraseId: phrase.id, locale });
      if (cancelled || !mounted.current || !isCurrentRitual()) return;
      if (result.type === "created") {
        setObserveLetter({
          phraseId: phrase.id,
          phase: "keeping",
          backOnPhrase: false,
          key: { returnKey: result.returnKey, sentence: result.sentence },
          draft: "",
          outcome: null,
        });
        return;
      }
      setMessage(
        result.type === "letters_closed"
          ? t("lettersClosed")
          : result.type === "unavailable"
            ? t("unavailable")
            : result.reason === "too_many"
              ? t("tooMany")
              : result.reason === "offline"
                ? tc("errors.couldntConnect")
                : t("requestFailed")
      );
    }

    requestSeal();
    return () => {
      cancelled = true;
    };
  }, [letter, locale, message, onBack, phrase.id, setObserveLetter, startRitualOperation, t, tc]);

  if (letter && !letter.backOnPhrase) return <FirstLetterFlow phraseId={phrase.id} phraseText={phrase.text} />;

  return (
    <>
      <ScreenHeader tagline={t("writingTagline")} />
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-6 px-8 py-24 text-center">
        <p role="status" className="text-[13px] leading-[1.6] text-white/65">
          {message ?? t("requesting")}
        </p>
        {message && (
          <button type="button" onClick={onBack} className="text-[12px] tracking-[.5px] text-white/45 underline underline-offset-4">
            {t("backToPhrase")}
          </button>
        )}
      </div>
    </>
  );
}
