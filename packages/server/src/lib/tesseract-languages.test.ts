import { describe, expect, it } from "vitest";

import { isoForPack, languageFollowsScript, packsForScript, packsForUnknownScript, tesseractLanguage, tesseractLanguageForScript, trialWinner } from "./tesseract-languages.ts";

// Mirrors BOOK_LANGUAGE_OPTIONS in packages/web/src/lib/languages.ts, which the server cannot import.
const BOOK_LANGUAGE_CODES = [
  "ar", "bg", "hr", "cs", "da", "nl", "en", "fi", "fr", "de", "el", "he", "hi", "hu", "id",
  "it", "ja", "ko", "no", "pl", "pt", "ro", "ru", "sk", "es", "sr", "sv", "tr", "uk", "vi",
];

describe("tesseractLanguage", () => {
  it("maps every code the book-language dropdown offers", () => {
    for (const code of BOOK_LANGUAGE_CODES) {
      const language = tesseractLanguage(code);
      expect(language.pack, code).toMatch(/^[a-z_]+$/);
      expect(language.name, code).not.toBe("");
    }
  });

  it("reads a book with no language set as English", () => {
    expect(tesseractLanguage(null)).toEqual({ pack: "eng", name: "English" });
    expect(tesseractLanguage("")).toEqual({ pack: "eng", name: "English" });
  });

  it("names the code it cannot map instead of quietly reading the page as English", () => {
    expect(() => tesseractLanguage("xx")).toThrow(/"xx"/);
  });

  it("reads Serbian in the script the page is written in", () => {
    expect(languageFollowsScript("sr")).toBe(true);
    expect(languageFollowsScript("bg")).toBe(false);
    expect(languageFollowsScript(null)).toBe(false);

    expect(tesseractLanguageForScript("sr", "Cyrillic")).toEqual({ pack: "srp", name: "Serbian" });
    expect(tesseractLanguageForScript("sr", "Latin")).toEqual({ pack: "srp_latn", name: "Serbian, Latin" });
    expect(tesseractLanguageForScript("sr", null)).toEqual({ pack: "srp", name: "Serbian" });

    // A script that is neither of the language's two falls to the first pack; "constructor" is
    // inherited from Object.prototype, not one of the language's own keys.
    expect(tesseractLanguageForScript("sr", "Han")).toEqual({ pack: "srp", name: "Serbian" });
    expect(languageFollowsScript("constructor")).toBe(false);
    // …and so do the script's own lookup and the table that maps a script to its packs
    expect(tesseractLanguageForScript("sr", "constructor")).toEqual({ pack: "srp", name: "Serbian" });
    expect(packsForScript("constructor")).toEqual([]);

    expect(() => tesseractLanguageForScript("bg", "Cyrillic")).toThrow(/"bg"/);
  });

  it("refuses an inherited lookup name for what it is", () => {
    expect(() => tesseractLanguage("constructor")).toThrow(/no language pack mapped/);
    expect(isoForPack("constructor")).toBeNull();
    expect(() => tesseractLanguageForScript("constructor", "Latin")).toThrow(/one pack/);
  });

  it("files both Serbian packs under Serbian, so choosing either saves the book's language", () => {
    expect(isoForPack("srp")).toBe("sr");
    expect(isoForPack("srp_latn")).toBe("sr");
  });

  it("suggests the Latin Serbian pack for a Latin page once the earlier Latin packs are missing", () => {
    const latin = packsForScript("Latin");
    expect(latin).toContain("srp_latn");
    // After Croatian, so the first installed pack is still Croatian when both are there
    expect(latin.indexOf("srp_latn")).toBeGreaterThan(latin.indexOf("hrv"));
    expect(latin.find((p) => ["srp_latn"].includes(p))).toBe("srp_latn");
  });
});

describe("packsForUnknownScript", () => {
  // What a script-following language is read as when no sampled page's script could be read
  const serbian = (installed: string[]) => packsForUnknownScript("sr", installed);

  it("stands in with the one pack installed, whichever of the two it is", () => {
    expect(serbian(["eng", "osd", "srp"])).toEqual({ how: "only", choice: { pack: "srp", name: "Serbian" } });
    expect(serbian(["srp_latn"])).toEqual({ how: "only", choice: { pack: "srp_latn", name: "Serbian, Latin" } });
  });

  it("sends both packs to a trial when both are installed, Cyrillic first", () => {
    expect(serbian(["srp", "srp_latn"])).toEqual({
      how: "trial",
      choices: [{ pack: "srp", name: "Serbian" }, { pack: "srp_latn", name: "Serbian, Latin" }],
    });
  });

  it("names both packs when neither is installed", () => {
    expect(serbian(["eng", "osd"])).toEqual({
      how: "missing",
      wanted: [{ pack: "srp", name: "Serbian" }, { pack: "srp_latn", name: "Serbian, Latin" }],
    });
  });

  it("refuses a language that is read with one pack whatever the script", () => {
    expect(() => packsForUnknownScript("bg", [])).toThrow(/one pack/);
  });
});

describe("trialWinner", () => {
  it("keeps the pack that read the larger share of confident words, ties included", () => {
    expect(trialWinner([0.71, 0.04])).toBe(0);
    expect(trialWinner([0.04, 0.71])).toBe(1);
    expect(trialWinner([0, 0])).toBe(0);
    expect(trialWinner([])).toBe(0);
  });
});
