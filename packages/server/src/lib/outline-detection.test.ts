import { beforeEach, describe, expect, it, vi } from "vitest";

import { detectChaptersInBlocks, type FlatBlock } from "./marker.ts";
import type { OutlineEntry, OutlineReader } from "./pdf-outline.ts";
import { detectChaptersWithLlm } from "./toc-detect.ts";

// The outline is a way of not asking a model; whether one was asked is what one test here checks
vi.mock("./toc-detect.ts", () => ({ detectChaptersWithLlm: vi.fn() }));

function heading(text: string, page: number): FlatBlock {
  return { type: "SectionHeader", text, hierarchy: null, level: 1, page, included: true };
}
function text(page: number, words: number): FlatBlock {
  return { type: "Text", text: Array.from({ length: words }, () => "word").join(" "), hierarchy: null, page, included: true };
}
const entries: OutlineEntry[] = [
  { title: "First", page: 1, level: 1 },
  { title: "Second", page: 10, level: 1 },
  { title: "Third", page: 20, level: 1 },
];
const numbered = (): FlatBlock[] => [
  heading("Chapter 1 One", 1), text(1, 2000),
  heading("Chapter 2 Two", 10), text(10, 2000),
  heading("Chapter 3 Three", 20), text(20, 2000),
];

let logs: string[];
const log = async (message: string) => {
  logs.push(message);
};
beforeEach(() => {
  logs = [];
  vi.mocked(detectChaptersWithLlm).mockReset();
});

describe("detectChaptersInBlocks", () => {
  it("splits by the PDF's own outline and keeps its titles", async () => {
    const blocks = [heading("First", 1), text(1, 2000), heading("Second", 10), text(10, 2000), heading("Third", 20), text(20, 2000)];
    const reader: OutlineReader = async () => entries;

    const result = await detectChaptersInBlocks(blocks, "/books/one.pdf", log, { readOutline: reader });

    expect(result.method).toBe("outline");
    expect(result.chapters.map((c) => c.title)).toEqual(["First", "Second", "Third"]);
    expect(logs).toEqual(["Using the PDF's own outline: 3 of 3 bookmarks with a page are chapters (depth 1)"]);
  });

  it("falls through to the headings when the outline cannot be used, and says why", async () => {
    const reader: OutlineReader = async () => entries.slice(0, 2);

    const result = await detectChaptersInBlocks(numbered(), "/books/one.pdf", log, { readOutline: reader });

    expect(result.method).toBe("numbered-headings");
    expect(result.chapters.map((c) => c.title)).toEqual(["Chapter 1 One", "Chapter 2 Two", "Chapter 3 Three"]);
    expect(logs).toEqual(["PDF outline not used (only 2 bookmark(s) point at a page) — detecting chapters as usual"]);
  });

  it("logs a reader that fails and carries on", async () => {
    const reader: OutlineReader = async () => {
      throw new Error("no pypdf");
    };

    const result = await detectChaptersInBlocks(numbered(), "/books/one.pdf", log, { readOutline: reader });

    expect(result.method).toBe("numbered-headings");
    expect(logs).toEqual(["PDF outline could not be read: no pypdf — detecting chapters as usual"]);
  });

  it("asks no model when the outline is used, and asks one when it is not", async () => {
    await detectChaptersInBlocks(numbered(), "/books/one.pdf", log, { readOutline: async () => entries, llmChapterDetection: true });
    expect(detectChaptersWithLlm).not.toHaveBeenCalled();

    await detectChaptersInBlocks(numbered(), "/books/one.pdf", log, { readOutline: async () => entries.slice(0, 2), llmChapterDetection: true });
    expect(detectChaptersWithLlm).toHaveBeenCalledTimes(1);
  });

  it("reads the bookmarks from the original file when the pages came from a searchable copy", async () => {
    const blocks = [heading("First", 1), text(1, 2000), heading("Second", 10), text(10, 2000), heading("Third", 20), text(20, 2000)];
    const seen: string[] = [];
    const reader: OutlineReader = async (pdfPath) => {
      seen.push(pdfPath);
      return entries;
    };

    await detectChaptersInBlocks(blocks, "/books/scan.ocr.pdf", log, { readOutline: reader, outlinePdfPath: "/books/scan.pdf" });
    await detectChaptersInBlocks(blocks, "/books/one.pdf", log, { readOutline: reader });

    expect(seen).toEqual(["/books/scan.pdf", "/books/one.pdf"]);
  });
});
