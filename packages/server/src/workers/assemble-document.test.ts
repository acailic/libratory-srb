import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { getDb, resetDb } from "../../test/setup.ts";
import { books, chapters, chapterVariants, documents } from "../schema.ts";
import { eq } from "drizzle-orm";
import { writeSyncMap } from "../lib/sync-map.ts";
import { bookOutputDir, bookTmpDir } from "../lib/paths.ts";

const { mockEnv } = vi.hoisted(() => ({
  mockEnv: { DATA_DIR: "/nonexistent" },
}));

vi.mock("../env.ts", () => ({ env: mockEnv }));

vi.mock("../lib/log.ts", () => ({
  appendLog: vi.fn(async () => {}),
}));

vi.mock("../db.ts", async () => {
  const { getDb } = await import("../../test/setup.ts");
  return { get db() { return getDb(); } };
});

// The text EPUB is rendered by the Vivliostyle CLI, which needs a browser. A minimal, well-formed
// EPUB stands in for its build (test/minimal-epub.ts): what the worker attaches to that file is
// what is asked. Like every case here, this needs the test database; building and reading the file
// needs `zip` and `unzip`.
vi.mock("../lib/vivliostyle.ts", async () => {
  const { writeMinimalEpub } = await import("../../test/minimal-epub.ts");
  return {
    buildDocument: vi.fn(async () => {}),
    buildChapterEpub: writeMinimalEpub,
  };
});

import { assembleDocument } from "./assemble-document.ts";

const execFileAsync = promisify(execFile);

const SERBIAN_CYRILLIC = "Ово је довољно дугачак српски одломак написан ћирилицом, са још неколико речи да препознавање има довољно текста.";
// Long enough for the letters to say "en", so an answer of "sr" can have come from nowhere else
const ENGLISH = "It was a bright cold day in April, and the clocks were striking thirteen.";

async function zipEntry(epubPath: string, entry: string): Promise<string> {
  const { stdout } = await execFileAsync("unzip", ["-p", epubPath, entry]);
  return stdout;
}

