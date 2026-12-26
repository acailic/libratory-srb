import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

// The machine running the suite may have downloaded more packs; the missing-pack case must not
// start passing or failing on what is in its tessdata directory. The list is mutable so the
// unknown-script branches can name packs this machine does not have.
const { mockInstalled } = vi.hoisted(() => ({ mockInstalled: { packs: ["eng", "osd"] } }));
vi.mock("./tessdata.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./tessdata.ts")>()),
  installedPacks: vi.fn(async () => mockInstalled.packs),
}));
// …and a case that named packs puts them back when it ends
afterEach(() => {
  mockInstalled.packs = ["eng", "osd"];
});

import { ExtractAbortedError } from "./marker.ts";
import { chooseScriptPack, parseTsv, pdfPageSizes, runTesseractOcr, sampleBookScript, samplePageScript, scriptSamplePages } from "./ocr-tesseract.ts";
import { packName, readsScript } from "./tesseract-languages.ts";
import { extractPdfRawText, pdfHasTextLayer } from "./pdf-raw-text.ts";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/scanned-page.pdf");
const execFileAsync = promisify(execFile);

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

async function scratch(): Promise<{ outPdfPath: string; workDir: string }> {
  const dir = await mkdtemp(path.join(tmpdir(), "ocr-tesseract-"));
  dirs.push(dir);
  return { outPdfPath: path.join(dir, "page.ocr.pdf"), workDir: path.join(dir, "work") };
}

const exists = (p: string) => stat(p).then(() => true, () => false);

describe("scriptSamplePages", () => {
  it("asks the page the engine always sampled, one past the front matter and the middle, once each and inside the file", () => {
    expect(scriptSamplePages(1)).toEqual([1]);
    expect(scriptSamplePages(2)).toEqual([2, 1]);
    expect(scriptSamplePages(5)).toEqual([5, 3]);
    expect(scriptSamplePages(20)).toEqual([5, 20, 10]);
    expect(scriptSamplePages(34)).toEqual([5, 20, 17]);
    expect(scriptSamplePages(40)).toEqual([5, 20]);
  });
});

