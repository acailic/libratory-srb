import { describe, expect, it } from "vitest";

import { languageOcrNote } from "./ExtractModal.tsx";

describe("languageOcrNote", () => {
  it("says where the script reading really happens, not that every page is sampled", () => {
    expect(languageOcrNote(true, "Serbian")).toBe(
      "Read as Serbian, the book's language, in the script OSD reads from a few of its pages.",
    );
  });

  it("keeps the plain note for the languages read with one pack", () => {
    expect(languageOcrNote(false, "Bulgarian")).toBe("Read as Bulgarian, the book's language.");
  });
});
