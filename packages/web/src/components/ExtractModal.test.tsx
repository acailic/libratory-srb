import { describe, expect, it } from "vitest";

import { languageOcrNote } from "./ExtractModal.tsx";

// The note is a pure function of the two things the modal knows about its language, so it is asked
// here directly. What this cannot see is the modal's own call — that it hands the note whether the
// language follows the script, and not how many packs have loaded; rendering the modal would need
// the query client and the server's answers.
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