describe("assembleDocument language tags", () => {
  let dataDir: string;
  // `lib/paths.ts` reads DATA_DIR once, when it is loaded — before this file's mock of env.ts
  // exists, since the schema loads it — so an export lands under the checkout's data/ however env
  // is stubbed. Each case removes what it had written there.
  const exportedBooks: string[] = [];

  beforeEach(async () => {
    await resetDb(getDb());
    dataDir = await mkdtemp(path.join(tmpdir(), "assemble-document-"));
    mockEnv.DATA_DIR = dataDir;
  });

  afterEach(async () => {
    for (const bookId of exportedBooks.splice(0)) {
      await rm(bookOutputDir(bookId), { recursive: true, force: true });
      await rm(bookTmpDir(bookId), { recursive: true, force: true });
    }
    await rm(dataDir, { recursive: true, force: true });
  });

  async function newBook(values: { title: string; language?: string }) {
    const bookId = crypto.randomUUID();
    await getDb().insert(books).values({ id: bookId, ...values });
    exportedBooks.push(bookId);
    return bookId;
  }

  async function insertNarratableChapter(bookId: string, index: number, text: string) {
    const db = getDb();
    const audioPath = path.join(dataDir, `ch${String(index).padStart(3, "0")}.m4a`);
    await writeFile(audioPath, "fake-audio");
    await writeSyncMap(audioPath, { version: 1, totalMs: 3000, chunks: [{ text, startMs: 0, endMs: 3000 }] });
    const id = crypto.randomUUID();
    await db.insert(chapters).values({
      id, bookId, index, title: `Chapter ${index + 1}`, rawText: text, status: "done",
      audioPath, durationMs: 3000,
    });
    return id;
  }

  async function insertNarratedLane(chapterId: string, text: string) {
    const db = getDb();
    const audioPath = path.join(dataDir, "eli5-ch000.m4a");
    await writeFile(audioPath, "fake-audio");
    await writeSyncMap(audioPath, { version: 1, totalMs: 3000, chunks: [{ text, startMs: 0, endMs: 3000 }] });
    await db.insert(chapterVariants).values({
      chapterId, key: "eli5", kind: "transform", text, status: "done",
      audioPath, audioStatus: "done", audioDurationMs: 3000,
    });
  }

  async function exportedFile(bookId: string) {
    const [row] = await getDb().select().from(documents).where(eq(documents.bookId, bookId));
    if (!row) throw new Error("no document was exported");
    return row.outputPath;
  }

  // A synced EPUB carries the same tag twice: the EPUB package's language and the reader layer's
  // book language beside it. Both come from one resolution in the worker.
  async function exportedTags(bookId: string) {
    const epub = await exportedFile(bookId);
    const opf = await zipEntry(epub, "OEBPS/package.opf");
    const language = opf.match(/<dc:language>([^<]+)<\/dc:language>/)?.[1];
    const layer = JSON.parse(await zipEntry(epub, "OEBPS/p2af/book.json"));
    return { language, layerLanguage: layer?.book?.language as string | undefined };
  }

  it("is exported through an EPUB a reader opens: the mimetype first and stored, every spine entry with its file in the package", async () => {
    // The stand-in for the Vivliostyle build is worth only what it shares with a real export, and
    // the cases below read the tags out of its files. Its first form listed one item for every
    // chapter and kept the chapters outside the package directory, where no reader looks.
    const bookId = await newBook({ title: "Без имена" });
    await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);
    await insertNarratableChapter(bookId, 1, `${SERBIAN_CYRILLIC} И још једна реченица.`);

    await assembleDocument({ bookId, format: "epub" }, { addJob: (async () => {}) as never });

    const epub = await exportedFile(bookId);
    const listing = (await execFileAsync("unzip", ["-Z1", epub])).stdout.split("\n").filter(Boolean);
    expect(listing[0]).toBe("mimetype");
    // `unzip -Zv` prints one block per entry; the mimetype's says how it was written. This
    // machine's says "none (stored)"; the pattern asks only for the word, so a build that says
    // just "stored" passes too
    const mimetype = (await execFileAsync("unzip", ["-Zv", epub])).stdout
      .split(/Central[- ]directory entry/)
      .find((block) => /^\s*mimetype\s*$/m.test(block));
    expect(mimetype).toMatch(/compression method:\s+(?:none \()?stored\b/);
    const opf = await zipEntry(epub, "OEBPS/package.opf");
    const hrefs = new Map([...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)].map((match) => [match[1], match[2]]));
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((match) => match[1]);
    expect(spine).toHaveLength(2);
    for (const idref of spine) {
      const href = hrefs.get(idref);
      expect(href, `spine entry ${idref} has an item`).toBeDefined();
      expect(listing, `spine entry ${idref} has its file`).toContain(`OEBPS/${href}`);
    }
    // The reader layer went beside the package, and the package lists it
    expect(listing).toContain("OEBPS/p2af/book.json");
    expect(opf).toContain('href="p2af/book.json"');
  }, 60_000);

  it("gives a book with no language the language its Cyrillic text reads as, in both places", async () => {
    const bookId = await newBook({ title: "Без имена" });
    await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);

    await assembleDocument({ bookId, format: "epub-sync" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);

  it("gives a rewrite lane the book's language in both places, never und", async () => {
    const bookId = await newBook({ title: "Knjiga", language: "sr" });
    const chapterId = await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);
    await insertNarratedLane(chapterId, SERBIAN_CYRILLIC);

    await assembleDocument({ bookId, format: "epub-sync", language: "eli5" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);

  it("gives a rewrite lane of a book with no language the language its own text reads as, in both places", async () => {
    // A rewrite is written in the book's language; with none set there was nothing to answer
    // from, and the builder was left to say "en" over Serbian. The original is English here, so
    // that answer could not have come from the book's own text
    const bookId = await newBook({ title: "Без имена" });
    const chapterId = await insertNarratableChapter(bookId, 0, ENGLISH);
    await insertNarratedLane(chapterId, SERBIAN_CYRILLIC);

    await assembleDocument({ bookId, format: "epub-sync", language: "eli5" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);

  it("gives a text EPUB's reader layer the language its package was given", async () => {
    // The package said what the letters guessed; the layer beside it said "und", and a reader
    // importing the file gave the book that
    const bookId = await newBook({ title: "Без имена" });
    await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);

    await assembleDocument({ bookId, format: "epub" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);
});
