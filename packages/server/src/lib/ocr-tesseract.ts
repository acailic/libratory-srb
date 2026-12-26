import { spawn, execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { ExtractAbortedError } from "./marker.ts";
import { pdfHasTextLayer } from "./pdf-raw-text.ts";
import { languageFollowsScript, packName, packsForScript, packsForUnknownScript, readsScript, scriptsOfLanguage, tesseractLanguage, trialWinner, type TesseractLanguage } from "./tesseract-languages.ts";
import { ensureTessdata, installedPacks, tesseractEnv } from "./tessdata.ts";

const execFileAsync = promisify(execFile);

export type OcrStats = {
  confidence: number | null;
  lowConfidenceFraction: number | null;
};

export type OcrRunner = (input: {
  pdfPath: string;
  outPdfPath: string;
  /** The book's ISO-639-1 code, or null when it was never set. */
  language: string | null;
  workDir: string;
  log: (msg: string) => Promise<void>;
  signal?: AbortSignal;
}) => Promise<OcrStats>;

export const LOW_CONFIDENCE = 60;
const RENDER_DPI = 300;
const RENDER_CHUNK_PAGES = 20;

export async function pdfPageCount(pdfPath: string): Promise<number> {
  const { stdout } = await execFileAsync("pdfinfo", [pdfPath], { timeout: 30_000 });
  const pages = Number(stdout.match(/^Pages:\s+(\d+)$/m)?.[1]);
  if (!Number.isInteger(pages) || pages < 1) throw new Error(`pdfinfo could not count the pages of "${path.basename(pdfPath)}"`);
  return pages;
}

function run(command: string, args: string[], signal: AbortSignal | undefined, onStderrLine?: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ExtractAbortedError());
      return;
    }
    const proc = spawn(command, args, { env: tesseractEnv(), stdio: ["ignore", "ignore", "pipe"] });
    const handleAbort = () => proc.kill("SIGKILL");
    signal?.addEventListener("abort", handleAbort, { once: true });

    const tail: string[] = [];
    const rl = createInterface({ input: proc.stderr });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      tail.push(trimmed);
      if (tail.length > 20) tail.shift();
      onStderrLine?.(trimmed);
    });

    const finish = (err: Error | null) => {
      rl.close();
      signal?.removeEventListener("abort", handleAbort);
      if (err) reject(err);
      else resolve();
    };

    proc.on("error", (err) => finish(err));
    proc.on("close", (code) => {
      if (signal?.aborted) finish(new ExtractAbortedError());
      else if (code !== 0) finish(new Error(`${command} exited with code ${code}${tail.length ? `: ${tail.at(-1)}` : ""}`));
      else finish(null);
    });
  });
}

// pdftoppm pads page numbers to the document's page count, not the range's, so names come off disk.
async function renderPages(pdfPath: string, workDir: string, pages: number, log: (msg: string) => Promise<void>, signal?: AbortSignal): Promise<string[]> {
  for (let first = 1; first <= pages; first += RENDER_CHUNK_PAGES) {
    const last = Math.min(first + RENDER_CHUNK_PAGES - 1, pages);
    await log(`Rendering pages ${first}–${last} of ${pages}`);
    await run("pdftoppm", [
      "-r", String(RENDER_DPI), "-png", "-gray",
      "-f", String(first), "-l", String(last),
      pdfPath, path.join(workDir, "pg"),
    ], signal);
  }

  const rendered = (await readdir(workDir)).filter((f) => f.startsWith("pg-") && f.endsWith(".png")).sort();
  if (rendered.length !== pages) throw new Error(`Rendered ${rendered.length} of ${pages} pages before OCR`);
  return rendered.map((f) => path.join(workDir, f));
}

export function statsFromConfidences(confidences: number[]): OcrStats {
  if (confidences.length === 0) return { confidence: null, lowConfidenceFraction: null };
  const sum = confidences.reduce((a, conf) => a + conf, 0);
  const low = confidences.filter((conf) => conf < LOW_CONFIDENCE).length;
  return { confidence: sum / confidences.length / 100, lowConfidenceFraction: low / confidences.length };
}

