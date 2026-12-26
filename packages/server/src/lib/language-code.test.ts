import { describe, expect, it } from "vitest";

import { languageCode } from "./language-code.ts";

describe("languageCode", () => {
  it("passes an ISO code through, script and region subtags and all, which is what the book row holds now", () => {
    expect(languageCode("en")).toBe("en");
    expect(languageCode("bg")).toBe("bg");
    expect(languageCode("sr-Latn")).toBe("sr-latn");
    expect(languageCode("pt-BR")).toBe("pt-br");
  });

  it("still translates the names older rows were written with, Serbian and Croatian among them", () => {
    expect(languageCode("Bulgarian")).toBe("bg");
    expect(languageCode("Serbian")).toBe("sr");
    expect(languageCode("Croatian")).toBe("hr");
  });

  it("answers en for nothing set and und for something that is not a language", () => {
    expect(languageCode(null)).toBe("en");
    expect(languageCode("")).toBe("en");
    expect(languageCode("gibberish text")).toBe("und");
    expect(languageCode("Klingon")).toBe("und");
  });

  it("does not read an inherited name as a language", () => {
    expect(languageCode("constructor")).toBe("und");
    expect(languageCode("toString")).toBe("und");
    expect(languageCode("__proto__")).toBe("und");
  });
});
