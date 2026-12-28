import { describe, expect, it } from "vitest";

import type { FlatBlock } from "./marker.ts";
import type { OutlineEntry } from "./pdf-outline.ts";
import { detectChaptersFromOutline, type OutlineDetection } from "./outline-chapters.ts";

type Detected = Extract<OutlineDetection, { ok: true }>;
// The cases below all describe a usable outline; an unusable one fails the test with its reason
function detected(result: OutlineDetection): Detected {
  if (!result.ok) throw new Error(`unusable: ${result.reason}`);
  return result;
}

// Blocks as Marker flattens them: a heading, or one text block of `words` words
function heading(text: string, page: number): FlatBlock {
  return { type: "SectionHeader", text, hierarchy: null, level: 1, page, included: true };
}
function text(page: number, words: number): FlatBlock {
  return { type: "Text", text: Array.from({ length: words }, () => "word").join(" "), hierarchy: null, page, included: true };
}
// What Marker types as page furniture: kept, with a position, and left out of the text
function furniture(type: string, text: string, page: number): FlatBlock {
  return { type, text, hierarchy: null, page, included: false };
}
// A text block with words of its own, for when the words matter and not only how many there are
function prose(text: string, page: number): FlatBlock {
  return { type: "Text", text, hierarchy: null, page, included: true };
}
function entry(title: string, page: number, level: number): OutlineEntry {
  return { title, page, level };
}
const titles = (result: Detected): string[] => result.indices.map((i) => result.titles.get(i) ?? "");