// The sampler's search, answered from a table in place of OSD: what each candidate page reads
describe("the script sampler", () => {
  async function workDir(): Promise<string> {
    const dir = await mkdtemp(path.join(tmpdir(), "script-sample-"));
    dirs.push(dir);
    return dir;
  }
  function readersFrom(said: Record<number, string | null>) {
    return {
      // pdftoppm's own naming: the prefix it is given, the page number, ".png"
      render: async (_command: string, args: string[], _signal: AbortSignal | undefined) => {
        const page = args[args.indexOf("-f") + 1];
        const prefix = args.at(-1);
        if (!page || !prefix) throw new Error("no page or prefix in the render call");
        await writeFile(`${prefix}-${page}.png`, "png");
      },
      detect: async (png: string) => said[Number(path.basename(png).match(/pg-(\d+)\.png/)?.[1])] ?? null,
    };
  }

  describe("samplePageScript", () => {
    it("stops at the first page OSD answers when every script will do", async () => {
      const asked: string[] = [];
      const readers = readersFrom({ 5: "Han", 20: "Cyrillic" });
      const sampled = await samplePageScript("book.pdf", 34, await workDir(), undefined, undefined, {
        ...readers,
        render: async (command: string, args: string[], signal: AbortSignal | undefined) => {
          asked.push(args.join(" "));
          await readers.render(command, args, signal);
        },
      });
      expect(sampled).toEqual({ script: "Han", page: 5, pagesTried: [5, 20, 17] });
      expect(asked).toHaveLength(1);
    });

    it("asks the later pages too when an early page reads in a script the language does not", async () => {
      // Page 5 says Han — a page of Chinese, say — and page 20 Cyrillic; Serbian reads Cyrillic.
      // What every page answered travels with the answer, so an outvoted page can be named
      const sampled = await samplePageScript("book.pdf", 34, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Han", 20: "Cyrillic" }));
      expect(sampled).toEqual({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17], reads: [{ script: "Han", page: 5 }, { script: "Cyrillic", page: 20 }] });
    });

    it("goes by the script most of the pages read, so one page in the language's other script does not decide", async () => {
      // A Cyrillic book with a Latin abstract on page 5: Latin is a script Serbian reads, so the
      // page is not passed over — it is outvoted, whichever way round the two scripts come
      const latinFirst = await samplePageScript("book.pdf", 34, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Latin", 20: "Cyrillic", 17: "Cyrillic" }));
      expect(latinFirst).toMatchObject({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17] });
      const cyrillicFirst = await samplePageScript("book.pdf", 34, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Cyrillic", 20: "Latin", 17: "Latin" }));
      expect(cyrillicFirst).toMatchObject({ script: "Latin", page: 20, pagesTried: [5, 20, 17] });
    });

    it("decides an even split for the later page, whichever script page 5 read", async () => {
      // Page 5 is the front-matter candidate, so where the pages that read disagree one against
      // one, the page past the front matter says what the book is
      const latinFront = await samplePageScript("book.pdf", 34, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Latin", 20: "Cyrillic" }));
      expect(latinFront).toMatchObject({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17] });
      const cyrillicFront = await samplePageScript("book.pdf", 34, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Cyrillic", 20: "Latin" }));
      expect(cyrillicFront).toMatchObject({ script: "Latin", page: 20, pagesTried: [5, 20, 17] });
    });

    it("decides a tie between the two later pages for the later one", async () => {
      // Above 40 pages the middle is its own candidate after page 20, so the later page is also
      // the one asked last — the first read the earlier rule would have taken is page 20's
      expect(scriptSamplePages(50)).toEqual([5, 20, 25]);
      const sampled = await samplePageScript("book.pdf", 50, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Han", 20: "Latin", 25: "Cyrillic" }));
      expect(sampled).toMatchObject({ script: "Cyrillic", page: 25, pagesTried: [5, 20, 25] });
    });

    it("reads the body of a two-candidate file whose front matter is in the other script", async () => {
      // A 39- or 40-page file gives two candidates, so two pages that disagree always split evenly
      expect(scriptSamplePages(39)).toEqual([5, 20]);
      const sampled = await samplePageScript("book.pdf", 39, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Latin", 20: "Cyrillic" }));
      expect(sampled).toMatchObject({ script: "Cyrillic", page: 20, pagesTried: [5, 20] });
    });

    it("answers the first page a script read even when a later page of that script decided", async () => {
      // Latin on 5 and in the middle, Cyrillic on 20: the middle page is the last asked, and the
      // page answered is still where the script was first read
      const sampled = await samplePageScript("book.pdf", 34, await workDir(), undefined, readsScript("sr"), readersFrom({ 5: "Latin", 20: "Cyrillic", 17: "Latin" }));
      expect(sampled).toMatchObject({ script: "Latin", page: 5 });
    });

    it("answers the first script any page read when none reads in one the language does", async () => {
      const dir = await workDir();
      const sampled = await samplePageScript("book.pdf", 34, dir, undefined, readsScript("sr"), readersFrom({ 5: "Han", 20: "Han" }));
      expect(sampled).toMatchObject({ script: "Han", page: 5, pagesTried: [5, 20, 17] });
      expect(await exists(path.join(dir, "osd"))).toBe(false);
    });

    it("says nothing, and names the one page it asked, when that page reads in no script at all", async () => {
      expect(await samplePageScript("book.pdf", 1, await workDir(), undefined, readsScript("sr"), readersFrom({}))).toEqual({ script: null, page: null, pagesTried: [1], reads: [] });
    });
  });

  describe("sampleBookScript", () => {
    it("lets the first page OSD answers decide for a language read with one pack, and for no language", async () => {
      // Bulgarian is read with one pack whatever the page says, and with no language any script will do
      const said = { 5: "Han", 20: "Cyrillic" };
      expect(await sampleBookScript("book.pdf", 34, await workDir(), undefined, "bg", readersFrom(said))).toEqual({ script: "Han", page: 5, pagesTried: [5, 20, 17] });
      expect(await sampleBookScript("book.pdf", 34, await workDir(), undefined, null, readersFrom(said))).toEqual({ script: "Han", page: 5, pagesTried: [5, 20, 17] });
    });

    it("asks every candidate for a language written in two scripts", async () => {
      const sampled = await sampleBookScript("book.pdf", 34, await workDir(), undefined, "sr", readersFrom({ 5: "Latin", 20: "Cyrillic", 17: "Cyrillic" }));
      expect(sampled).toMatchObject({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17] });
    });
  });

  describe("chooseScriptPack", () => {
    // The decision with nothing to run: the pack installed, no trial, the log kept
    async function decide(sampled: Parameters<typeof chooseScriptPack>[1], installed = ["srp", "srp_latn"]) {
      const logs: string[] = [];
      const chosen = await chooseScriptPack("sr", sampled, installed, {
        pdfPath: "book.pdf",
        workDir: await workDir(),
        trialShares: async () => { throw new Error("no trial expected"); },
        refuse: async () => { throw new Error("no refusal expected"); },
        missingOwnPack: async (entry) => ({ pack: entry.pack, name: entry.name }),
        log: async (message) => { logs.push(message); },
      });
      return { chosen, logs };
    }

    it("says how the pages split, naming the page that lost with its script", async () => {
      const cyrillic = await decide({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17], reads: [{ script: "Latin", page: 5 }, { script: "Cyrillic", page: 20 }, { script: "Cyrillic", page: 17 }] });
      expect(cyrillic.chosen).toMatchObject({ pack: "srp" });
      expect(cyrillic.logs).toEqual([`Cyrillic script on 2 of the 3 pages that read — page 5 read Latin — reading it as ${packName("srp")}`]);
      // Whichever way round they come, the page that did not win is the one named
      const latin = await decide({ script: "Latin", page: 5, pagesTried: [5, 20, 17], reads: [{ script: "Latin", page: 5 }, { script: "Cyrillic", page: 20 }, { script: "Latin", page: 17 }] });
      expect(latin.chosen).toMatchObject({ pack: "srp_latn" });
      expect(latin.logs).toEqual([`Latin script on 2 of the 3 pages that read — page 20 read Cyrillic — reading it as ${packName("srp_latn")}`]);
    });

    it("gives each lost page its own script, and says when the language's own scripts tied", async () => {
      // Latin on 5, Chinese on 20, Cyrillic in the middle: the two the language reads split one
      // against one, and the later page decided. One line used to call both lost pages Han.
      const split = await decide({ script: "Cyrillic", page: 17, pagesTried: [5, 20, 17], reads: [{ script: "Latin", page: 5 }, { script: "Han", page: 20 }, { script: "Cyrillic", page: 17 }] });
      expect(split.chosen).toMatchObject({ pack: "srp" });
      expect(split.logs).toEqual([`Cyrillic script on 1 of the 3 pages that read — page 5 read Latin, page 20 read Han — the later page deciding — reading it as ${packName("srp")}`]);
      // A page in a script the language has no pack for is not a tie, whatever its count
      const foreign = await decide({ script: "Cyrillic", page: 5, pagesTried: [5, 20], reads: [{ script: "Cyrillic", page: 5 }, { script: "Han", page: 20 }] });
      expect(foreign.logs).toEqual([`Cyrillic script on 1 of the 2 pages that read — page 20 read Han — reading it as ${packName("srp")}`]);
    });

    it("says only the page when every page that read agrees, and counts a page in a script the language has no pack for as one that lost", async () => {
      const agreed = await decide({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17], reads: [{ script: "Cyrillic", page: 20 }] });
      expect(agreed.logs).toEqual([`Cyrillic script on page 20 — reading it as ${packName("srp")}`]);
      const foreign = await decide({ script: "Cyrillic", page: 20, pagesTried: [5, 20, 17], reads: [{ script: "Han", page: 5 }, { script: "Cyrillic", page: 20 }, { script: "Cyrillic", page: 17 }] });
      expect(foreign.logs).toEqual([`Cyrillic script on 2 of the 3 pages that read — page 5 read Han — reading it as ${packName("srp")}`]);
    });
  });
});

describe("runTesseractOcr", () => {
  it("turns a page of images into a searchable PDF and reports how well it read", async () => {
    const { outPdfPath, workDir } = await scratch();

    const stats = await runTesseractOcr({
      pdfPath: FIXTURE,
      outPdfPath,
      language: "en",
      workDir,
      log: async () => {},
    });

    expect(await pdfHasTextLayer(FIXTURE)).toBe(false);
    expect(await pdfHasTextLayer(outPdfPath)).toBe(true);
    expect(await extractPdfRawText(outPdfPath)).toContain("Voyage");

    expect(stats.confidence).toBeGreaterThan(0.5);
    expect(stats.confidence).toBeLessThanOrEqual(1);
    expect(stats.lowConfidenceFraction).toBeGreaterThanOrEqual(0);
    expect(stats.lowConfidenceFraction).toBeLessThan(0.5);

    expect(await exists(workDir)).toBe(false);
  }, 60_000);

  it("leaves nothing behind when the run is cancelled", async () => {
    const { outPdfPath, workDir } = await scratch();
    const controller = new AbortController();

    await expect(
      runTesseractOcr({
        pdfPath: FIXTURE,
        outPdfPath,
        language: "en",
        workDir,
        // The first line is the render starting, so this stops a run that is genuinely under way
        log: async () => controller.abort(),
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(ExtractAbortedError);

    expect(await exists(outPdfPath)).toBe(false);
    expect(await exists(workDir)).toBe(false);
  }, 60_000);

  it("names the missing pack rather than reading the page in the wrong language", async () => {
    const { outPdfPath, workDir } = await scratch();

    await expect(
      runTesseractOcr({ pdfPath: FIXTURE, outPdfPath, language: "bg", workDir, log: async () => {} }),
    ).rejects.toThrow(/Bulgarian language pack \(bul\.traineddata\)/);
  });

  it("reads a Serbian book in the script on the page, and names the pack that script needs", async () => {
    const { outPdfPath, workDir } = await scratch();

    // The fixture is a Latin-script page, so Serbian asks for the Latin pack — which the mocked
    // installed list above does not have.
    await expect(
      runTesseractOcr({ pdfPath: FIXTURE, outPdfPath, language: "sr", workDir, log: async () => {} }),
    ).rejects.toThrow(/Serbian, Latin language pack \(srp_latn\.traineddata\)/);
    expect(await exists(outPdfPath)).toBe(false);
  }, 60_000);

  describe("when no sampled page says its script", () => {
    // A page with nothing on it: pdftoppm renders a blank image, and OSD answers nothing — the
    // stand-in pack decision runs on exactly the pages the script reading failed.

    function blankPdf(): Buffer {
      const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
      ];
      let out = "%PDF-1.4\n";
      const offsets: number[] = [];
      objects.forEach((body, i) => {
        offsets.push(Buffer.byteLength(out, "latin1"));
        out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      });
      const xrefAt = Buffer.byteLength(out, "latin1");
      out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
      out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
      return Buffer.from(out, "latin1");
    }

    async function blankFixture(): Promise<string> {
      const dir = await mkdtemp(path.join(tmpdir(), "blank-page-"));
      dirs.push(dir);
      const pdfPath = path.join(dir, "blank.pdf");
      await writeFile(pdfPath, blankPdf());
      return pdfPath;
    }

    it("reads a Serbian book with the one pack it has, and the log says so", async () => {
      mockInstalled.packs = ["eng", "osd", "srp_latn"];
      const pdfPath = await blankFixture();
      const { outPdfPath, workDir } = await scratch();
      const logs: string[] = [];

      await expect(
        runTesseractOcr({ pdfPath, outPdfPath, language: "sr", workDir, log: async (m) => { logs.push(m); } }),
      ).rejects.toThrow();

      // The Latin pack stood in by name, never the first pack; the pages the sampler tried are named
      expect(logs.some((l) => l.includes("Script of the page not read on page 1 — reading it as Serbian, Latin, the only Serbian pack installed"))).toBe(true);
      expect(await exists(outPdfPath)).toBe(false);
    }, 60_000);

    it("tries both Serbian packs when both are installed, and logs both shares with the decision", async () => {
      mockInstalled.packs = ["eng", "osd", "srp", "srp_latn"];
      const pdfPath = await blankFixture();
      const { outPdfPath, workDir } = await scratch();
      const logs: string[] = [];

      await expect(
        runTesseractOcr({ pdfPath, outPdfPath, language: "sr", workDir, log: async (m) => { logs.push(m); } }),
      ).rejects.toThrow();

      const decision = logs.find((l) => l.includes("trying both Serbian packs on page 1"));
      expect(decision).toBeDefined();
      expect(decision).toContain("Cyrillic 0% confident words, Latin 0%");
      expect(decision).toContain("— reading it as Serbian");
    }, 60_000);

    it("fails naming both packs rather than reading the page in the wrong language", async () => {
      mockInstalled.packs = ["eng", "osd"];
      const pdfPath = await blankFixture();
      const { outPdfPath, workDir } = await scratch();

      await expect(
        runTesseractOcr({ pdfPath, outPdfPath, language: "sr", workDir, log: async () => {} }),
      ).rejects.toThrow(/Serbian language pack \(srp\.traineddata\).*Serbian, Latin language pack \(srp_latn\.traineddata\)/);
      expect(await exists(outPdfPath)).toBe(false);
    }, 60_000);
  });
});

describe("parseTsv", () => {
  const tsv = [
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
    "1\t1\t0\t0\t0\t0\t0\t0\t1133\t1600\t-1\t",
    "4\t1\t1\t1\t1\t0\t139\t136\t528\t36\t-1\t",
    "5\t1\t1\t1\t1\t1\t139\t136\t139\t36\t96.7\tChapter",
    "5\t1\t1\t1\t1\t2\t296\t137\t24\t27\t54.5\t1.",
    "5\t1\t1\t1\t2\t1\t139\t180\t60\t30\t91.0\tThe",
    "5\t1\t2\t1\t1\t1\t139\t260\t80\t30\t88.0\tship",
    "5\t1\t2\t1\t1\t2\t230\t260\t10\t30\t95.0\t ",
  ].join("\n");

  it("reads word boxes, numbers the printed lines, and rebuilds the text tesseract would print", () => {
    const page = parseTsv(tsv);
    expect(page.width).toBe(1133);
    expect(page.height).toBe(1600);
    expect(page.words).toEqual([
      { text: "Chapter", box: [139, 136, 278, 172], conf: 96.7, line: 0 },
      { text: "1.", box: [296, 137, 320, 164], conf: 54.5, line: 0 },
      { text: "The", box: [139, 180, 199, 210], conf: 91, line: 1 },
      { text: "ship", box: [139, 260, 219, 290], conf: 88, line: 2 },
    ]);
    expect(page.text).toBe("Chapter 1.\nThe\n\nship\n");
  });

  it("gives an empty page for a TSV with no words", () => {
    expect(parseTsv("level\tpage_num\n1\t1\t0\t0\t0\t0\t0\t0\t800\t600\t-1\t")).toEqual({ words: [], text: "", width: 800, height: 600 });
  });
});

describe("pdfPageSizes", () => {
  it("reports each page as displayed, sides swapped when the page is rotated", async () => {
    expect(await pdfPageSizes(FIXTURE)).toEqual([{ width: 1241, height: 1754 }]);
    const dir = await mkdtemp(path.join(tmpdir(), "rot-"));
    dirs.push(dir);
    await execFileAsync("qpdf", ["--rotate=+90", FIXTURE, path.join(dir, "r90.pdf")]);
    expect(await pdfPageSizes(path.join(dir, "r90.pdf"))).toEqual([{ width: 1754, height: 1241, rotation: 90 }]);
  });
});
