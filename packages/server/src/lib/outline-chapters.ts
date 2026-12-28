import type { FlatBlock } from "./marker.ts";
import type { OutlineEntry } from "./pdf-outline.ts";
import { CHAPTER_NUMBER_PATTERN, LABEL_MAX_WORDS } from "./chapter-rules.ts";
import { countWords } from "./pdf-raw-text.ts";
import { titleSimilarity } from "./toc-anchor.ts";

// A level of an outline is the chapter tier when its chapter entries are this long: a sub-head runs to
// a few hundred words, a chapter to thousands
const MIN_TIER_WORDS = 1500;
const MIN_TIER_ENTRIES = 3;
// …and between them cover this share of the book, so a level that exists under one chapter does not win
const MIN_TIER_COVERAGE = 0.5;
const MATCH_SIMILARITY = 0.5;
// A title of this many words is the heading only when the block holds every one of them
const SHORT_TITLE_WORDS = 3;
// What a book prints without a chapter in it, whatever its length: a cover, a copyright notice — and
// "Begin Reading" / "Start of content", which some makers put where the text starts
const NOT_A_CHAPTER = /^(?:copyright|all rights reserved|contents|table of contents|title page|half[- ]?title|(?:book )?cover|begin reading|start (?:reading|of content))\b/i;

export type OutlineDetection =
  | { ok: true; indices: number[]; titles: Map<number, string>; tier: number; used: number; total: number }
  | { ok: false; reason: string };

type Placed = {
  entry: OutlineEntry;
  start: number;
  numbered: boolean;
  // Whether rule 4 makes this entry a chapter of its level (a sub-head in a numbered level is not)
  chapterEntry: boolean;
  // The words before its first child, and the words up to where the entry ends (rule 5)
  lead: number;
  body: number;
  // One past the last entry inside this one: the index in `placed` of the next entry at its level or
  // shallower. Everything before that lies inside it, whatever its level. A bookmark without a page is in
  // no list at all, and its children lie inside the part they were made under.
  subtreeEnd: number;
  kept: boolean;
};

// The words of a title, one-letter ones included: titleSimilarity drops those, and "Chapter V" must not
// read as "Chapter". A leading number is not one of them ("1. Harvard School"): the heading may not print it.
function wordsOf(text: string): string[] {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
  const first = words[0];
  if (first && /^\p{N}+$/u.test(first) && words.length > 1) words.shift();
  return [...new Set(words)];
}

// "CHAPTER 18 KEEPING YOUR HEAD" is; "General Schwarzkopf's strategy" is not. Three letters is as short as
// the numbered words come ("DEO 1", "DIO 1"); a title with fewer says nothing about its case.
function isShout(text: string): boolean {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  if (letters.length < 3) return false;
  return letters.filter((c) => c === c.toUpperCase()).length / letters.length >= 0.9;
}

function wordsBetween(blocks: FlatBlock[], start: number, end: number): number {
  let words = 0;
  for (const block of blocks.slice(start, end)) if (block.included) words += countWords(block.text);
  return words;
}

// The heading is usually the first thing on its page, and often split across two blocks
// ("CHAPTER 1" / "GOOD STRATEGY IS UNEXPECTED"). A block is taken on its own first; a pair only when it
// explains more of the title than the next block would alone — otherwise "Dedication" followed by
// "Rebuttal, Munger on Buffett" would start Rebuttal at the word Dedication. Only blocks that count as
// text are candidates: a running head repeats a chapter's name on every page after it.
function place(blocks: FlatBlock[], entry: OutlineEntry): number {
  const page = entry.page ?? 1;
  const first = blocks.findIndex((b) => b.page >= page);
  if (first === -1) return blocks.length;
  const limit = blocks.findIndex((b, i) => i > first && b.page >= page + 2);
  const end = limit === -1 ? blocks.length : limit;
  const words = wordsOf(entry.title);
  const short = words.length <= SHORT_TITLE_WORDS;
  // How much of the title a text holds. titleSimilarity is the share of the title's words a block holds,
  // so "Chapter 2" against the heading "Chapter 1" is exactly one half — the threshold — and it drops
  // one-letter words, so "Chapter V" reads as "Chapter" and took "Chapter IV" for its heading. A short
  // title is all or nothing: every word of it, in a block that holds little more — a sentence with all
  // three words of a title in it is not the heading.
  const score = (text: string): number => {
    if (!short) return titleSimilarity(entry.title, text);
    const held = new Set(wordsOf(text));
    return words.every((w) => held.has(w)) && held.size <= SHORT_TITLE_WORDS * 2 + 3 ? 1 : 0;
  };
  const needed = short ? 1 : MATCH_SIMILARITY;
  for (let i = first; i < end; i++) {
    const block = blocks[i];
    if (!block || !block.included) continue;
    if (score(block.text) >= needed) return i;
    const next = blocks[i + 1];
    if (words.length < 2 || !next || next.page !== block.page) continue;
    const joined = score(`${block.text} ${next.text}`);
    if (joined >= needed && joined > score(next.text)) return i;
  }
  return first;
}

