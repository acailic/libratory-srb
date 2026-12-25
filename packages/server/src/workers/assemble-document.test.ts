import { beforeEach, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { getDb, resetDb } from "../../test/setup.ts";
import { books, chapters, chapterVariants, documents } from "../schema.ts";
import { eq } from "drizzle-orm";
import { writeSyncMap } from "../lib/sync-map.ts";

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

// The text EPUB is rendered by the Vivliostyle CLI, which needs a browser. A minimal valid EPUB in
// its place is all the worker's next step needs: what it attaches to that file is what is asked.
// Like every case here, this needs the test database; building and reading the file needs `zip`
// and `unzip`.
vi.mock("../lib/vivliostyle.ts", () => ({
  buildDocument: vi.fn(async () => {}),
  buildChapterEpub: vi.fn(async (
    workspaceDir: string,
    book: { title: string; language: string; documents: { filename: string; html: string }[] },
    outputPath: string,
  ) => {
    const [{ execFile }, { promisify }, { mkdir, writeFile }, path] = await Promise.all([
      import("node:child_process"), import("node:util"), import("node:fs/promises"), import("node:path"),
    ]);
    const run = promisify(execFile);
    await mkdir(path.join(workspaceDir, "OEBPS"), { recursive: true });
    await mkdir(path.join(workspaceDir, "META-INF"), { recursive: true });
    await writeFile(path.join(workspaceDir, "mimetype"), "application/epub+zip", "utf-8");
    await writeFile(path.join(workspaceDir, "META-INF/container.xml"),
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
      + '<rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', "utf-8");
    await writeFile(path.join(workspaceDir, "OEBPS/package.opf"),
      '<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">'
      + '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:test</dc:identifier>'
      + `<dc:title>${book.title}</dc:title><dc:language>${book.language}</dc:language></metadata>`
      + `<manifest><item id="c1" href="${book.documents[0]?.filename ?? "c1.xhtml"}" media-type="application/xhtml+xml"/></manifest>`
      + '<spine><itemref idref="c1"/></spine></package>', "utf-8");
    for (const doc of book.documents) await writeFile(path.join(workspaceDir, doc.filename), doc.html, "utf-8");
    await run("zip", ["-q", "-X", "-0", outputPath, "mimetype"], { cwd: workspaceDir });
    await run("zip", ["-q", "-X", "-r", outputPath, "META-INF", "OEBPS", ...book.documents.map((doc) => doc.filename)], { cwd: workspaceDir });
  }),
}));

import { assembleDocument } from "./assemble-document.ts";

const execFileAsync = promisify(execFile);

const SERBIAN_CYRILLIC = "Ово је довољно дугачак српски одломак написан ћирилицом, са још неколико речи да препознавање има довољно текста.";

async function zipEntry(epubPath: string, entry: string): Promise<string> {
  const { stdout } = await execFileAsync("unzip", ["-p", epubPath, entry]);
  return stdout;
}

describe("assembleDocument language tags", () => {
  let dataDir: string;

  beforeEach(async () => {
    await resetDb(getDb());
    dataDir = await mkdtemp(path.join(tmpdir(), "assemble-document-"));
    mockEnv.DATA_DIR = dataDir;
  });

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

  // A synced EPUB carries the same tag twice: the EPUB package's language and the reader layer's
  // book language beside it. Both come from one resolution in the worker.
  async function exportedTags(bookId: string) {
    const db = getDb();
    const [row] = await db.select().from(documents).where(eq(documents.bookId, bookId));
    if (!row) throw new Error("no document was exported");
    const opf = await zipEntry(row.outputPath, "OEBPS/package.opf");
    const language = opf.match(/<dc:language>([^<]+)<\/dc:language>/)?.[1];
    const layer = JSON.parse(await zipEntry(row.outputPath, "OEBPS/p2af/book.json"));
    return { language, layerLanguage: layer?.book?.language as string | undefined };
  }

  it("gives a book with no language the language its Cyrillic text reads as, in both places", async () => {
    const db = getDb();
    const bookId = crypto.randomUUID();
    await db.insert(books).values({ id: bookId, title: "Без имена" });
    await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);

    await assembleDocument({ bookId, format: "epub-sync" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);

  it("gives a rewrite lane the book's language in both places, never und", async () => {
    const db = getDb();
    const bookId = crypto.randomUUID();
    await db.insert(books).values({ id: bookId, title: "Knjiga", language: "sr" });
    const chapterId = await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);
    const audioPath = path.join(dataDir, "eli5-ch000.m4a");
    await writeFile(audioPath, "fake-audio");
    await writeSyncMap(audioPath, { version: 1, totalMs: 3000, chunks: [{ text: SERBIAN_CYRILLIC, startMs: 0, endMs: 3000 }] });
    await db.insert(chapterVariants).values({
      chapterId, key: "eli5", kind: "transform", text: SERBIAN_CYRILLIC, status: "done",
      audioPath, audioStatus: "done", audioDurationMs: 3000,
    });

    await assembleDocument({ bookId, format: "epub-sync", language: "eli5" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);

  it("gives a text EPUB's reader layer the language its package was given", async () => {
    // The package said what the letters guessed; the layer beside it said "und", and a reader
    // importing the file gave the book that
    const db = getDb();
    const bookId = crypto.randomUUID();
    await db.insert(books).values({ id: bookId, title: "Без имена" });
    await insertNarratableChapter(bookId, 0, SERBIAN_CYRILLIC);

    await assembleDocument({ bookId, format: "epub" }, { addJob: (async () => {}) as never });

    const tags = await exportedTags(bookId);
    expect(tags.language).toBe("sr");
    expect(tags.layerLanguage).toBe("sr");
  }, 60_000);
});