export type OcrWord = {
  text: string;
  /** [x0, y0, x1, y1] in pixels of the image Tesseract read */
  box: [number, number, number, number];
  conf: number;
  /** Running index of the printed line the word sits on */
  line: number;
};

export type OcrPage = {
  words: OcrWord[];
  /** What `tesseract … txt` would have printed: words joined by spaces, a line per printed line, a blank line per paragraph */
  text: string;
  /** The image size, from the page row; null when the TSV has none */
  width: number | null;
  height: number | null;
};

// Tesseract's TSV has one row per level, 1 page to 5 word, with the columns level, page, block,
// paragraph, line, word, left, top, width, height, conf, text. Only word rows carry text and a
// 0–100 confidence; the rest carry -1.
export function parseTsv(tsv: string): OcrPage {
  const words: OcrWord[] = [];
  let text = "";
  let width: number | null = null;
  let height: number | null = null;
  let line = -1;
  let lineKey = "";
  let paragraphKey = "";
  for (const row of tsv.split("\n").slice(1)) {
    const c = row.split("\t");
    if (c[0] === "1") {
      width = Number(c[8]) || null;
      height = Number(c[9]) || null;
      continue;
    }
    if (c[0] !== "5") continue;
    const conf = Number(c[10]);
    const word = (c[11] ?? "").trim();
    if (!Number.isFinite(conf) || conf < 0 || !word) continue;
    const paragraph = c.slice(1, 4).join(":");
    const key = c.slice(1, 5).join(":");
    if (key !== lineKey) {
      if (line >= 0) text += paragraph === paragraphKey ? "\n" : "\n\n";
      lineKey = key;
      paragraphKey = paragraph;
      line++;
    } else {
      text += " ";
    }
    text += word;
    const [left, top, w, h] = c.slice(6, 10).map(Number) as [number, number, number, number];
    words.push({ text: word, box: [left, top, left + w, top + h], conf, line });
  }
  return { words, text: text ? `${text}\n` : "", width, height };
}

function statsFromTsv(tsv: string): OcrStats {
  return statsFromConfidences(parseTsv(tsv).words.map((w) => w.conf));
}

export type PdfPageSize = { width: number; height: number; rotation?: number };

// Each page as displayed, in PDF points. pdfinfo reports the crop box before /Rotate while
// pdftoppm and pdfium apply it, so a page rotated a quarter turn has its sides swapped here.
export async function pdfPageSizes(pdfPath: string): Promise<PdfPageSize[]> {
  const pages = await pdfPageCount(pdfPath);
  const { stdout } = await execFileAsync("pdfinfo", ["-f", "1", "-l", String(pages), pdfPath], { timeout: 60_000, maxBuffer: 64 * 1024 * 1024 });
  const sizes = new Map<number, PdfPageSize>();
  for (const m of stdout.matchAll(/^Page\s+(\d+)\s+size:\s+([\d.]+) x ([\d.]+) pts/gm)) {
    sizes.set(Number(m[1]), { width: Number(m[2]), height: Number(m[3]) });
  }
  for (const m of stdout.matchAll(/^Page\s+(\d+)\s+rot:\s+(\d+)/gm)) {
    const size = sizes.get(Number(m[1]));
    if (size && Number(m[2]) !== 0) {
      const rotation = Number(m[2]);
      sizes.set(Number(m[1]), rotation === 90 || rotation === 270
        ? { width: size.height, height: size.width, rotation } : { ...size, rotation });
    }
  }
  return Array.from({ length: pages }, (_, i) => {
    const size = sizes.get(i + 1);
    if (!size) throw new Error(`pdfinfo gave no size for page ${i + 1} of "${path.basename(pdfPath)}"`);
    return size;
  });
}