describe("detectChaptersFromOutline", () => {
  it("picks the chapters out of a level that mixes them with their sub-heads (Good Strategy)", () => {
    const blocks = [
      heading("INTRODUCTION OVERWHELMING OBSTACLES", 1),
      text(1, 2500),
      heading("PART I GOOD AND BAD STRATEGY", 10),
      heading("CHAPTER 1 GOOD STRATEGY IS UNEXPECTED", 10),
      heading("How Steve Jobs saved Apple", 10),
      text(10, 300),
      heading("General Schwarzkopf’s strategy in Desert Storm", 11),
      text(11, 2200),
      heading("CHAPTER 2 DISCOVERING POWER", 20),
      text(20, 2000),
      heading("NOTES", 30),
      text(30, 500),
      heading("CHAPTER 3 USING DYNAMICS", 40),
      text(40, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("INTRODUCTION OVERWHELMING OBSTACLES", 1, 1),
      entry("PART I GOOD AND BAD STRATEGY", 10, 1),
      entry("CHAPTER 1 GOOD STRATEGY IS UNEXPECTED", 10, 2),
      entry("How Steve Jobs saved Apple", 10, 2),
      entry("General Schwarzkopf’s strategy in Desert Storm", 11, 2),
      entry("CHAPTER 2 DISCOVERING POWER", 20, 2),
      entry("NOTES", 30, 2),
      entry("CHAPTER 3 USING DYNAMICS", 40, 2),
    ]));

    expect(result.tier).toBe(2);
    expect(titles(result)).toEqual([
      "INTRODUCTION OVERWHELMING OBSTACLES",
      "CHAPTER 1 GOOD STRATEGY IS UNEXPECTED", // "PART I" lends it its block, not its name
      "CHAPTER 2 DISCOVERING POWER",
      "NOTES", // in capitals like the chapters, so a section; the sentence-case sub-heads are not
      "CHAPTER 3 USING DYNAMICS",
    ]);
    expect(result.indices).toEqual([0, 2, 8, 10, 12]);
    expect([result.used, result.total]).toEqual([5, 8]);
  });

  it("keeps the sections under labels and the leaves beside them (Poor Charlie)", () => {
    const blocks = [
      heading("Dedication", 1),
      text(1, 60),
      heading("Rebuttal, Munger on Buffett", 1),
      text(1, 200),
      heading("Introduction by Peter D Kaufman", 2),
      text(2, 800),
      heading("Chapter 1", 3),
      heading("A Portrait of Charles T Munger", 3),
      text(3, 2000),
      heading("Chapter 2", 10),
      heading("The Munger Approach", 10),
      text(10, 2000),
      heading("Chapter 3", 20),
      heading("Mungerisms", 20),
      text(20, 2000),
      heading("Chapter 4 : Eleven Talks", 30),
      heading("1. Harvard School Commencement Speech", 31),
      text(31, 1600),
      heading("Charlie Munger's Recommended Books", 40),
      text(40, 900),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Dedication", 1, 1),
      entry("Rebuttal, Munger on Buffett", 1, 1),
      entry("Introduction by Peter D Kaufman", 2, 1),
      entry("Chapter 1", 3, 1),
      entry("A Portrait of Charles T Munger", 3, 2),
      entry("Chapter 2", 10, 1),
      entry("The Munger Approach", 10, 2),
      entry("Chapter 3", 20, 1),
      entry("Mungerisms", 20, 2),
      entry("Chapter 4 : Eleven Talks", 30, 1),
      entry("1. Harvard School Commencement Speech", 31, 2),
      entry("Charlie Munger's Recommended Books", 40, 1),
    ]));

    expect(titles(result)).toEqual([
      "Rebuttal, Munger on Buffett",
      "Introduction by Peter D Kaufman",
      "A Portrait of Charles T Munger",
      "The Munger Approach",
      "Mungerisms",
      "1. Harvard School Commencement Speech",
      "Charlie Munger's Recommended Books",
    ]);
    // Rebuttal at its own heading on the dedication's page; the first talk at its label's block
    expect(result.indices.slice(0, 2)).toEqual([2, 4]);
    expect(result.indices.at(-2)).toBe(15);
    expect(result.used).toBe(7);
  });

  it("drops front-matter stubs and never makes Copyright or Contents a chapter (Hamming)", () => {
    const lecture = (k: number): string => `${k + 1} Lecture Number ${k + 1}`;
    const blocks = [
      heading("Book Cover", 1),
      heading("Half-Title", 2),
      text(2, 7),
      heading("Title", 3),
      text(3, 50),
      heading("Copyright", 4),
      text(4, 150),
      heading("Contents", 5),
      text(5, 140),
      heading("Preface", 7),
      text(7, 1000),
      ...Array.from({ length: 8 }, (_, k) => [heading(lecture(k), 10 + k * 5), text(10 + k * 5, 3000)]).flat(),
      heading("Index", 60),
      text(60, 600),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Book Cover", 1, 1),
      entry("Half-Title", 2, 1),
      entry("Title", 3, 1),
      entry("Copyright", 4, 1),
      entry("Contents", 5, 1),
      entry("Preface", 7, 1),
      ...Array.from({ length: 8 }, (_, k) => entry(lecture(k), 10 + k * 5, 1)),
      entry("Index", 60, 1),
    ]));

    expect(result.tier).toBe(1);
    expect(titles(result)).toEqual(["Preface", ...Array.from({ length: 8 }, (_, k) => lecture(k)), "Index"]);
  });

  it("does not let a heading's pair with the next one steal that next heading", () => {
    // A block pairs with the one after it. The dedication's last text block plus "Rebuttal, Munger on
    // Buffett" holds the whole of Rebuttal's title, and must not start that chapter one block early
    const blocks = [
      heading("Dedication", 1),
      text(1, 60),
      heading("Rebuttal, Munger on Buffett", 1),
      text(1, 2000),
      heading("Third", 9),
      text(9, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Dedication", 1, 1),
      entry("Rebuttal, Munger on Buffett", 1, 1),
      entry("Third", 9, 1),
    ]));

    expect(result.indices).toEqual([2, 4]);
    expect(result.titles.get(2)).toBe("Rebuttal, Munger on Buffett");
  });

  it("places a heading that is split across two blocks", () => {
    const blocks = [
      text(1, 900),
      heading("CHAPTER 1", 5),
      heading("GOOD STRATEGY IS UNEXPECTED", 5),
      text(5, 2000),
      heading("CHAPTER 2 DISCOVERING POWER", 10),
      text(10, 2000),
      heading("CHAPTER 3 BAD STRATEGY", 15),
      text(15, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("CHAPTER 1 GOOD STRATEGY IS UNEXPECTED", 5, 1),
      entry("CHAPTER 2 DISCOVERING POWER", 10, 1),
      entry("CHAPTER 3 BAD STRATEGY", 15, 1),
    ]));

    expect(result.indices).toEqual([1, 4, 6]); // the "CHAPTER 1" block, where the split heading starts
    expect(result.titles.get(1)).toBe("CHAPTER 1 GOOD STRATEGY IS UNEXPECTED");
  });

  it("falls back to the first block on the page when nothing resembles the title", () => {
    const blocks = [text(1, 2000), heading("Something else entirely", 3), text(3, 2000), text(9, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Chapter 1", 1, 1), entry("Chapter 2", 3, 1), entry("Chapter 3", 9, 1)]));

    expect(result.indices).toEqual([0, 1, 3]);
  });

  it("never places an entry before the one before it", () => {
    // The outline lists Beta before Alpha; the page prints Alpha first. Alpha then shares Beta's block
    // and Beta, with nothing of its own, is not a chapter
    const blocks = [heading("Alpha", 1), heading("Beta", 1), text(1, 2000), heading("Gamma", 9), text(9, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Beta", 1, 1), entry("Alpha", 1, 1), entry("Gamma", 9, 1)]));

    expect(result.indices).toEqual([1, 3]);
    expect(result.titles.get(1)).toBe("Alpha");
  });

  it("keeps a part that says a chapter's worth before its first chapter", () => {
    const blocks = [
      heading("PART ONE", 1),
      text(1, 1700),
      heading("Chapter 1", 5),
      text(5, 2000),
      heading("Chapter 2", 10),
      text(10, 2000),
      heading("Chapter 3", 15),
      text(15, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("PART ONE", 1, 1),
      entry("Chapter 1", 5, 2),
      entry("Chapter 2", 10, 2),
      entry("Chapter 3", 15, 2),
    ]));

    expect(titles(result)).toEqual(["PART ONE", "Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 2, 4, 6]);
  });

  it("does not let a deeper level that lives under one chapter win", () => {
    const blocks = [
      heading("A", 1),
      text(1, 500),
      heading("a1", 1),
      text(1, 2000),
      heading("a2", 3),
      text(3, 2000),
      heading("a3", 5),
      text(5, 2000),
      heading("B", 10),
      text(10, 4000),
      heading("C", 20),
      text(20, 4000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("A", 1, 1),
      entry("a1", 1, 2),
      entry("a2", 3, 2),
      entry("a3", 5, 2),
      entry("B", 10, 1),
      entry("C", 20, 1),
    ]));

    expect(result.tier).toBe(1);
    expect(titles(result)).toEqual(["A", "B", "C"]);
  });

  it("keeps chapters at their own depth under a part that points at no page", () => {
    // "Part 2" has no destination, so rule 1 drops it. Its chapters are still chapters: lifting them to
    // the parts' depth would make "Part 1" cover two chapters and leave the other two standing as parts
    const blocks = [
      heading("Part 1", 1),
      heading("Chapter 1", 1),
      text(1, 2000),
      heading("Chapter 2", 10),
      text(10, 2000),
      heading("Chapter 3", 20),
      text(20, 2000),
      heading("Chapter 4", 30),
      text(30, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part 1", 1, 1),
      entry("Chapter 1", 1, 2),
      entry("Chapter 2", 10, 2),
      { title: "Part 2", page: null, level: 1 },
      entry("Chapter 3", 20, 2),
      entry("Chapter 4", 30, 2),
    ]));

    expect(result.tier).toBe(2);
    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4"]);
    expect(result.indices).toEqual([0, 3, 5, 7]); // "Part 1" lends its block to Chapter 1 and to nothing else
    expect([result.used, result.total]).toEqual([4, 5]);
  });

  it("does not mistake another chapter's heading for a bare numbered bookmark", () => {
    // titleSimilarity is the share of the title's words a block holds, so "Chapter 2" against the heading
    // "Chapter 1" is exactly one half — the threshold. Both chapters open on the same page here.
    const blocks = [heading("Chapter 1", 10), text(10, 1500), heading("Chapter 2", 10), text(10, 1500), heading("Chapter 3", 20), text(20, 3000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Chapter 1", 10, 1), entry("Chapter 2", 10, 1), entry("Chapter 3", 20, 1)]));

    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 2, 4]);
  });

  it("keeps one roman numeral apart from another", () => {
    // titleSimilarity drops one-letter words, so "Chapter V" reads as "Chapter" to it and matched the
    // heading "Chapter IV". Both chapters open on the same page here.
    const blocks = [heading("Chapter IV", 10), text(10, 1500), heading("Chapter V", 10), text(10, 1500), heading("Chapter VI", 20), text(20, 3000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Chapter IV", 10, 1), entry("Chapter V", 10, 1), entry("Chapter VI", 20, 1)]));

    expect(titles(result)).toEqual(["Chapter IV", "Chapter V", "Chapter VI"]);
    expect(result.indices).toEqual([0, 2, 4]);
  });

  it("does not take a sentence for a short title", () => {
    // "Part I: Introduction" holds three words and two of titleSimilarity's tokens; a sentence with both
    // scored one half — the threshold — and started the chapter on the previous chapter's last paragraph
    const blocks = [
      heading("Front Matter", 1), text(1, 2000),
      prose("An introduction to this part of the book follows after a short pause.", 10), heading("Part I: Introduction", 10), text(10, 1940),
      heading("Chapter 2", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Front Matter", 1, 1), entry("Part I: Introduction", 10, 1), entry("Chapter 2", 20, 1)]));

    expect(titles(result)).toEqual(["Front Matter", "Part I: Introduction", "Chapter 2"]);
    expect(result.indices).toEqual([0, 3, 5]);
  });

  it("does not take a sentence for a one-word title either", () => {
    const blocks = [
      heading("One", 1), text(1, 2000),
      prose("What follows is an introduction of a different kind, written as a sentence and not as a heading.", 10), heading("Introduction", 10), text(10, 1900),
      heading("Three", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [entry("One", 1, 1), entry("Introduction", 10, 1), entry("Three", 20, 1)]));

    expect(result.indices).toEqual([0, 3, 5]);
  });

  it("does not take one word of a three-word title for the title", () => {
    // A block holding "part" alone scored one half against "Part I: Introduction" — two tokens to
    // titleSimilarity, one of them held
    const blocks = [
      heading("Front Matter", 1), text(1, 2000),
      prose("Part", 10), heading("Part I: Introduction", 10), text(10, 2000),
      heading("Chapter 2", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Front Matter", 1, 1), entry("Part I: Introduction", 10, 1), entry("Chapter 2", 20, 1)]));

    expect(result.indices).toEqual([0, 3, 5]);
  });

  it("places a heading split across two blocks under a short title", () => {
    const blocks = [
      heading("Front Matter", 1), text(1, 2000),
      heading("PART I", 10), heading("Introduction", 10), text(10, 2000),
      heading("Chapter 2", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Front Matter", 1, 1), entry("Part I: Introduction", 10, 1), entry("Chapter 2", 20, 1)]));

    expect(result.indices).toEqual([0, 2, 5]);
  });

  it("places a bare numbered bookmark on the page's first block, not on a running head", () => {
    // The chapter opens on "ONE"; the next page's running head repeats the chapter's name
    const blocks = [
      heading("ONE", 10), text(10, 2000),
      furniture("PageHeader", "Chapter 1 The Beginning", 11), text(11, 2000),
      heading("TWO", 20), text(20, 2000),
      heading("THREE", 30), text(30, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Chapter 1", 10, 1), entry("Chapter 2", 20, 1), entry("Chapter 3", 30, 1)]));

    expect(result.indices).toEqual([0, 4, 6]);
  });

  it("looks for the heading on the page after the bookmark's", () => {
    // The bookmark says page 10, where the previous chapter's last lines are; the heading is on 11
    const blocks = [heading("First", 1), text(1, 2000), text(10, 500), heading("Second", 11), text(11, 1500), heading("Third", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("First", 1, 1), entry("Second", 10, 1), entry("Third", 20, 1)]));

    expect(result.indices).toEqual([0, 3, 5]);
  });

  it("keeps the sub-heads out of a sentence-case level too", () => {
    const blocks = [
      heading("Chapter 1", 1), heading("How Steve Jobs saved Apple", 1), text(1, 300),
      heading("General Schwarzkopf’s strategy in Desert Storm", 2), text(2, 2200),
      heading("Chapter 2", 10), text(10, 2000),
      heading("Chapter 3", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Chapter 1", 1, 1), entry("How Steve Jobs saved Apple", 1, 1), entry("General Schwarzkopf’s strategy in Desert Storm", 2, 1),
      entry("Chapter 2", 10, 1), entry("Chapter 3", 20, 1),
    ]));

    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 5, 7]);
  });

  it("treats a level with fewer than three numbered entries as all chapters", () => {
    const blocks = [heading("Chapter 1", 1), text(1, 2000), heading("Interlude", 10), text(10, 2000), heading("Chapter 2", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Chapter 1", 1, 1), entry("Interlude", 10, 1), entry("Chapter 2", 20, 1)]));

    expect(titles(result)).toEqual(["Chapter 1", "Interlude", "Chapter 2"]);
    expect(result.indices).toEqual([0, 2, 4]);
  });

  it("ends an unnumbered section where the next entry of its level starts", () => {
    // NOTES is a section, in capitals like the chapters; the sentence-case sub-head after it is not,
    // and NOTES must not take its words and grow into a chapter
    const blocks = [
      heading("CHAPTER 1", 1), text(1, 2000),
      heading("NOTES", 10), text(10, 100),
      heading("General Schwarzkopf’s strategy in Desert Storm", 10), text(10, 1900),
      heading("CHAPTER 2", 20), text(20, 2000),
      heading("CHAPTER 3", 30), text(30, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("CHAPTER 1", 1, 1), entry("NOTES", 10, 1), entry("General Schwarzkopf’s strategy in Desert Storm", 10, 1),
      entry("CHAPTER 2", 20, 1), entry("CHAPTER 3", 30, 1),
    ]));

    expect(titles(result)).toEqual(["CHAPTER 1", "CHAPTER 2", "CHAPTER 3"]);
    expect(result.indices).toEqual([0, 6, 8]);
  });

  it("reads capitals in the shortest numbered word, so a caps level keeps its sections", () => {
    // "DEO 1" has three letters; a floor of four would never call this level a caps one
    const blocks = [heading("DEO 1", 1), text(1, 2000), heading("NAPOMENE", 10), text(10, 500), heading("DEO 2", 20), text(20, 2000), heading("DEO 3", 30), text(30, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("DEO 1", 1, 1), entry("NAPOMENE", 10, 1), entry("DEO 2", 20, 1), entry("DEO 3", 30, 1)]));

    expect(titles(result)).toEqual(["DEO 1", "NAPOMENE", "DEO 2", "DEO 3"]);
  });

  it("folds a label under a label into its first chapter (three levels)", () => {
    const blocks = [heading("Part I", 1), heading("Section A", 1), heading("Chapter 1", 1), text(1, 2000), heading("Chapter 2", 10), text(10, 2000), heading("Chapter 3", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part I", 1, 1), entry("Section A", 1, 2), entry("Chapter 1", 1, 3), entry("Chapter 2", 10, 3), entry("Chapter 3", 20, 3),
    ]));

    expect(result.tier).toBe(3);
    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 4, 6]); // both labels' blocks belong to Chapter 1
  });

  it("keeps a part whose chapters are all too short as one chapter", () => {
    // Part X's three chapters are 50 words each, under the label floor; its own 500 words make it a chapter
    const blocks = [
      heading("Part I", 1), heading("Chapter 1", 1), text(1, 2000), heading("Chapter 2", 10), text(10, 2000), heading("Chapter 3", 20), text(20, 2000),
      heading("Part X", 30), text(30, 500), heading("alpha", 30), text(30, 50), heading("beta", 31), text(31, 50), heading("gamma", 32), text(32, 50),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part I", 1, 1), entry("Chapter 1", 1, 2), entry("Chapter 2", 10, 2), entry("Chapter 3", 20, 2),
      entry("Part X", 30, 1), entry("alpha", 30, 2), entry("beta", 31, 2), entry("gamma", 32, 2),
    ]));

    expect(result.tier).toBe(2);
    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3", "Part X"]);
    expect(result.indices).toEqual([0, 3, 5, 7]); // Part X at its own heading
  });

  it("does not hang a dropped part's chapters on the part before it", () => {
    // "Part 2" points at no page, and still closes "Part 1": its chapters are not "Part 1"'s, so "Part 1" —
    // with an introduction of its own and nothing kept inside it — is a chapter that lends no block
    const blocks = [
      heading("Part 1", 1), text(1, 800),
      heading("Part 2", 6), heading("Chapter 3", 6), text(6, 3000),
      heading("Chapter 4", 16), text(16, 3000),
      heading("Chapter 5", 26), text(26, 3000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part 1", 1, 1), { title: "Part 2", page: null, level: 1 },
      entry("Chapter 3", 6, 2), entry("Chapter 4", 16, 2), entry("Chapter 5", 26, 2),
    ]));

    expect(titles(result)).toEqual(["Part 1", "Chapter 3", "Chapter 4", "Chapter 5"]);
    expect(result.indices).toEqual([0, 3, 5, 7]);
  });

  it("reads a label above a level that points at no page as the label it is", () => {
    // "Section A" has no page. Its chapters are still inside "Part I", which is a label and not a chapter
    // of two words; "Part I" is spoken at the start of Chapter 1, as labels are
    const blocks = [heading("Part I", 1), heading("Chapter 1", 1), text(1, 2000), heading("Chapter 2", 10), text(10, 2000), heading("Chapter 3", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part I", 1, 1), { title: "Section A", page: null, level: 2 },
      entry("Chapter 1", 1, 3), entry("Chapter 2", 10, 3), entry("Chapter 3", 20, 3),
    ]));

    expect(result.tier).toBe(3);
    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 3, 5]);
  });

  it("does not let a label that fell back onto an earlier chapter's block merge two chapters", () => {
    // "Part II" is bookmarked on the page where Chapter 3 opens, and its own heading is not there, so it
    // falls back to the page's first block — Chapter 3's. Chapter 4 keeps its own block.
    const blocks = [
      heading("Part I", 1), heading("Chapter 1", 1), text(1, 2000),
      heading("Chapter 2", 5), text(5, 2000),
      heading("Chapter 3", 10), text(10, 300),
      heading("Chapter 4", 11), text(11, 2000),
      heading("Chapter 5", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part I", 1, 1), entry("Chapter 1", 1, 2), entry("Chapter 2", 5, 2), entry("Chapter 3", 10, 2),
      entry("Part II", 10, 1), entry("Chapter 4", 11, 2), entry("Chapter 5", 20, 2),
    ]));

    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4", "Chapter 5"]);
    expect(result.indices).toEqual([0, 3, 5, 7, 9]);
  });

  it("lets what is not a chapter by its name lend no block, even above the chapters", () => {
    // A contents page bookmarked over the chapters: its block stays where it falls, and does not open
    // Chapter 1
    const blocks = [heading("Contents", 1), heading("Chapter 1", 1), text(1, 2000), heading("Chapter 2", 10), text(10, 2000), heading("Chapter 3", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Contents", 1, 1), entry("Chapter 1", 1, 2), entry("Chapter 2", 10, 2), entry("Chapter 3", 20, 2)]));

    expect(result.tier).toBe(2);
    expect(result.indices).toEqual([1, 3, 5]);
  });

  it("steps over a section too small to be a chapter on the way to its part", () => {
    // Part I holds a short leaf section, then Section B with the chapters in it. The first chapter starts
    // at Section B's block, and Part I's before it, stepping over the leaf
    const blocks = [
      heading("Part I", 1), heading("Section A", 1), text(1, 60),
      heading("Section B", 10), heading("Chapter 1", 10), text(10, 2000), heading("Chapter 2", 20), text(20, 2000), heading("Chapter 3", 30), text(30, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part I", 1, 1), entry("Section A", 1, 2), entry("Section B", 10, 2),
      entry("Chapter 1", 10, 3), entry("Chapter 2", 20, 3), entry("Chapter 3", 30, 3),
    ]));

    expect(result.tier).toBe(3);
    expect(result.indices).toEqual([0, 6, 8]);
  });

  it("does not lend a label that rests on the heading of a chapter lent its own part", () => {
    // Chapter 1 was lent PART I's block and starts there. "Part II" found no heading of its own and fell
    // back onto the page's first block, Chapter 1's own heading: judged against the lent start it passed
    // for a block of its own, and Chapter 2 was opened on Chapter 1's heading
    const blocks = [
      heading("PART I", 1), text(1, 100), heading("Chapter 1", 2), text(2, 500), heading("Chapter 2", 2), text(2, 2000), heading("Chapter 3", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("PART I", 1, 1), entry("Chapter 1", 2, 2), entry("Part II", 2, 1), entry("Chapter 2", 2, 2), entry("Chapter 3", 20, 2),
    ]));

    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 4, 6]);
  });

  it("does not let a label on a lent chapter's heading take the chapter away", () => {
    // As above, with the first chapter short enough that lending the label to the next one leaves it no
    // words: Chapter 1 would not be a chapter any more, and nothing would say so
    const blocks = [
      furniture("PageHeader", "PART ONE", 1), heading("Chapter 1", 1), text(1, 500), heading("Chapter 2", 1), text(1, 2000), heading("Chapter 3", 20), text(20, 2000),
    ];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("PART ONE", 1, 1), entry("Chapter 1", 1, 2), entry("Part II", 1, 1), entry("Chapter 2", 1, 2), entry("Chapter 3", 20, 2),
    ]));

    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3"]);
    expect(result.indices).toEqual([0, 3, 5]);
  });

  it("keeps the chapter, and not the part that rests on its block", () => {
    // "Part II" is bookmarked on the page where Chapter 3 opens and its heading is not there, and Chapter 4
    // comes a page later: the words between are Chapter 3's, and do not make "Part II" a chapter with a
    // chapter's worth of its own. One block carries one title.
    const blocks = [heading("Chapter 1", 1), text(1, 2000), heading("Chapter 2", 5), text(5, 2000), heading("Chapter 3", 10), text(10, 2000), heading("Chapter 4", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Chapter 1", 1, 2), entry("Chapter 2", 5, 2), entry("Chapter 3", 10, 2), entry("Part II", 10, 1), entry("Chapter 4", 20, 2),
    ]));

    expect(titles(result)).toEqual(["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4"]);
    expect(result.indices).toEqual([0, 2, 4, 6]);
    expect([result.used, result.tier]).toEqual([4, 2]);
  });

  it("keeps no chapter that holds no words before the next boundary", () => {
    // "Part One" falls back onto a running head, the only block on its page, and nothing inside it can be
    // kept. Counted to the end of the book its body is 6,000 words — all of them the chapters' after it
    const blocks = [furniture("PageHeader", "Notes", 1), text(2, 2000), text(3, 2000), text(4, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [
      entry("Part One", 1, 1), { title: "Part Two", page: null, level: 1 }, entry("Alpha", 2, 2), entry("Beta", 3, 2), entry("Gamma", 4, 2),
    ]));

    expect(titles(result)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(result.indices).toEqual([1, 2, 3]);
  });

  it("answers unusable, not one chapter, when all it can keep rests on one block", () => {
    // Every entry falls back onto a page's first block, so the part listed after the introduction rests
    // on the introduction's block; nothing else inside it can be kept
    const blocks = [text(1, 2000), text(2, 2000)];
    const result = detectChaptersFromOutline(blocks, [
      entry("Introduction", 1, 3), entry("Part I", 1, 1), entry("Section B", 2, 3), entry("Contents", 1, 3),
    ]);

    expect(result).toEqual({ ok: false, reason: "only 1 chapter(s) can come from the bookmarks at outline depth 3 and above" });
  });

  it("collapses the whitespace of a bookmark title", () => {
    const blocks = [heading("Chapter 1 One", 1), text(1, 2000), heading("Chapter 2 Two", 10), text(10, 2000), heading("Chapter 3 Three", 20), text(20, 2000)];
    const result = detected(detectChaptersFromOutline(blocks, [entry("Chapter  1\n\tOne", 1, 1), entry("Chapter 2 Two", 10, 1), entry("Chapter 3 Three", 20, 1)]));

    expect(result.indices).toEqual([0, 2, 4]);
    expect(result.titles.get(0)).toBe("Chapter 1 One");
  });

  it("never makes what a book prints without a chapter in it a chapter, whatever its name", () => {
    const names = ["Cover", "Book Cover", "Half-Title", "Title Page", "Table of Contents", "All rights reserved", "Begin Reading", "Start Reading", "Start of content"];
    const blocks = names.flatMap((name, k) => [heading(name, 1 + k * 5), text(1 + k * 5, 2000)]);
    const last = 1 + names.length * 5;
    blocks.push(heading("Chapter 1", last), text(last, 2000));

    expect(detectChaptersFromOutline(blocks, [...names.map((name, k) => entry(name, 1 + k * 5, 1)), entry("Chapter 1", last, 1)])).toEqual({
      ok: false,
      reason: "only 1 chapter(s) can come from the bookmarks at outline depth 1 and above",
    });
  });

  it("says why an outline cannot be used", () => {
    expect(detectChaptersFromOutline([text(1, 2000)], [entry("One", 1, 1), { title: "Two", page: null, level: 1 }])).toEqual({
      ok: false,
      reason: "only 1 bookmark(s) point at a page",
    });
    expect(detectChaptersFromOutline([text(1, 2000)], [entry("One", 1, 1), entry("Two", 5, 1), { title: "Three", page: null, level: 1 }])).toEqual({
      ok: false,
      reason: "only 2 bookmark(s) point at a page",
    });

    const noLevel = {
      ok: false,
      reason: "no outline level has 3 or more chapter entries with a median of 1500+ words covering half the book",
    };
    const short = [heading("A", 1), text(1, 300), heading("B", 2), text(2, 300), heading("C", 3), text(3, 300), heading("D", 4), text(4, 300)];
    expect(detectChaptersFromOutline(short, [entry("A", 1, 1), entry("B", 2, 1), entry("C", 3, 1), entry("D", 4, 1)])).toEqual(noLevel);
    // Two long entries and three short ones: the median is the third of five, and it is short
    const lopsided = [heading("A", 1), text(1, 2000), heading("B", 10), text(10, 2000), heading("C", 20), text(20, 100), heading("D", 30), text(30, 100), heading("E", 40), text(40, 100)];
    expect(detectChaptersFromOutline(lopsided, [entry("A", 1, 1), entry("B", 10, 1), entry("C", 20, 1), entry("D", 30, 1), entry("E", 40, 1)])).toEqual(noLevel);
    // A level with only two chapter entries, however long, is not a tier
    const two = [heading("Front", 1), text(1, 2000), heading("Sub", 10), text(10, 2000), heading("Back", 20), text(20, 2000)];
    expect(detectChaptersFromOutline(two, [entry("Front", 1, 1), entry("Sub", 10, 2), entry("Back", 20, 1)])).toEqual(noLevel);

    // Long enough, but two of the three name what a book prints without a chapter in it
    const printed = [heading("Copyright", 1), text(1, 2000), heading("Contents", 5), text(5, 2000), heading("Chapter 1", 10), text(10, 2000)];
    expect(detectChaptersFromOutline(printed, [entry("Copyright", 1, 1), entry("Contents", 5, 1), entry("Chapter 1", 10, 1)])).toEqual({
      ok: false,
      reason: "only 1 chapter(s) can come from the bookmarks at outline depth 1 and above",
    });
  });
});
