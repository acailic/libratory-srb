import { describe, expect, it } from "vitest";

import { languageCode } from "./language-code.ts";

describe("languageCode", () => {
  it("passes an ISO code through, which is what the book row holds now", () => {
    expect(languageCode("en")).toBe("en");
    expect(languageCode("bg")).toBe("bg");
    expect(languageCode("pt-BR")).toBe("pt-br");
  });

  it("still translates the names older rows were written with", () => {
    expect(languageCode("Bulgarian")).toBe("bg");
  });

  it("says nothing rather than guessing at something that is not a language", () => {
    expect(languageCode("gibberish text")).toBe("und");
  });

  it("maps known names, defaults original to en and unknown to und", () => {
    expect(languageCode("Bulgarian")).toBe("bg");
    expect(languageCode(null)).toBe("en");
    expect(languageCode("Klingon")).toBe("und");
  });

  // The read-along builder's contract rests on these two: null is en, an unreadable name is und
  it("answers und for the export's unreadable name and en for nothing set", () => {
    expect(languageCode("no such language")).toBe("und");
    expect(languageCode(null)).toBe("en");
  });

  it("does not read an inherited name as a language", () => {
    expect(languageCode("constructor")).toBe("und");
    expect(languageCode("toString")).toBe("und");
    expect(languageCode("__proto__")).toBe("und");
  });
});