export async function detectScript(png: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("tesseract", [png, "-", "--psm", "0"], { timeout: 60_000, env: tesseractEnv(), signal });
    const script = stdout.match(/^Script:\s*(\S+)/m)?.[1] ?? null;
    const confidence = Number(stdout.match(/^Script confidence:\s*([\d.]+)/m)?.[1]);
    return script && confidence >= 1 ? script : null;
  } catch {
    // A cancelled run must not read as a page OSD could not place
    if (signal?.aborted) throw new ExtractAbortedError();
    return null;
  }
}

// Candidate pages for the script sample: the page the engine always sampled, one deep enough to be
// past front matter printed in another script, and the book's middle — deduplicated, inside the file.
export function scriptSamplePages(pages: number): number[] {
  const wanted = [Math.min(5, pages), Math.min(20, pages), Math.ceil(pages / 2)];
  const seen = new Set<number>();
  const list: number[] = [];
  for (const page of wanted) {
    const clamped = Math.max(1, Math.min(page, pages));
    if (!seen.has(clamped)) {
      seen.add(clamped);
      list.push(clamped);
    }
  }
  return list;
}

export type SampledScript = {
  script: string | null;
  page: number | null;
  pagesTried: number[];
  // What every page that answered said, where a script was asked for — so an outvoted page can be named
  reads?: { script: string; page: number }[];
};

// What the sampler reads a rendered page with. The defaults run the binaries; a test answers from
// a table, so the search itself can be asked without a book printed in three scripts.
export type ScriptReaders = {
  render: (command: string, args: string[], signal: AbortSignal | undefined) => Promise<void>;
  detect: (png: string, signal?: AbortSignal) => Promise<string | null>;
};
const binaryReaders: ScriptReaders = { render: run, detect: detectScript };

// Renders the candidate pages at RENDER_DPI into a scratch directory of its own and reads what OSD
// says of them. Without `accept` every script will do, and the first page OSD answers decides.
// With it — a language whose pack follows the page's script — every candidate is asked, the pages
// reading in a script `accept` wants are counted and the script most of them read in wins; where
// they split evenly, the one first read on the later page, because page 5 is the front-matter
// candidate and the pages after it exist to be past front matter printed in another script. So a
// page in the language's other script — an abstract, say — is outvoted rather than read as the
// book, and a file with two candidates whose front matter is in that script still reads its body.
// When no page reads in a wanted script, the first script any page read is answered, so the caller
// can say what it saw. Both engines sample this way: OSD guessed wrong on a 150 dpi render of a
// clean English page, so nothing lower is trusted.
export async function samplePageScript(
  pdfPath: string,
  pages: number,
  workDir: string,
  signal?: AbortSignal,
  accept?: (script: string) => boolean,
  readers: ScriptReaders = binaryReaders,
): Promise<SampledScript> {
  const sampleDir = path.join(workDir, "osd");
  await mkdir(sampleDir, { recursive: true });
  const pagesTried = scriptSamplePages(pages);
  const reads: { script: string; page: number }[] = [];
  try {
    for (const candidate of pagesTried) {
      await readers.render("pdftoppm", ["-r", String(RENDER_DPI), "-png", "-gray", "-f", String(candidate), "-l", String(candidate), pdfPath, path.join(sampleDir, "pg")], signal);
      const rendered = (await readdir(sampleDir)).find((f) => f.startsWith("pg-") && f.endsWith(".png"));
      if (!rendered) continue;
      const script = await readers.detect(path.join(sampleDir, rendered), signal);
      await rm(path.join(sampleDir, rendered), { force: true }).catch(() => {});
      if (!script) continue;
      reads.push({ script, page: candidate });
      if (!accept) break;
    }
  } finally {
    await rm(sampleDir, { recursive: true, force: true }).catch(() => {});
  }
  const wanted = accept ? reads.filter((read) => accept(read.script)) : reads;
  const chosen = (accept ? mostReadScript(wanted) : wanted[0]) ?? reads[0];
  // With a filter every page's answer is kept, so the caller can say when one page was outvoted
  return accept
    ? { script: chosen?.script ?? null, page: chosen?.page ?? null, pagesTried, reads }
    : { script: chosen?.script ?? null, page: chosen?.page ?? null, pagesTried };
}

