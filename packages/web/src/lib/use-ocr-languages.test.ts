import { describe, expect, it } from "vitest";

import { packsForBookLanguage, type OcrLanguage } from "./use-ocr-languages.ts";

const pack = (code: string, iso: string | null) => ({ code, iso }) as OcrLanguage;

describe("packsForBookLanguage", () => {
  const languages = [pack("eng", "en"), pack("srp", "sr"), pack("srp_latn", "sr"), pack("bul", "bg")];

  it("gives a language written in two scripts both of its packs", () => {
    expect(packsForBookLanguage(languages, "sr").map((l) => l.code)).toEqual(["srp", "srp_latn"]);
  });

  it("gives every other language its one pack, and English when no language is set", () => {
    expect(packsForBookLanguage(languages, "bg").map((l) => l.code)).toEqual(["bul"]);
    expect(packsForBookLanguage(languages, null).map((l) => l.code)).toEqual(["eng"]);
    expect(packsForBookLanguage(languages, "xx")).toEqual([]);
  });
});
