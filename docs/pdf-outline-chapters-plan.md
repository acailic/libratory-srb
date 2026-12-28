# Chapters from the PDF outline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a PDF carries a bookmark outline, chapter detection splits the book by it — exact titles, exact pages, no model call — and falls back to today's detection when the outline is missing or unusable.

**Architecture:** A Python script reads the bookmarks with pypdf (already in the environment; the server has no PDF library). A small server module runs it and turns any failure into "no outline". A pure module turns entries plus Marker's flat block list into boundary block indices and titles, which the existing `sliceChaptersAtIndices` cuts. One branch in the one function both extraction and re-detection pass through.

**Tech Stack:** TypeScript (Node ESM, `.ts` imports), Python 3.12 with pypdf in the environment at `CONDA_ENV_PATH`, vitest, Drizzle (no migration).

**Spec:** `tasks/pdf-outline-chapters.md` — read it first; its Rules are numbered and this plan implements each.

## Global Constraints

- Work only in the worktree `/Users/aleksandarilic/Documents/github/acailic/libratory-srb-outline` (branch `feat/pdf-outline-chapters`). Never touch `/Users/aleksandarilic/Documents/github/acailic/libratory-srb`: another session holds it.
- **Do not commit.** The user commits on request. Leave every change uncommitted in the worktree.
- Statuses and kinds are unions, never `string`. Handle unions exhaustively (`default` assigns to `never`). `noUncheckedIndexedAccess` is on: `arr[0]` is `T | undefined` — guard, default or hoist; never `!`.
- `unknown` over `any`; narrow errors with `err instanceof Error`.
- Icons, buttons, colour tokens: untouched by this plan.
- Server tests, run from `packages/server` in the worktree, one vitest process at a time (check `pgrep -f vitest` is empty first):

  ```sh
  DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory \
  CONDA_ENV_PATH=/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.venv/bin \
  pnpm exec vitest run <files>
  ```

- Whole-tree checks from the worktree root: `pnpm typecheck` (expect exit 0), `pnpm lint` (expect `Found 69 warnings and 0 errors` — the warnings predate this work).
- Test style: vitest's `describe`/`it`/`expect`; Python-backed tests use `it.skipIf(!existsSync(python))` as `pdf-text-layer.test.ts` does.
- Do not run `docker compose`. Do not run two server vitest processes at once.

---

### Task 1: Read the bookmarks — the script and its runner

**Files:**
- Create: `scripts/pdf_outline.py`
- Create: `packages/server/src/lib/pdf-outline.ts`
- Modify: `packages/server/src/lib/marker.ts:372` (export the `LogFn` type)
- Test: `packages/server/src/lib/pdf-outline.test.ts`

**Interfaces:**
- Consumes: `env.CONDA_ENV_PATH`, `scriptPath(name)` from `lib/paths.ts`, `ExtractAbortedError` from `lib/marker.ts`, `describeError` from `lib/errors.ts`.
- Produces (Task 3 relies on these exact names):
  - `type OutlineEntry = { title: string; page: number | null; level: number }`
  - `type OutlineReader = (pdfPath: string, signal?: AbortSignal) => Promise<OutlineEntry[]>`
  - `makeOutlineReader({ python?, script? }): OutlineReader`
  - `readPdfOutline(pdfPath: string, log: LogFn, signal?: AbortSignal, reader?: OutlineReader): Promise<OutlineEntry[]>` — never throws except on abort.

- [ ] **Step 1: Write the failing test**

Create `packages/server/src/lib/pdf-outline.test.ts`:

```ts
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { ExtractAbortedError } from "./marker.ts";
import { makeOutlineReader, readPdfOutline, type OutlineEntry } from "./pdf-outline.ts";

const execFileAsync = promisify(execFile);
const python = path.join(env.CONDA_ENV_PATH, "python");
const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

// A five-page PDF, optionally with "Part One" over "Chapter 1" (page 2) and "Chapter 2" (page 4)
async function writePdf(outline: boolean): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "pdf-outline-"));
  dirs.push(dir);
  const file = path.join(dir, "book.pdf");
  await execFileAsync(python, ["-c", `
import sys
from pypdf import PdfWriter
w = PdfWriter()
for _ in range(5):
    w.add_blank_page(width=200, height=300)
if sys.argv[2] == "outline":
    part = w.add_outline_item("Part One", 0)
    w.add_outline_item("Chapter 1", 1, parent=part)
    w.add_outline_item("Chapter 2", 3, parent=part)
w.write(sys.argv[1])
`, file, outline ? "outline" : "none"]);
  return file;
}

describe("makeOutlineReader", () => {
  it.skipIf(!existsSync(python))("reads a nested outline in document order, pages 1-based", async () => {
    expect(await makeOutlineReader()(await writePdf(true))).toEqual([
      { title: "Part One", page: 1, level: 1 },
      { title: "Chapter 1", page: 2, level: 2 },
      { title: "Chapter 2", page: 4, level: 2 },
    ]);
  });

  it.skipIf(!existsSync(python))("answers an empty list for a PDF without bookmarks", async () => {
    expect(await makeOutlineReader()(await writePdf(false))).toEqual([]);
  });

  it.skipIf(!existsSync(python))("rejects when the script fails, naming its exit code", async () => {
    await expect(makeOutlineReader()(path.join(tmpdir(), "no-such-book.pdf"))).rejects.toThrow(/pdf_outline\.py exited with code 1/);
  });

  it("rejects with ExtractAbortedError when already aborted, without running anything", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(makeOutlineReader()("/never/read.pdf", controller.signal)).rejects.toBeInstanceOf(ExtractAbortedError);
  });
});

describe("readPdfOutline", () => {
  it("logs one line and answers nothing when the reader fails", async () => {
    const logs: string[] = [];
    const entries = await readPdfOutline("/some/book.pdf", async (m) => {
      logs.push(m);
    }, undefined, async () => {
      throw new Error("no pypdf");
    });
    expect(entries).toEqual([]);
    expect(logs).toEqual(["PDF outline could not be read: no pypdf — detecting chapters as usual"]);
  });

  it("lets an abort through", async () => {
    await expect(readPdfOutline("/some/book.pdf", async () => {}, undefined, async () => {
      throw new ExtractAbortedError();
    })).rejects.toBeInstanceOf(ExtractAbortedError);
  });

  it("passes the entries on and stays quiet", async () => {
    const logs: string[] = [];
    const entries: OutlineEntry[] = [{ title: "One", page: 3, level: 1 }];
    expect(await readPdfOutline("/some/book.pdf", async (m) => {
      logs.push(m);
    }, undefined, async () => entries)).toEqual(entries);
    expect(logs).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run (from `packages/server`, with the two env vars above): `pnpm exec vitest run src/lib/pdf-outline.test.ts`
Expected: FAIL — "Failed to resolve import "./pdf-outline.ts"".

- [ ] **Step 3: Write the script**

Create `scripts/pdf_outline.py`:

```python
"""Print a PDF's bookmark outline as JSON on stdout.

usage: pdf_outline.py --pdf <file>

One object per bookmark in document order: {"title": str, "page": int | null, "level": int}.
`page` is 1-based, null when the bookmark's destination cannot be resolved. `level` starts at 1
for a top-level bookmark and grows by one per nesting. Anything else goes to stderr, exit 1.
"""
import argparse
import json
import sys