// The script the most of these pages read in. Where two tie, the one first read on the later page
// wins: page 5 is the front-matter candidate, so a page past it says more about the book than it
// does. The page answered is the first the winning script was read on.
function mostReadScript(reads: { script: string; page: number }[]): { script: string; page: number } | null {
  // Each script's first read, and how many pages read in it
  const tally = new Map<string, { page: number; count: number }>();
  for (const read of reads) {
    const entry = tally.get(read.script);
    if (entry) entry.count += 1;
    else tally.set(read.script, { page: read.page, count: 1 });
  }
  let best: { script: string; page: number; count: number } | null = null;
  for (const [script, { page, count }] of tally) {
    if (!best || count > best.count || (count === best.count && page > best.page)) best = { script, page, count };
  }
  return best ? { script: best.script, page: best.page } : null;
}

// What a book's pages are read in, for either engine. A language whose pack follows the page's
// script is asked about itself — every candidate, most pages read deciding; with no language, or a
// language read with one pack, the first page OSD answers.
export function sampleBookScript(
  pdfPath: string,
  pages: number,
  workDir: string,
  signal: AbortSignal | undefined,
  language: string | null,
  readers?: ScriptReaders,
): Promise<SampledScript> {
  const accept = language && languageFollowsScript(language) ? readsScript(language) : undefined;
  return samplePageScript(pdfPath, pages, workDir, signal, accept, readers);
}

// The share of a page's words the pack was confident about — the trial's yardstick.
export function confidentShare(words: OcrWord[]): number {
  if (words.length === 0) return 0;
  return words.filter((w) => w.conf >= LOW_CONFIDENCE).length / words.length;
}

// The trial between a language's packs on one page: Tesseract `tsv` once per pack, and how much of
// what each read stood over its confidence bar. A pack that cannot read the page at all shares 0.
export async function confidentShares(pdfPath: string, page: number, packs: string[], workDir: string, signal?: AbortSignal): Promise<Map<string, number>> {
  const trialDir = path.join(workDir, "osd-trial");
  await mkdir(trialDir, { recursive: true });
  const shares = new Map<string, number>();
  try {
    await run("pdftoppm", ["-r", String(RENDER_DPI), "-png", "-gray", "-f", String(page), "-l", String(page), pdfPath, path.join(trialDir, "pg")], signal);
    const rendered = (await readdir(trialDir)).find((f) => f.startsWith("pg-") && f.endsWith(".png"));
    if (!rendered) return shares;
    const png = path.join(trialDir, rendered);
    for (const pack of packs) {
      try {
        const { stdout } = await execFileAsync("tesseract", [png, "-", "-l", pack, "tsv"], { timeout: 120_000, maxBuffer: 64 * 1024 * 1024, env: tesseractEnv(), signal });
        shares.set(pack, confidentShare(parseTsv(stdout).words));
      } catch (err: unknown) {
        if (signal?.aborted) throw new ExtractAbortedError();
        if (err instanceof ExtractAbortedError) throw err;
        shares.set(pack, 0);
      }
    }
  } finally {
    await rm(trialDir, { recursive: true, force: true }).catch(() => {});
  }
  return shares;
}

// Where each engine's failure goes: the Tesseract engine throws and stops the run, the LLM path
// logs and keeps the text without page positions.
type Refuse = (message: string) => Promise<null>;
// The script's own pack check: the choice when it is installed, null when the engine refuses it.
type OwnPackCheck = (entry: { pack: string; name: string }) => Promise<TesseractLanguage | null>;

const pagesLabel = (pagesTried: number[]): string => pagesTried.length === 1 ? `page ${pagesTried[0]}` : `pages ${pagesTried.join(", ")}`;

