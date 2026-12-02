// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import en from "../../../../../../messages/en.json";
import es from "../../../../../../messages/es.json";
import { LetterSendScene, type LetterSendStage } from "./letter-send-scene";

const STAGES: LetterSendStage[] = ["tracing", "leaving", "left", "fading"];

function renderScene(stage: LetterSendStage, messages: typeof es | typeof en = es, locale = "es") {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <LetterSendScene stage={stage} comeBack={messages.mailbox.send.comeBack} />
    </NextIntlClientProvider>
  );
}

const stamp = () => document.querySelector<HTMLElement>("[data-postage-stamp]");
const slot = () => document.querySelector("[data-stamp-slot]");

afterEach(() => {
  cleanup();
});

describe("LetterSendScene, the postage stamp (#294)", () => {
  it.each(STAGES)("has the stamp on the envelope, over its place, while %s", (stage) => {
    renderScene(stage);

    const envelope = document.querySelector("[data-envelope]")!;
    expect(envelope.contains(stamp())).toBe(true);
    expect(envelope.contains(slot())).toBe(true);
  });

  it("lands the stamp while the letter is being sent", () => {
    renderScene("tracing");

    expect(stamp()!.classList.contains("letter-send-stamp-place")).toBe(true);
    expect(stamp()!.classList.contains("letter-send-stamp-lift")).toBe(false);
  });

  it("takes the stamp off when the letter didn't leave", () => {
    renderScene("fading");

    expect(stamp()!.classList.contains("letter-send-stamp-lift")).toBe(true);
    expect(stamp()!.classList.contains("letter-send-stamp-place")).toBe(false);
  });

  it.each(["leaving", "left"] as const)("keeps the stamp at rest, with no flight, while %s", (stage) => {
    renderScene(stage);

    expect(stamp()!.classList.contains("letter-send-stamp-place")).toBe(false);
    expect(stamp()!.classList.contains("letter-send-stamp-lift")).toBe(false);
  });

  it("carries Refugio's name and the star the envelope becomes, and nothing about the person", () => {
    renderScene("leaving");

    expect(Array.from(stamp()!.querySelectorAll("span"), (word) => word.textContent)).toEqual(["REFUGIO", "CORREO"]);
    // One drawing only, the star: no QR, no picture, nothing that could be someone's seal.
    expect(stamp()!.querySelectorAll("svg")).toHaveLength(1);
    expect(stamp()!.querySelectorAll("img, [role='img']")).toHaveLength(0);
    const printed = stamp()!.querySelector("path")!.getAttribute("d");
    expect(printed).toBe(document.querySelector("[data-star] path")!.getAttribute("d"));
  });

  it("speaks English when the visitor does", () => {
    renderScene("tracing", en, "en");

    expect(Array.from(stamp()!.querySelectorAll("span"), (word) => word.textContent)).toEqual(["REFUGIO", "POST"]);
  });
});
