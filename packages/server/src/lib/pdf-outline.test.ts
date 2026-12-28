import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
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

// A five-page PDF, optionally with "Part One" over "Chapter 1" (page 2) and "Chapter 2" (page 4). The
// "dangling" mode adds a sixth page that "Gone" bookmarks and removes it again, so that bookmark points nowhere.
async function writePdf(mode: "outline" | "none" | "dangling"): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "pdf-outline-"));
  dirs.push(dir);
  const file = path.join(dir, "book.pdf");
  await execFileAsync(python, ["-c", `
import sys
from pypdf import PdfWriter
w = PdfWriter()
for _ in range(6 if sys.argv[2] == "dangling" else 5):
    w.add_blank_page(width=200, height=300)
if sys.argv[2] != "none":
    part = w.add_outline_item("Part One", 0)
    w.add_outline_item("Chapter 1", 1, parent=part)
    w.add_outline_item("Chapter 2", 3, parent=part)
if sys.argv[2] == "dangling":
    w.add_outline_item("Gone", 5)
    w.remove_page(5)
w.write(sys.argv[1])
`, file, mode]);
  return file;
}

// A stand-in for the Python binary: a shell script, so a test can make "the script" do one exact thing
async function fakePython(body: string): Promise<{ file: string; dir: string }> {
  const dir = await mkdtemp(path.join(tmpdir(), "pdf-outline-python-"));
  dirs.push(dir);
  const file = path.join(dir, "python");
  await writeFile(file, `#!/bin/sh\n${body}\n`);
  await chmod(file, 0o755);
  return { file, dir };
}

describe("makeOutlineReader", () => {
  it.skipIf(!existsSync(python))("reads a nested outline in document order, pages 1-based", async () => {
    expect(await makeOutlineReader()(await writePdf("outline"))).toEqual([
      { title: "Part One", page: 1, level: 1 },
      { title: "Chapter 1", page: 2, level: 2 },
      { title: "Chapter 2", page: 4, level: 2 },
    ]);
  });

  it.skipIf(!existsSync(python))("answers an empty list for a PDF without bookmarks", async () => {
    expect(await makeOutlineReader()(await writePdf("none"))).toEqual([]);
  });

  it.skipIf(!existsSync(python))("answers null for a bookmark whose destination cannot be resolved", async () => {
    expect(await makeOutlineReader()(await writePdf("dangling"))).toEqual([
      { title: "Part One", page: 1, level: 1 },
      { title: "Chapter 1", page: 2, level: 2 },
      { title: "Chapter 2", page: 4, level: 2 },
      { title: "Gone", page: null, level: 1 },
    ]);
  });

  it.skipIf(!existsSync(python))("rejects when the script fails, naming its exit code", async () => {
    await expect(makeOutlineReader()(path.join(tmpdir(), "no-such-book.pdf"))).rejects.toThrow(/pdf_outline\.py exited with code 1/);
  });

  it("rejects with ExtractAbortedError when already aborted, without running anything", async () => {
    const { file, dir } = await fakePython('touch "$(dirname "$0")/ran"; exit 0');
    const controller = new AbortController();
    controller.abort();
    await expect(makeOutlineReader({ python: file })("/never/read.pdf", controller.signal)).rejects.toBeInstanceOf(ExtractAbortedError);
    expect(existsSync(path.join(dir, "ran"))).toBe(false);
  });

  it("kills the script and rejects with ExtractAbortedError when aborted mid-run", async () => {
    const { file } = await fakePython("exec sleep 30");
    const controller = new AbortController();
    const started = Date.now();
    const pending = makeOutlineReader({ python: file })("/any/book.pdf", controller.signal);
    setTimeout(() => controller.abort(), 100);
    await expect(pending).rejects.toBeInstanceOf(ExtractAbortedError);
    // Only a kill answers this fast: without one the script runs its 30 seconds out
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("kills a script that has not finished in time, and names the signal", async () => {
    const { file } = await fakePython("exec sleep 30");
    const started = Date.now();
    await expect(makeOutlineReader({ python: file, timeout: 200 })("/any/book.pdf")).rejects.toThrow(/pdf_outline\.py was killed by SIGKILL/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("names the signal when the script was killed", async () => {
    const { file } = await fakePython("kill -TERM $$");
    await expect(makeOutlineReader({ python: file })("/any/book.pdf")).rejects.toThrow(/pdf_outline\.py was killed by SIGTERM/);
  });
});

describe("readPdfOutline", () => {
  it("logs one line and answers nothing when the reader fails", async () => {
    const logs: string[] = [];
    const entries = await readPdfOutline("/some/book.pdf", async (m) => { logs.push(m); }, undefined, async () => {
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
    expect(await readPdfOutline("/some/book.pdf", async (m) => { logs.push(m); }, undefined, async () => entries)).toEqual(entries);
    expect(logs).toEqual([]);
  });

  it("still answers nothing when the log line itself fails", async () => {
    const entries = await readPdfOutline("/some/book.pdf", async () => { throw new Error("log is down"); }, undefined, async () => {
      throw new Error("no pypdf");
    });
    expect(entries).toEqual([]);
  });

  it("treats a failure that lands on an abort as the abort", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(readPdfOutline("/some/book.pdf", async () => {}, controller.signal, async () => {
      throw new Error("spawn ENOENT");
    })).rejects.toBeInstanceOf(ExtractAbortedError);
  });
});

describe("scripts/pdf_outline.py", () => {
  it.skipIf(!existsSync(python))("drops a bookmark whose title cannot be read and leaves its children at their own depth", async () => {
    const { stdout } = await execFileAsync(python, ["-c", `
import json
import sys
sys.path.insert(0, sys.argv[1])
from pdf_outline import walk

class Unreadable:
    @property
    def title(self):
        raise RuntimeError("unreadable title")

class Item:
    def __init__(self, title):
        self.title = title

class Reader:
    def get_destination_page_number(self, item):
        return 0

out = []
walk([Unreadable(), [Item("Chapter 1")], Item("After")], 1, out, Reader())
print(json.dumps(out))
`, path.resolve(import.meta.dirname, "../../../../scripts")]);
    expect(JSON.parse(stdout)).toEqual([
      { title: "Chapter 1", page: 1, level: 2 },
      { title: "After", page: 1, level: 1 },
    ]);
  });

  // The built PDF above never makes pypdf raise, so this pins the guard itself: one bookmark that
  // points nowhere must come back with no page, and must not end the read. A page before the first is no
  // page either: made 1-based it would read 0, and no block is on page 0.
  it.skipIf(!existsSync(python))("answers null for a bookmark whose destination raises or lies before page 1, and reads on", async () => {
    const { stdout } = await execFileAsync(python, ["-c", `
import json
import sys
sys.path.insert(0, sys.argv[1])
from pdf_outline import walk

class Item:
    def __init__(self, title):
        self.title = title

class Reader:
    def get_destination_page_number(self, item):
        if item.title == "Gone":
            raise ValueError("no destination")
        if item.title == "Off":
            return -1
        return 2

out = []
walk([Item("Gone"), Item("Off"), Item("After")], 1, out, Reader())
print(json.dumps(out))
`, path.resolve(import.meta.dirname, "../../../../scripts")]);
    expect(JSON.parse(stdout)).toEqual([
      { title: "Gone", page: null, level: 1 },
      { title: "Off", page: null, level: 1 },
      { title: "After", page: 3, level: 1 },
    ]);
  });
});