// The decision both OCR engines share for a language whose pack follows the page's script. The
// sampled script picks between the language's packs when it is one of them; anything else goes to
// what is installed — the one pack stands in by name, both means a trial between them on the last
// page sampled, none fails naming both. Never a silent fall to the first pack.
export async function chooseScriptPack(
  language: string,
  sampled: SampledScript,
  installed: string[],
  io: {
    pdfPath: string;
    workDir: string;
    signal?: AbortSignal;
    trialShares: (pdfPath: string, page: number, packs: string[]) => Promise<Map<string, number>>;
    refuse: Refuse;
    missingOwnPack: OwnPackCheck;
    log: (msg: string) => Promise<void>;
  },
): Promise<{ pack: string; name: string } | null> {
  const scripts = scriptsOfLanguage(language);
  const languageName = tesseractLanguage(language).name;
  const own = sampled.script !== null ? scripts.find((entry) => entry.script === sampled.script) : undefined;
  if (own) {
    // Where a page of the book read in another script, the tally is said, each lost page with its
    // own script: the page that lost decided nothing, and a reader of the log should see why
    const reads = sampled.reads ?? [];
    const outvoted = reads.filter((read) => read.script !== own.script);
    if (outvoted.length > 0) {
      const same = reads.length - outvoted.length;
      // Counted over the language's own scripts only: a page in a script it has no pack for can
      // match the winner's count and still be no tie
      const inOwnScripts = reads.filter((read) => scripts.some((entry) => entry.script === read.script));
      const tied = inOwnScripts.some((read) => read.script !== own.script
        && inOwnScripts.filter((other) => other.script === read.script).length === same);
      const lost = outvoted.map((read) => `page ${read.page} read ${read.script}`).join(", ");
      await io.log(`${own.script} script on ${same} of the ${reads.length} pages that read — ${lost}${tied ? " — the later page deciding" : ""} — reading it as ${own.name}`);
    } else {
      await io.log(`${own.script} script on page ${sampled.page} — reading it as ${own.name}`);
    }
    return io.missingOwnPack({ pack: own.pack, name: own.name });
  }
  // The sampler asked every candidate for a script the language reads; what it says here is that
  // none of them reads in one — only another script, or nothing
  const prefix = sampled.script !== null && sampled.page !== null
    ? `${sampled.script} script on page ${sampled.page}, which no pack for ${languageName} reads; none of ${pagesLabel(sampled.pagesTried)} reads in one that does`
    : `Script of the page not read on ${pagesLabel(sampled.pagesTried)}`;
  const choice = packsForUnknownScript(language, installed);
  switch (choice.how) {
    case "only":
      await io.log(`${prefix} — reading it as ${choice.choice.name}, the only ${languageName} pack installed`);
      return choice.choice;
    case "trial": {
      // The last page asked — in a long book its middle, which is likelier body text than page 5
      const trialPage = sampled.pagesTried.at(-1);
      if (trialPage === undefined) return io.refuse(`${prefix} — there is no page to try the ${languageName} packs on`);
      const packs = choice.choices.map((c) => c.pack);
      const shares = await io.trialShares(io.pdfPath, trialPage, packs);
      const labels = choice.choices.map((c) => ({ pack: c.pack, label: scripts.find((entry) => entry.pack === c.pack)?.script ?? c.pack }));
      const winner = choice.choices[trialWinner(packs.map((pack) => shares.get(pack) ?? 0))];
      if (!winner) return io.refuse(`${prefix} — no ${languageName} pack is installed to read the page with`);
      await io.log(`${prefix} — trying both ${languageName} packs on page ${trialPage}: ${labels.map((l) => `${l.label} ${Math.round((shares.get(l.pack) ?? 0) * 100)}% confident words`).join(", ")} — reading it as ${winner.name}`);
      return winner;
    }
    case "missing": {
      const [first, second] = choice.wanted;
      if (!first || !second) return io.refuse(`${prefix} — no pack for ${languageName} is installed`);
      return io.refuse(`${prefix} — neither ${first.name} language pack (${first.pack}.traineddata) nor ${second.name} language pack (${second.pack}.traineddata) is installed — download one under "OCR language packs" in Settings`);
    }
    default: { const unhandled: never = choice; throw new Error(`Unknown script choice: ${unhandled}`); }
  }
}