from pypdf import PdfReader


def walk(items, level, out, reader):
    for item in items:
        if isinstance(item, list):  # the children of the entry before it
            walk(item, level + 1, out, reader)
            continue
        try:
            page = reader.get_destination_page_number(item)
        except Exception:  # a bookmark that points nowhere must not end the read
            page = None
        title = str(getattr(item, "title", "") or "").strip()
        if title:
            out.append({"title": title, "page": None if page is None else page + 1, "level": level})


def main():
    parser = argparse.ArgumentParser(description="Print a PDF's bookmark outline as JSON")
    parser.add_argument("--pdf", required=True)
    args = parser.parse_args()
    reader = PdfReader(args.pdf)
    out = []
    walk(reader.outline, 1, out, reader)
    json.dump(out, sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
```


- [ ] **Step 4: Write the runner**

In `packages/server/src/lib/marker.ts:372` export the log type: change `type LogFn = (message: string) => Promise<void>;` to `export type LogFn = (message: string) => Promise<void>;`.

Create `packages/server/src/lib/pdf-outline.ts`:

```ts
import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";

import { env } from "../env.ts";
import { describeError } from "./errors.ts";
import { ExtractAbortedError, type LogFn } from "./marker.ts";
import { scriptPath } from "./paths.ts";

/** One bookmark of a PDF's outline, in document order; `page` is 1-based, null when unresolved. */
export type OutlineEntry = { title: string; page: number | null; level: number };

export type OutlineReader = (pdfPath: string, signal?: AbortSignal) => Promise<OutlineEntry[]>;

function isOutlineEntry(value: unknown): value is OutlineEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.title === "string" && (entry.page === null || typeof entry.page === "number") && typeof entry.level === "number";
}

// Reads the bookmarks through scripts/pdf_outline.py in the Python environment. Nothing here decides
// whether an outline is usable: an unreadable one is no outline, and the caller detects as usual.
export function makeOutlineReader({ python, script }: { python?: string; script?: string } = {}): OutlineReader {
  return async (pdfPath, signal) => {
    if (signal?.aborted) throw new ExtractAbortedError();
    return new Promise<OutlineEntry[]>((resolve, reject) => {
      const proc = spawn(
        python ?? path.join(env.CONDA_ENV_PATH, "python"),
        [script ?? scriptPath("pdf_outline.py"), "--pdf", pdfPath],
        { env: { ...process.env, HF_HUB_OFFLINE: "1", PATH: `${env.CONDA_ENV_PATH}:${process.env.PATH}` }, stdio: ["ignore", "pipe", "pipe"] },
      );
      const handleAbort = () => proc.kill("SIGKILL");
      signal?.addEventListener("abort", handleAbort, { once: true });
      const tail: string[] = [];
      createInterface({ input: proc.stderr }).on("line", (line) => {
        if (!line.trim()) return;
        tail.push(line.trim());
        if (tail.length > 20) tail.shift();
      });
      let out = "";
      proc.stdout.setEncoding("utf-8");
      proc.stdout.on("data", (chunk: string) => {
        out += chunk;
      });
      let settled = false;
      const finish = (err: Error | null, entries: OutlineEntry[] = []) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", handleAbort);
        if (err) reject(err);
        else resolve(entries);
      };
      proc.on("error", (err) => finish(err));
      proc.on("close", (code) => {
        if (signal?.aborted) finish(new ExtractAbortedError());
        else if (code !== 0) finish(new Error(`pdf_outline.py exited with code ${code}${tail.length ? `: ${tail.at(-1)}` : ""}`));
        else {
          try {
            const parsed: unknown = JSON.parse(out);
            if (!Array.isArray(parsed)) throw new Error("the script did not print a list");
            finish(null, parsed.filter(isOutlineEntry));
          } catch (err) {
            finish(err instanceof Error ? err : new Error(String(err)));
          }
        }
      });
    });
  };
}

const readOutlineScript: OutlineReader = makeOutlineReader();