export function detectChaptersFromOutline(blocks: FlatBlock[], outline: OutlineEntry[]): OutlineDetection {
  // Rule 1. An entry without a page is no candidate; it still matters to its children, below
  const total = outline.filter((e) => e.page !== null).length;
  if (total < MIN_TIER_ENTRIES) return { ok: false, reason: `only ${total} bookmark(s) point at a page` };

  // Rule 2: place each entry, never before the one before it; rule 3 along the way. An entry's subtree
  // ends where the next entry of its level or shallower begins, with or without a page: a bookmark
  // without a page closes what lies open at its level and takes its children with it, so they belong to
  // the part they were made under and to no other.
  const placed: Placed[] = [];
  // The entries whose subtree is still open, the innermost last
  const open: { level: number; at: number }[] = [];
  const closeTo = (level: number, end: number): void => {
    for (let o = open.length - 1; o >= 0; o--) {
      const top = open[o];
      if (!top || top.level < level) return;
      const owner = placed[top.at];
      if (owner) owner.subtreeEnd = end;
      open.pop();
    }
  };
  for (const entry of outline) {
    closeTo(entry.level, placed.length);
    if (entry.page === null) continue;
    const at = place(blocks, entry);
    placed.push({
      entry,
      start: Math.max(at, placed.at(-1)?.start ?? 0),
      numbered: CHAPTER_NUMBER_PATTERN.test(entry.title.trim()),
      chapterEntry: true,
      lead: 0,
      body: 0,
      subtreeEnd: placed.length + 1,
      kept: false,
    });
    open.push({ level: entry.level, at: placed.length - 1 });
  }
  closeTo(-Infinity, placed.length);

  // Rule 4
  const levels = [...new Set(placed.map((p) => p.entry.level))].sort((a, b) => a - b);
  for (const level of levels) {
    const atLevel = placed.map((p, i) => ({ p, i })).filter(({ p }) => p.entry.level === level);
    const numbered = atLevel.filter(({ p }) => p.numbered);
    if (numbered.length < MIN_TIER_ENTRIES) continue;
    const first = numbered[0]?.i ?? 0;
    const last = numbered.at(-1)?.i ?? 0;
    const caps = numbered.every(({ p }) => isShout(p.entry.title));
    for (const { p, i } of atLevel) {
      p.chapterEntry = p.numbered || (caps ? isShout(p.entry.title) : i < first || i > last);
    }
  }

  // Rule 5. A shallower entry ends an entry only where it starts after it: one listed after a chapter
  // on the chapter's own block found no heading of its own there, and ends nothing — left to end it, the
  // chapter would hold no words and vanish
  const startOf = (j: number): number => placed[j]?.start ?? blocks.length;
  for (const [i, p] of placed.entries()) {
    p.lead = wordsBetween(blocks, p.start, i + 1 < placed.length ? startOf(i + 1) : blocks.length);
    const end = placed.findIndex(
      (q, j) =>
        j > i &&
        (q.entry.level < p.entry.level ? q.start > p.start : q.entry.level === p.entry.level && (!p.numbered || q.chapterEntry)),
    );
    p.body = wordsBetween(blocks, p.start, end === -1 ? blocks.length : startOf(end));
  }
  const bookWords = wordsBetween(blocks, startOf(0), blocks.length);

  // Rule 6
  const qualifies = (level: number): boolean => {
    const chapterEntries = placed.filter((p) => p.entry.level === level && p.chapterEntry);
    if (chapterEntries.length < MIN_TIER_ENTRIES) return false;
    const bodies = chapterEntries.map((p) => p.body).sort((a, b) => a - b);
    if ((bodies[Math.floor(bodies.length / 2)] ?? 0) < MIN_TIER_WORDS) return false;
    const covered = chapterEntries.filter((p) => p.body >= MIN_TIER_WORDS).reduce((sum, p) => sum + p.body, 0);
    return bookWords > 0 && covered / bookWords >= MIN_TIER_COVERAGE;
  };
  const tier = levels.reduce<number | undefined>((deepest, level) => (qualifies(level) ? level : deepest), undefined);
  if (tier === undefined) {
    return { ok: false, reason: `no outline level has ${MIN_TIER_ENTRIES} or more chapter entries with a median of ${MIN_TIER_WORDS}+ words covering half the book` };
  }

  // Rule 7. The entries above the tier are judged from the last one back, so each is judged with
  // everything inside it already decided
  const isChapterTitle = (p: Placed): boolean => !NOT_A_CHAPTER.test(p.entry.title.trim());
  for (const p of placed) p.kept = p.entry.level === tier && p.chapterEntry && p.body >= LABEL_MAX_WORDS && isChapterTitle(p);
  for (let i = placed.length - 1; i >= 0; i--) {
    const p = placed[i];
    if (!p || p.entry.level >= tier) continue;
    if (p.lead >= MIN_TIER_WORDS) p.kept = isChapterTitle(p);
    else if (!placed.some((q, j) => j > i && j < p.subtreeEnd && q.kept)) p.kept = p.body >= LABEL_MAX_WORDS && isChapterTitle(p);
  }

  // A label lends its block to the first chapter kept inside it. The labels are met walking back from
  // that chapter: an entry still open there is one of its labels, one already closed is stepped over, and
  // a kept entry ends the walk, because what lies behind it is that chapter's. A label that came to rest
  // on the block where the chapter before has its own heading lends nothing: the fold would move this
  // chapter onto that block, where one index carries one title. The reference is the heading and not the
  // block that chapter starts on, because a part's label lent to the first chapter of the part moves
  // that start back — and a label on the chapter's own heading would pass for a block of its own, taking
  // the chapter away. Nor does what is not a chapter by its name lend anything.
  let previousOwnStart = -1;
  for (const [k, p] of placed.entries()) {
    if (!p.kept) continue;
    const ownStart = p.start;
    let shallowest = p.entry.level;
    for (let a = k - 1; a >= 0; a--) {
      const above = placed[a];
      if (!above || above.kept) break;
      if (above.subtreeEnd > k) {
        shallowest = above.entry.level;
        if (!isChapterTitle(above)) continue;
        if (above.start <= previousOwnStart) break;
        p.start = Math.min(p.start, above.start);
      } else if (above.entry.level < shallowest) break;
    }
    previousOwnStart = ownStart;
  }

  // A kept entry is a chapter only while words of its own lie between it and the chapter after. A body
  // is counted to the next entry of a shallower level, which can lie past the next boundary: a label
  // closed off by a bookmark without a page, resting on a running head, measured the whole book and
  // would have been a chapter of nothing — one the slicer drops without a word.
  const keptInOrder = placed.filter((p) => p.kept);
  for (const [k, p] of keptInOrder.entries()) {
    // The chapter after is the next one on another block: one on the same block is not a boundary of its own
    const next = keptInOrder.find((q, j) => j > k && q.start > p.start);
    if (next && wordsBetween(blocks, p.start, next.start) === 0) p.kept = false;
  }

  // Rules 8 and 9. Two kept entries can rest on one block — a label that found no heading of its own,
  // beside a chapter's worth of words — and the first of them keeps the block and its title
  const indices: number[] = [];
  const titles = new Map<number, string>();
  for (const p of placed) {
    if (!p.kept) continue;
    if (indices.at(-1) === p.start) continue;
    indices.push(p.start);
    titles.set(p.start, p.entry.title.replace(/\s+/g, " ").trim());
  }
  // Two boundaries are the least a usable detection holds — the same floor the slicer enforces — counted
  // once the entries sharing a block are one. So `ok` never answers with fewer than two.
  if (indices.length < 2) return { ok: false, reason: `only ${indices.length} chapter(s) can come from the bookmarks at outline depth ${tier} and above` };
  return { ok: true, indices, titles, tier, used: indices.length, total };
}
