import { describe, expect, it } from "vitest";

import { BOOK_LANGUAGE_OPTIONS } from "./languages.ts";
import {
  getVoiceLabel,
  languageCodeFromName,
  languageLabel,
  providerOfVoice,
  PROVIDER_ORDER,
  staticVoices,
  voiceMissingEngine,
  type Voice,
} from "./voices.ts";

describe("voiceMissingEngine", () => {
  const bgtts = staticVoices.find((v) => v.id === "bg-bgtts:female") as Voice;
  const source = (installed: Record<string, boolean>) => ({ installed, runtime: "source" as const });

  it("names the setup step for an engine whose env is absent, and nothing while unknown", () => {
    expect(voiceMissingEngine(bgtts, source({ piper: true, bgtts: false }))).toMatch(/setup --bgtts/);
    expect(voiceMissingEngine(bgtts, source({ piper: true, bgtts: true }))).toBeNull();
    expect(voiceMissingEngine(bgtts, undefined)).toBeNull();
    expect(voiceMissingEngine(staticVoices.find((v) => v.id === "bg-mms:bul") as Voice, source({ bgtts: false }))).toBeNull();
  });

  // A packaged build has no setup script to run, so it must not tell anyone to run one
  it("says which build lacks it instead of naming a command a packaged app cannot run", () => {
    expect(voiceMissingEngine(bgtts, { installed: { bgtts: false }, runtime: "desktop" })).toBe("Not in the desktop app yet");
    expect(voiceMissingEngine(bgtts, { installed: { bgtts: false }, runtime: "docker" })).toBe("Not in the Docker image yet");
  });

  it("points at the download when the app can build the engine itself, and says so while it does", () => {
    const install = (installing: boolean) => ({ bgtts: { installable: true, installing } });
    expect(voiceMissingEngine(bgtts, { installed: { bgtts: false }, runtime: "desktop", install: install(false) })).toMatch(/Download and set up/);
    expect(voiceMissingEngine(bgtts, { installed: { bgtts: false }, runtime: "desktop", install: install(true) })).toMatch(/^Setting up/);
    expect(voiceMissingEngine(bgtts, { installed: { bgtts: true }, runtime: "desktop", install: install(false) })).toBeNull();
  });
});

describe("getVoiceLabel", () => {
  it("names a voice, and a retired one by what it was rather than its id", () => {
    expect(getVoiceLabel("bg-bgtts:male2")).toBe("BgTTS-38M male 2 (M)");
    expect(getVoiceLabel("bg-mlx:narrator")).toBe("BG-TTS V5 (retired)");
    expect(getVoiceLabel("kugel:default")).toBe("KugelAudio (retired)");
  });
});

describe("language codes", () => {
  it("names Serbian and Croatian, so a book can be set to either", () => {
    expect(languageCodeFromName("Serbian")).toBe("sr");
    expect(languageCodeFromName("Croatian")).toBe("hr");
    expect(languageLabel("sr")).toBe("Serbian");
    expect(languageLabel("hr")).toBe("Croatian");
  });

  it("offers both in the book-language dropdown", () => {
    expect(BOOK_LANGUAGE_OPTIONS).toEqual(
      expect.arrayContaining([
        { code: "sr", label: "Serbian" },
        { code: "hr", label: "Croatian" },
      ]),
    );
  });
});

describe("the Serbian narrators", () => {
  it("are their own provider, right after the Bulgarian ones", () => {
    expect(providerOfVoice({ id: "sr-styletts2:dragana" })).toBe("Serbian narrators");
    expect(PROVIDER_ORDER.indexOf("Serbian narrators")).toBe(PROVIDER_ORDER.indexOf("Bulgarian narrators") + 1);
  });

  it("list the nine voices under Serbian, without gender and without speed", () => {
    const serbian = staticVoices.filter((v) => v.id.startsWith("sr-styletts2:"));
    expect(serbian.map((v) => v.id)).toEqual([
      "sr-styletts2:dragana", "sr-styletts2:fisherman", "sr-styletts2:businessman", "sr-styletts2:student",
      "sr-styletts2:vendor", "sr-styletts2:librarian", "sr-styletts2:girl", "sr-styletts2:instructor", "sr-styletts2:presenter",
    ]);
    for (const voice of serbian) {
      expect(voice.language).toBe("sr");
      expect(voice.gender).toBeNull();
      expect(voice.supportsSpeed).toBe(false);
    }
    expect(getVoiceLabel("sr-styletts2:dragana")).toBe("Dragana");
  });
});