// The outline is a shortcut, never a requirement: a PDF whose bookmarks cannot be read is detected
// as usual, with one line in the book's log saying so. An abort is the one thing that passes through.
export async function readPdfOutline(
  pdfPath: string,
  log: LogFn,
  signal?: AbortSignal,
  reader: OutlineReader = readOutlineScript,
): Promise<OutlineEntry[]> {
  try {
    return await reader(pdfPath, signal);
  } catch (err) {
    if (err instanceof ExtractAbortedError) throw err;
    await log(`PDF outline could not be read: ${describeError(err)} — detecting chapters as usual`);
    return [];
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm exec vitest run src/lib/pdf-outline.test.ts`
Expected: PASS, 13 tests.

**Amendments after the Task 1 review (2026-12-25).** The reviewer approved the task and raised eight minor
points; the controller checked each against the installed pypdf (6.21.4) and applied seven. The code in the
worktree, not the listings above, is what stands:

- `pdf_outline.py`: the title read has its own guard, so one unreadable bookmark cannot end the read. A
  dropped entry leaves its children at their own depth — the reviewer's suggestion to lift them to the
  dropped entry's level was not taken: with a part that has no destination beside one that has, lifting
  would make chapters siblings of a part and merge two of them under it (Task 2 pins this).
- `pdf-outline.ts`: the `close` handler names the signal a child was killed by, instead of "exited with code
  null"; `readPdfOutline` treats any failure that lands on an aborted signal as the abort, and a rejecting
  `log` no longer escapes it.
- `pdf-outline.test.ts`: six tests added — a bookmark whose destination cannot be resolved (the spec's
  Testing section promised it and the plan had omitted it), an already-aborted read starting nothing
  (checked with a sentinel file; with the guard deleted the test fails), an abort during a run, a death by
  signal, a failing log line, a failure on an abort — and one testing `walk` directly.

- [ ] **Step 6: Check the file directly**

Run from the worktree root: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.venv/bin/python -I scripts/pdf_outline.py --pdf "/Users/aleksandarilic/Documents/github/acailic/libratory-srb/vers2/Hamming_1997_-_The_Art_of_Doing_Science_and_Engineering.pdf" | head -c 300`
Expected: JSON beginning `[{"title": "Book Cover", "page": 1, "level": 1}, {"title": "Half-Title", "page": 2, "level": 1}`.

---

### Task 2: The rules — from bookmarks and blocks to chapter boundaries

**Files:**
- Modify: `packages/server/src/lib/chapter-rules.ts` (export two constants; `CHAPTER_NUMBER_PATTERN` moves here)
- Modify: `packages/server/src/lib/marker.ts:207` (remove the local pattern, import it)
- Create: `packages/server/src/lib/outline-chapters.ts`
- Test: `packages/server/src/lib/outline-chapters.test.ts`

**Interfaces:**
- Consumes: `FlatBlock` (type), `OutlineEntry` (type), `titleSimilarity(entryTitle, headingText): number` from `toc-anchor.ts`, `countWords(text): number` from `pdf-raw-text.ts`, `LABEL_MAX_WORDS`, `CHAPTER_NUMBER_PATTERN`.
- Produces (Task 3 relies on these):
  - `const MIN_TIER_WORDS = 1500`
  - `type OutlineDetection = { indices: number[]; titles: Map<number, string>; tier: number; used: number; total: number } | { reason: string }`
  - `detectChaptersFromOutline(blocks: FlatBlock[], outline: OutlineEntry[]): OutlineDetection`

- [ ] **Step 1: Move the pattern and export the constants**

In `packages/server/src/lib/chapter-rules.ts` add after the imports (there are none) and before `PREFACE_MIN_WORDS`:

```ts
// "Chapter 3", "PART II", "Глава 5": the words every numbered-chapter tier is built on, shared by the
// heading heuristic (lib/marker.ts) and the PDF outline (lib/outline-chapters.ts)
export const CHAPTER_NUMBER_PATTERN = /^(chapter|part|глава|раздел|част|поглавље|glava|poglavlje|део|deo|dio)\s+(\d{1,3}|[IVXLCDM]{1,7})\b/i;
```

Change `const LABEL_MAX_WORDS = 120;` to `export const LABEL_MAX_WORDS = 120;`.

In `packages/server/src/lib/marker.ts` delete line 207 (`const CHAPTER_NUMBER_PATTERN = …`) and add `CHAPTER_NUMBER_PATTERN` to the existing import from `./chapter-rules.ts`: `import { CHAPTER_NUMBER_PATTERN, PREFACE_MIN_WORDS } from "./chapter-rules.ts";`.

- [ ] **Step 2: Write the failing tests**

Create `packages/server/src/lib/outline-chapters.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import type { FlatBlock } from "./marker.ts";
import type { OutlineEntry } from "./pdf-outline.ts";
import { detectChaptersFromOutline, type OutlineDetection } from "./outline-chapters.ts";

type Detected = Extract<OutlineDetection, { indices: number[] }>;
// The cases below all describe a usable outline; an unusable one fails the test with its reason
function detected(result: OutlineDetection): Detected {
  if (!("indices" in result)) throw new Error(`unusable: ${result.reason}`);
  return result;
}

// Blocks as Marker flattens them: a heading, or one text block of `words` words
function heading(text: string, page: number): FlatBlock {
  return { type: "SectionHeader", text, hierarchy: null, level: 1, page, included: true };
}
function text(page: number, words: number): FlatBlock {
  return { type: "Text", text: Array.from({ length: words }, () => "word").join(" "), hierarchy: null, page, included: true };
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
    // "Dedication Rebuttal, Munger on Buffett" resembles Rebuttal's title as much as its own block does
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

  it("says why an outline cannot be used", () => {
    expect(detectChaptersFromOutline([text(1, 2000)], [entry("One", 1, 1), { title: "Two", page: null, level: 1 }])).toEqual({
      reason: "only 1 bookmark(s) point at a page",
    });

    const short = [heading("A", 1), text(1, 300), heading("B", 2), text(2, 300), heading("C", 3), text(3, 300), heading("D", 4), text(4, 300)];
    expect(detectChaptersFromOutline(short, [entry("A", 1, 1), entry("B", 2, 1), entry("C", 3, 1), entry("D", 4, 1)])).toEqual({
      reason: "no outline level has 3 or more chapter entries of 1500+ words covering half the book",
    });

    // Long enough, but two of the three name what a book prints without a chapter in it
    const printed = [heading("Copyright", 1), text(1, 2000), heading("Contents", 5), text(5, 2000), heading("Chapter 1", 10), text(10, 2000)];
    expect(detectChaptersFromOutline(printed, [entry("Copyright", 1, 1), entry("Contents", 5, 1), entry("Chapter 1", 10, 1)])).toEqual({
      reason: "only 1 of the bookmarks at outline depth 1 can be a chapter",
    });
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/lib/outline-chapters.test.ts`
Expected: FAIL — "Failed to resolve import "./outline-chapters.ts"".

- [ ] **Step 4: Write the rules**

Create `packages/server/src/lib/outline-chapters.ts`:

```ts
import type { FlatBlock } from "./marker.ts";
import type { OutlineEntry } from "./pdf-outline.ts";
import { CHAPTER_NUMBER_PATTERN, LABEL_MAX_WORDS } from "./chapter-rules.ts";
import { countWords } from "./pdf-raw-text.ts";
import { titleSimilarity } from "./toc-anchor.ts";

// A level of an outline is the chapter tier when its chapter entries are this long: a sub-head runs to
// a few hundred words, a chapter to thousands
export const MIN_TIER_WORDS = 1500;
const MIN_TIER_ENTRIES = 3;
// …and between them cover this share of the book, so a level that exists under one chapter does not win
const MIN_TIER_COVERAGE = 0.5;
const MATCH_SIMILARITY = 0.5;
// A bookmark can name something a book prints that is not a chapter of it, whatever its length
const NOT_A_CHAPTER = /^(?:copyright|all rights reserved|contents|table of contents|title page|half[- ]?title|(?:book )?cover)\b/i;

export type OutlineDetection =
  | { indices: number[]; titles: Map<number, string>; tier: number; used: number; total: number }
  | { reason: string };

type Placed = {
  entry: OutlineEntry;
  start: number;
  numbered: boolean;
  // Whether rule 4 makes this entry a chapter of its level (a sub-head in a numbered level is not)
  chapterEntry: boolean;
  // The words before its first child, and the words of its whole subtree
  lead: number;
  body: number;
  parent: number;
  kept: boolean;
};

// "CHAPTER 18 KEEPING YOUR HEAD" is; "General Schwarzkopf's strategy" is not
function isShout(text: string): boolean {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  if (letters.length < 4) return false;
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
// "Rebuttal, Munger on Buffett" would start Rebuttal at the word Dedication.
function place(blocks: FlatBlock[], entry: OutlineEntry): number {
  const page = entry.page ?? 1;
  const first = blocks.findIndex((b) => b.page >= page);
  if (first === -1) return blocks.length;
  const limit = blocks.findIndex((b, i) => i > first && b.page >= page + 2);
  const end = limit === -1 ? blocks.length : limit;
  const pairsWorthTrying = entry.title.trim().split(/\s+/).length >= 2;
  for (let i = first; i < end; i++) {
    const block = blocks[i];
    if (!block) continue;
    if (titleSimilarity(entry.title, block.text) >= MATCH_SIMILARITY) return i;
    const next = blocks[i + 1];
    if (!pairsWorthTrying || !next || next.page !== block.page) continue;
    const joined = titleSimilarity(entry.title, `${block.text} ${next.text}`);
    if (joined >= MATCH_SIMILARITY && joined > titleSimilarity(entry.title, next.text)) return i;
  }
  return first;
}

export function detectChaptersFromOutline(blocks: FlatBlock[], outline: OutlineEntry[]): OutlineDetection {
  // Rule 1
  const entries = outline.filter((e) => e.page !== null);
  const total = entries.length;
  if (total < MIN_TIER_ENTRIES) return { reason: `only ${total} bookmark(s) point at a page` };

  // Rule 2: place each entry, never before the one before it. Rule 3 along the way.
  const placed: Placed[] = [];
  for (const entry of entries) {
    const at = place(blocks, entry);
    placed.push({
      entry,
      start: Math.max(at, placed.at(-1)?.start ?? 0),
      numbered: CHAPTER_NUMBER_PATTERN.test(entry.title.trim()),
      chapterEntry: true,
      lead: 0,
      body: 0,
      parent: -1,
      kept: false,
    });
  }
  // The nearest preceding entry one level up
  const lastAtLevel = new Map<number, number>();
  for (const [i, p] of placed.entries()) {
    p.parent = lastAtLevel.get(p.entry.level - 1) ?? -1;
    for (const level of [...lastAtLevel.keys()]) if (level >= p.entry.level) lastAtLevel.delete(level);
    lastAtLevel.set(p.entry.level, i);
  }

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

  // Rule 5
  const startOf = (j: number): number => placed[j]?.start ?? blocks.length;
  for (const [i, p] of placed.entries()) {
    p.lead = wordsBetween(blocks, p.start, i + 1 < placed.length ? startOf(i + 1) : blocks.length);
    const end = placed.findIndex(
      (q, j) => j > i && (q.entry.level < p.entry.level || (q.entry.level === p.entry.level && (!p.numbered || q.chapterEntry))),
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
  const tier = levels.filter(qualifies).at(-1);
  if (tier === undefined) {
    return { reason: `no outline level has ${MIN_TIER_ENTRIES} or more chapter entries of ${MIN_TIER_WORDS}+ words covering half the book` };
  }

  // Rule 7
  const isUnder = (j: number, i: number): boolean => {
    for (let a = placed[j]?.parent ?? -1; a !== -1; a = placed[a]?.parent ?? -1) if (a === i) return true;
    return false;
  };
  const isChapterTitle = (p: Placed): boolean => !NOT_A_CHAPTER.test(p.entry.title.trim());
  for (const p of placed) p.kept = p.entry.level === tier && p.chapterEntry && p.body >= LABEL_MAX_WORDS && isChapterTitle(p);
  for (const [i, p] of placed.entries()) {
    if (p.entry.level >= tier) continue;
    if (p.lead >= MIN_TIER_WORDS) p.kept = isChapterTitle(p);
    else if (!placed.some((q, j) => j > i && q.kept && isUnder(j, i))) p.kept = p.body >= LABEL_MAX_WORDS && isChapterTitle(p);
  }
  // A label lends its block to the first kept entry under it, and only to that one
  const claimed = new Set<number>();
  for (const p of placed) {
    if (!p.kept) continue;
    for (let a = p.parent; a !== -1 && placed[a] !== undefined && !placed[a]?.kept; a = placed[a]?.parent ?? -1) {
      if (claimed.has(a)) break;
      claimed.add(a);
      p.start = Math.min(p.start, placed[a]?.start ?? p.start);
    }
  }

  // Rules 8 and 9
  const kept = placed.filter((p) => p.kept);
  if (kept.length < MIN_TIER_ENTRIES) return { reason: `only ${kept.length} of the bookmarks at outline depth ${tier} can be a chapter` };
  const indices: number[] = [];
  const titles = new Map<number, string>();
  for (const p of kept) {
    if (indices.at(-1) === p.start) continue;
    indices.push(p.start);
    titles.set(p.start, p.entry.title.replace(/\s+/g, " ").trim());
  }
  return { indices, titles, tier, used: indices.length, total };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm exec vitest run src/lib/outline-chapters.test.ts src/lib/marker.test.ts`
Expected: PASS — 11 in outline-chapters.test.ts, and marker.test.ts as before the change (give the real counts in the report). If "never places an entry before the one before it" or another case disagrees, read the rule it tests in `tasks/pdf-outline-chapters.md`, fix the code (not the expectation), and note it in the report.

- [ ] **Step 6: Run the whole-tree checks**

Run from the worktree root: `pnpm typecheck` (exit 0) and `pnpm lint` (0 errors).

**Amendments after implementation (2026-12-25).** The code in the worktree differs from the listing above in three places, each recorded by the implementer and accepted by the controller:

- The final gate is `kept.length < 2`, not `< MIN_TIER_ENTRIES`. The listing contradicted two of this task's own tests (the pair-steal case and the never-before case: three bookmarks, one a short dedication, two chapters asserted as usable). Two is the slicer's floor; the spec's rule 9 was corrected to say so.
- `for (const level of lastAtLevel.keys())` deletes from the Map while iterating it, instead of iterating a spread copy: oxlint's `no-useless-spread` is an error here, and deleting the key being visited is defined by the language.
- The tier is found with a `reduce` that keeps the last qualifying level, instead of `levels.filter(qualifies).at(-1)`: `prefer-array-find` flagged the latter, and `findLast` is not available under the package's `lib: ES2022`.

**After the review of this task (2026-12-25).** The reviewer approved it and raised two Important and six Minor points; all were applied, and the listing above is now behind the code in four more places — `place()` considers only blocks that count as text and matches a title of two words in full (bare numbered bookmarks were landing on the chapter before); parents are found over the whole outline, so a bookmark without a page takes its children with it; `isShout`'s letter floor is three; `OutlineDetection` carries an explicit `ok`; "Begin Reading" is never a chapter. The test file has 23 tests. The ledger has the detail.

**After the review of the whole branch (2026-12-26).** The final review found one Important and six Minor points across the three tasks; all were applied, and the listing above is behind the code in these places:

- **A title of three words or fewer is found whole** — every word, in a block holding at most twice as many words plus three; a leading number is not counted. The two-word rule went through `titleSimilarity`, which drops one-letter words: "Chapter V" read as "Chapter" and matched the heading "Chapter IV", and "Part I: Introduction" (three words, two tokens) matched a block holding "part" alone. `wordsOf` in `outline-chapters.ts` keeps one-letter words.
- **A subtree is positional.** `Placed.parent` is gone; `Placed.subtreeEnd` is the index of the next entry at its level or shallower, and a bookmark without a page still closes the subtrees open at its level. The parent chain made a part above a level that points at no page a two-word chapter, and let a part with an introduction of its own merge two chapters.
- **The lending of a label's block walks back from the chapter** — an entry whose subtree reaches it, stepping over closed ones, stopping at a kept chapter — and stops before a label that rests on the block where the chapter before starts. A label that is not a chapter by its name lends nothing.
- **Rule 5:** a shallower entry ends an entry only where it starts after it. A label listed after a chapter and resting on its block left the chapter no words.
- **The reader kills the script after 60 seconds** (`spawn`'s `timeout`, `killSignal: "SIGKILL"`), since re-detection passes no abort signal. `pdf_outline.py` answers no page for a destination before page 1.
- `MIN_TIER_WORDS` is no longer exported; the comment on `body` says what it measures.
- **Rule 9 is a contract.** A randomized search over small outlines and block lists found outlines answering `ok` with a single boundary, and one with a boundary that started no chapter. The floor of two is now counted after the kept entries sharing a block are one, and a kept entry stays a chapter only while words of its own lie between it and the next boundary on another block. `marker.ts` no longer re-checks the slice.

The tests: `outline-chapters.test.ts` 23 → 37 (the last two after the second review), `pdf-outline.test.ts` 14 → 15, `outline-detection.test.ts` 4 → 5, `workers/extract.test.ts` 11 → 12 (the re-detection test gained an assertion). RED was seen on the previous rules for exactly the six tests that pin the rules (roman numerals, a sentence for a short title, one word of a three-word title, the label above a page-less level, the label on a chapter's block, the label that is not a chapter by its name), and again with one rule removed at a time — the fold guard, the floor after the dedupe, the equal-start skip — each time by the test that pins it. The three real books: 23 / 34 / 21, two boundaries moved, both read against the page; the spec's "Expected" has the detail. The review's findings and where each was closed are in `docs/review-2026-12-26-pdf-outline-chapters.md`; the review of this fix round is `docs/reviews/2026-12-26-pdf-outline-chapters-review.md`.

**After the second review (2026-12-26).** The reviewer of the whole branch — `docs/reviews/2026-12-26-pdf-outline-chapters-review.md`, saved as it came back — found no Critical, no Important and three Minor points, and confirmed by hand what the searches could not: the subtree bookkeeping on five shapes, the lending walk's step-over rule, the contract of rule 9, and the timeout beside the abort. All three fixed:

- **The lending guard's reference is the previous chapter's own heading, not the block it starts on.** A part's label is lent to the first chapter of the part, which moves that chapter's start back; a later label that had fallen back onto that chapter's own heading then passed for a block of its own, and the next chapter was opened on it — in one shape the lent chapter lost all its words and vanished. `previousStart` is `previousOwnStart`, taken before the walk. Two tests, the reviewer's two inputs.
- The spec's rule 2 said "at most twice as many words, plus three"; the code's cap is a fixed nine, and the three books were validated with it. The spec now says nine.
- This paragraph was behind. It is not now.

Two preferences from its answers were taken: `keptInOrder.find((q, j) => j > k && …)` in place of a slice per entry, and the log line reads "…bookmarks with a page are chapters", since `total` counts only those. One suggestion was not taken: a `SectionHeader` holding every word of a short title could be the heading however long, with the cap kept for `Text` blocks. No book of the three reaches the cap, the outcome when one does is a start one block early, and it would put a second axis under placement that nothing here can validate. The reviewer raised it as an observation, not a finding.

The rules file has 37 tests; the six touched files together 98. `outline-chapters.ts` is 243 lines.

---

### Task 3: Wire it in — the detection branch, the method, the badge, the docs

> **Amended 2026-12-25, before dispatch.** The steps below are the first version; the brief the implementer
> follows is `.superpowers/sdd/task-3-brief.md`, which differs in two ways that reading the code turned up:
>
> 1. **No runtime import cycle.** Step 3 as written makes `marker.ts` import `pdf-outline.ts`, which imports
>    `ExtractAbortedError` back from `marker.ts` — a value import both ways. `ExtractAbortedError` moves to
>    `lib/errors.ts` and `marker.ts` re-exports it, so its eight importers are unchanged.
> 2. **The outline is read from the original file.** Both callers hand detection `readablePdfPath(file)`, the
>    OCR'd searchable copy when there is one — and Tesseract, the default OCR engine, builds that copy as a
>    new PDF with no bookmarks. The feature would have found nothing on exactly the scanned books that need
>    it. `ExtractOptions.outlinePdfPath` carries the original, set by the per-file loops in
>    `workers/extract.ts` and `workers/redetect.ts`; `detectChaptersInBlocks` reads it and falls back to
>    `pdfPath`. Two worker tests pin it, and `outline-detection.test.ts` has a fourth test.
>
> Step 7's full server suite is run by the controller once, alone, after review — not by the implementer.

**Files:**
- Modify: `packages/server/src/lib/marker.ts` — `ChapterDetectionMethod` (line 64), `ExtractOptions` (lines 473–479), `detectChaptersFromMarkerJsonPath` (lines 554–581)
- Modify: `packages/server/src/schema.ts:186`
- Modify: `packages/web/src/pages/BookDetail.tsx:1238-1254`
- Modify: `AGENTS.md` (pipeline step 1, the "Chapter detection" sentence)
- Test: `packages/server/src/lib/outline-detection.test.ts`

**Interfaces:**
- Consumes: `readPdfOutline`, `OutlineReader` (Task 1); `detectChaptersFromOutline` (Task 2); `sliceChaptersAtIndices` (exists in `marker.ts`).
- Produces: `detectChaptersInBlocks(allBlocks: FlatBlock[], pdfPath: string, log: LogFn, options: ExtractOptions): Promise<DetectionResult>` (exported); `ChapterDetectionMethod` gains `"outline"`; `ExtractOptions` gains `readOutline?: OutlineReader`.

- [ ] **Step 1: Write the failing tests**

Create `packages/server/src/lib/outline-detection.test.ts`:

```ts
import { beforeEach, describe, expect, it } from "vitest";

import { detectChaptersInBlocks, type FlatBlock } from "./marker.ts";
import type { OutlineEntry, OutlineReader } from "./pdf-outline.ts";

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
});

describe("detectChaptersInBlocks", () => {
  it("splits by the PDF's own outline and keeps its titles", async () => {
    const blocks = [heading("First", 1), text(1, 2000), heading("Second", 10), text(10, 2000), heading("Third", 20), text(20, 2000)];
    const reader: OutlineReader = async () => entries;

    const result = await detectChaptersInBlocks(blocks, "/books/one.pdf", log, { readOutline: reader });

    expect(result.method).toBe("outline");
    expect(result.chapters.map((c) => c.title)).toEqual(["First", "Second", "Third"]);
    expect(logs).toEqual(["Using the PDF's own outline: 3 of 3 bookmarks are chapters (depth 1)"]);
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
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/lib/outline-detection.test.ts`
Expected: FAIL — `detectChaptersInBlocks` is not a function (or "does not provide an export named").

- [ ] **Step 3: Wire the branch**

In `packages/server/src/lib/marker.ts`:

1. Line 64: `export type ChapterDetectionMethod = "llm" | "numbered-headings" | "heading-levels" | "word-split" | "outline";`
2. Next to the import of `detectChaptersWithLlm` add: `import { readPdfOutline, type OutlineReader } from "./pdf-outline.ts";` and `import { detectChaptersFromOutline } from "./outline-chapters.ts";`
3. In `ExtractOptions` add: `readOutline?: OutlineReader;` with the comment `// Reads the PDF's bookmarks; the default runs scripts/pdf_outline.py, tests inject one`.
4. Replace `detectChaptersFromMarkerJsonPath` (lines 554–581) with:

```ts
// Where every chapter decision starts, for extraction and re-detection alike: the PDF's own bookmarks
// first, then the AI reading the printed table of contents, then the heading heuristics.
export async function detectChaptersInBlocks(allBlocks: FlatBlock[], pdfPath: string, log: LogFn, options: ExtractOptions): Promise<DetectionResult> {
  const outline = await readPdfOutline(pdfPath, log, options.signal, options.readOutline);
  if (outline.length > 0) {
    const detected = detectChaptersFromOutline(allBlocks, outline);
    if ("indices" in detected) {
      const chapters = sliceChaptersAtIndices(allBlocks, detected.indices, detected.titles);
      if (chapters.length >= 2) {
        await log(`Using the PDF's own outline: ${detected.used} of ${detected.total} bookmarks are chapters (depth ${detected.tier})`);
        return { chapters, method: "outline" };
      }
      await log("PDF outline gave fewer than two chapters — detecting chapters as usual");
    } else {
      await log(`PDF outline not used (${detected.reason}) — detecting chapters as usual`);
    }
  }

  if (options.llmChapterDetection) {
    try {
      const detection = await detectChaptersWithLlm([{ fileIndex: null, blocks: allBlocks, pdfPath }], log, { model: options.chapterModel });
      const selections = detection?.selected.get(null) ?? [];
      if (selections.length >= 2) {
        const titles = new Map(selections.filter((s) => s.title).map((s) => [s.blockIndex, s.title!]));
        const chapters = sliceChaptersAtIndices(allBlocks, selections.map((s) => s.blockIndex), titles);
        if (chapters.length >= 2) return { chapters, method: "llm" };
      }
      await log("AI chapter detection returned no usable chapters, falling back to heuristic");
    } catch (err) {
      await log(`AI chapter detection failed: ${describeError(err)} — falling back to heuristic`);
    }
  }

  return detectChaptersFromBlocks(allBlocks);
}