function requireInstalled(installed: string[], choice: TesseractLanguage): TesseractLanguage {
  if (!installed.includes(choice.pack)) {
    throw new Error(`Tesseract has no ${choice.name} language pack (${choice.pack}.traineddata) — download it under "OCR language packs" in Settings`);
  }
  return choice;
}

// Reading a Cyrillic scan as English quietly is the failure this guards against: with no language
// on the book, the page's own script picks the pack, and a script with no installed pack stops here.
// Serbian is the one language whose pack follows that script even when it is set.
async function chooseLanguage(installed: string[], language: string | null, pdfPath: string, pages: number, workDir: string, signal: AbortSignal | undefined, log: (msg: string) => Promise<void>): Promise<TesseractLanguage> {
  if (language && !languageFollowsScript(language)) return requireInstalled(installed, tesseractLanguage(language));
  // For a language written in two scripts every candidate is asked and the script most pages read
  // in decides; one page in the other script — an abstract, say — is outvoted
  const sampled = await sampleBookScript(pdfPath, pages, workDir, signal, language);
  if (language) {
    const chosen = await chooseScriptPack(language, sampled, installed, {
      pdfPath,
      workDir,
      signal,
      trialShares: (path, page, packs) => confidentShares(path, page, packs, workDir, signal),
      // The Tesseract engine stops the run where the LLM path would keep the text unplaced
      refuse: async (message) => { throw new Error(message); },
      missingOwnPack: async (entry) => requireInstalled(installed, entry),
      log,
    });
    if (!chosen) throw new Error(`Tesseract has no pack to read "${language}" with`);
    return chosen;
  }
  const script = sampled.script;
  const candidates = packsForScript(script);
  if (!script || candidates.length === 0) return requireInstalled(installed, tesseractLanguage("en"));
  const pack = candidates.find((c) => installed.includes(c));
  if (!pack) {
    const names = candidates.slice(0, 3).map(packName).join(", ");
    throw new Error(`${script} script on the page, but no pack for it is installed — download ${names} or another under "OCR language packs" in Settings, or set the book's language`);
  }
  await log(`${script} script on page ${sampled.page} — reading it as ${packName(pack)}; set the book's language to choose`);
  return { pack, name: packName(pack) };
}

export const runTesseractOcr: OcrRunner = async ({ pdfPath, outPdfPath, language, workDir, log, signal }) => {
  await ensureTessdata();
  const installed = await installedPacks();
  // A language that follows the page's script is checked once the script is known, in chooseLanguage
  if (language && !languageFollowsScript(language)) requireInstalled(installed, tesseractLanguage(language));

  await rm(workDir, { recursive: true, force: true });
  await mkdir(workDir, { recursive: true });

  try {
    const pages = await pdfPageCount(pdfPath);
    const { pack, name } = await chooseLanguage(installed, language, pdfPath, pages, workDir, signal, log);
    const images = await renderPages(pdfPath, workDir, pages, log, signal);

    const listPath = path.join(workDir, "pages.txt");
    await writeFile(listPath, images.join("\n") + "\n");

    const base = path.join(workDir, "out");
    await log(`Reading ${pages} page${pages === 1 ? "" : "s"} with Tesseract (${name})`);
    let lastLogged = 0;
    await run("tesseract", [listPath, base, "-l", pack, "pdf", "tsv"], signal, (line) => {
      // "Page 0 : /…/pg-01.png", zero-based, one per page as it starts
      const match = line.match(/^Page (\d+) :/);
      if (!match?.[1]) return;
      const page = Number(match[1]) + 1;
      if (page <= lastLogged) return;
      lastLogged = page;
      log(`OCR page ${page}/${pages}`).catch(() => {});
    });

    const stats = statsFromTsv(await readFile(`${base}.tsv`, "utf-8"));
    await rename(`${base}.pdf`, outPdfPath);

    if ((await pdfHasTextLayer(outPdfPath)) !== true) {
      await rm(outPdfPath, { force: true });
      throw new Error("Tesseract produced a PDF with no readable text layer");
    }
    return stats;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
};