async function detectChaptersFromMarkerJsonPath(markerJsonPath: string, pdfPath: string, log: LogFn, options: ExtractOptions): Promise<DetectionResult> {
  const allBlocks = await collectBlocksFromMarkerJson(markerJsonPath);

  // Blank blocks are dropped when the JSON is read, so "no blocks" is the only shape emptiness
  // takes here. Two AI calls and a heuristic pass over it still answer nothing, and the run ends on
  // a chapter of zero words that reads as a bug in detection rather than a page with no text on it.
  // Stated as a fact with the remedy conditional, because unreadable marker output lands here too.
  if (allBlocks.length === 0) {
    throw new Error(`Marker returned no text for "${path.basename(pdfPath)}". If the pages are images, ${NEEDS_OCR}`);
  }

  return detectChaptersInBlocks(allBlocks, pdfPath, log, options);
}
```

The `s.title!` in the AI branch is the existing line, moved, not new; leave it as it is. Everything above `detectChaptersFromMarkerJsonPath` and below it is untouched.

- [ ] **Step 4: Add the method to the schema and the badge**

In `packages/server/src/schema.ts:186` add `"outline"` to the union:

```ts
  chapterDetection: text("chapter_detection").$type<"llm" | "numbered-headings" | "heading-levels" | "word-split" | "outline" | "manual">(),
```

In `packages/web/src/pages/BookDetail.tsx` add one line to each of the two maps (lines 1238–1245 and 1247–1255), after the `llm` entries:

```tsx
                        outline: "Chapters follow the PDF's own bookmarks",
```

```tsx
                        outline: "PDF outline",
```

- [ ] **Step 5: Document it**

In `AGENTS.md`, pipeline step 1, replace the text `**Chapter detection**: if enabled, first attempts` with:

```markdown
**Chapter detection**: a PDF that carries a bookmark outline is split by it first — `lib/outline-chapters.ts` places each bookmark on its page and picks the chapter tier, with no model call (`method: "outline"`; an outline with no chapter-sized level is skipped, and the log says why). Otherwise, if enabled, first attempts
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm exec vitest run src/lib/outline-detection.test.ts src/lib/outline-chapters.test.ts src/lib/pdf-outline.test.ts src/lib/marker.test.ts src/lib/toc-detect.test.ts src/workers/extract.test.ts src/workers/redetect.test.ts src/workers/propose.test.ts`
Expected: PASS in every file (the new file: 3 tests).

- [ ] **Step 7: Run the whole-tree checks**

Run from the worktree root: `pnpm lint` (0 errors, 69 warnings), `pnpm typecheck` (exit 0). Then the web tests for the badge's file: `pnpm --dir packages/web exec vitest run src/pages` (all pass). Then, with no other vitest running, the full server suite once:

```sh
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory CONDA_ENV_PATH=/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.venv/bin pnpm exec vitest run
```

Expected: every file passed; the count is the baseline's plus 20 new tests (7 + 10 + 3).

- [ ] **Step 8: Report**

Report: the three test counts, the lint and typecheck results verbatim, and `git -C /Users/aleksandarilic/Documents/github/acailic/libratory-srb-outline status --short`. Nothing is committed.

---

## The rules as built

What the code does, in the words of the spec, so that it stays when `tasks/pdf-outline-chapters.md` is deleted as the project's rule for finished tasks asks. The code is the truth where the two differ: `packages/server/src/lib/outline-chapters.ts`, `lib/pdf-outline.ts`, `scripts/pdf_outline.py`, `detectChaptersInBlocks` in `lib/marker.ts`.

## Behaviour

When a PDF file carries a bookmark outline, chapter detection uses it first: it picks the outline's
chapter tier, places each entry on its heading and slices Marker's block list there. No model call.
The bookmarks are read from the file as uploaded, even when Marker read a searchable copy of it: a copy
written by OCR may carry no bookmarks (Tesseract, the default engine, builds a new PDF) and has the same
pages, so the original's page numbers are the copy's.
If the outline is unusable, detection continues exactly as today (AI, numbered headings, heading levels,
word split) and the log says why it was not used. A file with no bookmarks is detected as today and
nothing is logged: there is no outline to explain. The book page's badge reads "PDF outline" the way it
reads "Chapter numbering" today.

This runs inside `detectChaptersFromMarkerJsonPath`, which extraction and re-detection both pass through,
per source file.

## Rules

`detectChaptersFromOutline(blocks, outline)` is pure and answers either
`{ ok: true, indices, titles, tier, used, total }` or `{ ok: false, reason }` — `ok` is explicit, so
nothing has to infer success from a field's presence. They were modelled at page granularity
against the three books' real outlines before being written here; each rule below says what it fixed.

1. **Entries.** An entry is `{ title, page, level }` in document order, `page` 1-based or null, `level`
   starting at 1. Entries without a page are dropped as candidates. Fewer than three remain: unusable.
2. **Placement.** An entry starts at the first block on its page that is its heading — among the blocks
   that count as text, so a running head is no candidate. A title of three words or fewer must be found
   whole: every word of it, in a block that holds little else (at most nine distinct words, for any
   short title). A leading number is not one of its words ("1. Harvard School" is two). `titleSimilarity` from
   `toc-anchor.ts` is the share of the title's words a block holds, and it drops one-letter words, which
   is why it is not enough here: "Chapter 2" against the heading "Chapter 1" is exactly one half — the
   threshold — so a bare numbered bookmark ("Chapter 2", "Part II", "Глава 5") landed on the chapter
   before; "Chapter V" read as "Chapter" and took "Chapter IV" for its heading; a sentence holding "part"
   alone scored one half against "Part I: Introduction". A longer title is found at `titleSimilarity`
   0.5. A heading split across two blocks ("CHAPTER 1" / "GOOD STRATEGY IS UNEXPECTED", "PART I" /
   "Introduction") is matched as the pair — but only when the pair explains more of the title than the
   next block does alone, or "Dedication" followed by "Rebuttal, Munger on Buffett" would start Rebuttal
   at the word Dedication. Pages `page` to `page + 1` are searched. Nothing is its heading: the first
   block on or after its page. In *Hamming* the heading of "6 Artificial Intelligence—I" is missing
   from Marker's output, and the page's first paragraph is the chapter's first. A start never precedes
   the previous entry's.

   An entry's **subtree** is a matter of position, not of a parent pointer: it holds every entry after
   it up to the next one at its level or shallower. A bookmark without a page takes no place in the
   list, and still closes the subtrees open at its level, so its children lie inside the part they were
   made under and in no other. Looked up as a chain of parents instead, a part above a level that points
   at no page became a two-word chapter of its own.
3. **Numbered entries.** One whose title begins with a chapter or part number (`CHAPTER_NUMBER_PATTERN`,
   moved to `chapter-rules.ts` so both detectors share it): "CHAPTER 3 BAD STRATEGY", "PART II", "Глава 5".
4. **A level's chapter entries.** A level with fewer than three numbered entries: all of its entries.
   A level with three or more: the numbered ones, plus an unnumbered one only when it is a section
   rather than a sub-head. In *Good Strategy/Bad Strategy* the calibre outline makes the sub-heads
   siblings of the chapter headings — one level holds "CHAPTER 1 …", "How Steve Jobs saved Apple" and
   "NOTES" alike — so depth alone cannot split it, and the first model of these rules chose the Parts.
   - When every numbered title of the level is written in capitals, an unnumbered title is a section
     only if it is in capitals too ("NOTES", "INDEX"; not "General Schwarzkopf's strategy"). Capitals
     are judged on titles of three letters or more, because that is as short as the numbered words come
     ("DEO 1", "DIO 1").
   - Otherwise, only before the first or after the last numbered entry ("Dedication" before "Chapter 1").
5. **Two sizes.** An entry's *lead* is the words of included blocks before the next entry of any level —
   what it says before its first child. Its *body* is the words to the next entry at a shallower level,
   or at its own level when the entry is unnumbered or that next entry is a chapter entry; so a chapter
   heading keeps the text of the sub-heads inside it. A shallower entry ends an entry only where it
   starts after it: one listed after a chapter and resting on the chapter's own block found no heading of
   its own there, and ends nothing — allowed to end it, the chapter held no words and vanished.
6. **Tier.** The deepest level with at least three chapter entries whose median body is at least 1,500
   words (`MIN_TIER_WORDS`, the median taken as `sorted[Math.floor(n / 2)]` as `oversizedIndices` does)
   and whose chapter entries of that size cover at least half the words from the first entry to the end
   of the book. The coverage is what keeps a level that exists under one chapter from winning. No level
   qualifies: unusable.
7. **Which entries are chapters.** A chapter entry at the tier is a chapter when its body is at least
   `LABEL_MAX_WORDS` (120, `chapter-rules.ts`). An entry above the tier is one of three:
   - a label whose lead is at least `MIN_TIER_WORDS` (a part with an introduction of its own): a chapter;
   - any other entry with a kept entry inside its subtree: a label, not a chapter. Its block is lent to
     the first chapter kept inside it, so "PART I" and "Chapter 4: Eleven Talks" are spoken at the start
     of the chapter they label, and only that one;
   - everything else (a leaf, or an entry whose descendants are all too small): a chapter when its body
     is at least `LABEL_MAX_WORDS`.

   The entries above the tier are judged from the last one back, so each is judged with everything
   inside it already decided.

   The lending walks back from the chapter to its labels. An entry whose subtree still reaches the
   chapter is one of them; one already closed on the way is stepped over (a section too small to be a
   chapter, between the chapter and its part); a kept entry ends the walk, because the labels behind it
   are that chapter's. A label that came to rest on the block where the chapter before has its own
   heading lends nothing: the fold would move this chapter onto that block, where one index carries one
   title, and the chapter would vanish into the one before. The reference is the chapter's own heading,
   not the block it starts on — the first chapter of a part starts on the part's label, which was lent to
   it, and a label resting on that chapter's heading would otherwise pass for a block of its own.

   Whatever its size or its place, an entry whose title says it is not a chapter never is one and lends
   nothing: Copyright, All rights reserved, Contents, Table of Contents, Title Page, Half-Title, Cover,
   Book Cover — and "Begin Reading", "Start Reading", "Start of content", which some makers put where
   the text starts; left in, they and an excerpt would pass for a two-chapter book. A dropped leaf leaves
   its blocks where they fall: before the first boundary they become the implicit "Preface" that
   `sliceChaptersAtIndices` makes.
8. **Titles** are the bookmark titles as written, whitespace collapsed. A folded label lends its block,
   not its name.
9. **Usable** means at least two boundaries — the least the slicer will cut, and the shape of an outline
   that is a short dedication plus two chapters, where the dedication becomes the implicit preface. It was
   first written as three, which sent such an outline back to the heuristics for losing one small label.
   Three things decide how many boundaries the kept entries make:
   - a kept entry is a chapter only while words of its own lie between it and the chapter after. A body is
     counted to the next entry of a shallower level, which can lie past the next boundary — a label closed
     off by a bookmark without a page, resting on a running head, measured the whole book — and such a
     chapter would be one of nothing, which the slicer drops without a word;
   - two kept entries can rest on one block: the first keeps it and its title, the other is not a chapter;
   - the floor of two is counted after both, so `ok` is never answered with fewer than two boundaries, each
     in front of words of its own. The slicer then returns at least two chapters, and nothing checks it
     again.

   A randomized run over small outlines and block lists found the need for the first and the third: of
   300,000, six answered `ok` with a single boundary; of 1,000,000, one answered `ok` with a boundary that
   started no chapter. The script is `/tmp/libratory-vers2-tools/fuzz_outline.mts`, outside the
   repository; the two cases it found are tests.

Expected on the three books, from the page-level model: Good Strategy 22 chapters plus a Preface
(introduction, 18 chapters, notes, acknowledgments, index); Hamming 33 (preface, introduction, 30
chapters, index) plus a Preface of front matter; Poor Charlie 20 (rebuttal, introduction, the six
sections, eleven talks, recommended books) plus a Preface of the dedication. Confirmed on 2026-12-25 by
running the built detection on the three books' real Marker output and bookmarks: 23 / 34 / 21 chapters,
the same list before and after the placement rule was tightened for bare numbered bookmarks. Confirmed
again on 2026-12-26 after titles of three words or fewer came to be found whole: 23 / 34 / 21, with two
boundaries moved and 76 as they were. *Hamming*'s chapter 6 now starts at the first paragraph of its page
(4,252 words; it had started a page late, on a paragraph that mentioned artificial intelligence, and
held 3,581). The seventh talk of *Poor Charlie* now starts at its heading like the other ten (3,808
words; it alone had started at the editorial introduction above it, 3,955).

## Failure handling

- The script fails, or the environment has no pypdf: one log line, no outline, detection as before. A
  script that has not finished after 60 seconds is killed (`SIGKILL`) and logged the same way.
- A file with no bookmarks: no outline, nothing logged, detection as before.
- An outline with junk (a cover bookmark, per-page bookmarks of a scan, nothing but "Cover" and "Begin
  Reading"): no level qualifies, or fewer than two chapters can come from it, and the log names the
  reason before the usual detection runs.
- A file Marker read through a searchable copy: the bookmarks are read from the original instead, because
  the copy may carry none; a file that was never copied changes nothing.
- Cancelling: the script is killed through the same `signal` as the text-layer writer.

## Open decisions

- **Tier rule.** The deepest chapter-sized level covering half the book (built). It was first written as
  the *shallowest* level whose entries own 2,000+ words before their first child, which fails on *Good
  Strategy/Bad Strategy*: a chapter with sub-heads owns a few hundred words, so no level qualified; and
  a part of three chapters owns as much as a long chapter, so "shallowest" can pick parts. The cost of
  the rule built: a book whose sub-heads each run to 1,500+ words (a textbook) gets the sub-heads as
  chapters. Not met in the three books.
- **Automatic or opt-in.** Automatic (built). The alternative: a switch in the Extract dialog, off by
  default.
- Front and back matter that an outline names as leaves of 120+ words (notes, acknowledgments, an index)
  becomes a chapter, to be left out of the assembly by hand, as today. A contents page, a copyright
  notice or a title page never does, whatever its length (rule 7).
- **Editorial introductions above a heading.** Each of the eleven talks in *Poor Charlie* opens with an
  introduction of 50–170 words that the page prints above the talk's heading, and the bookmark points at
  that page; in five of the eleven the introduction begins on the page before. A chapter starts at its
  heading, so each introduction is spoken at the end of the chapter before. No rule over Marker's blocks
  tells an introduction from the previous chapter's last paragraph — 17 of the book's 21 chapters have
  text above their heading on their first page, and for the nine that are not talks that text is the
  previous chapter's end. Moving the eleven starts is left to the crafting view.
