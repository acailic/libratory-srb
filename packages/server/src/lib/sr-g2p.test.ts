import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseFile } from "music-metadata";
import { describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { scriptPath } from "./paths.ts";
import { buildSyncMapFromChunks } from "./sync-map.ts";
import { serbianVoices } from "./voice-catalog.ts";

const python = `${env.CONDA_ENV_PATH}/python`;

// The vendored G2P needs espeakng-loader and num2words — the main environment's interpreter, the
// way attention-words.test.ts runs attention_words.py. CI's test job points CONDA_ENV_PATH at a
// stub venv that has neither, so the cases skip there instead of failing at collection.
const g2pReady = spawnSync(python, ["-c", "import espeakng_loader, num2words"], { encoding: "utf-8" }).status === 0;
if (!g2pReady) {
  console.log("skipping the Serbian G2P cases: the main Python environment (espeakng-loader, num2words) is not built");
}

function g2p(input: Record<string, string>): Record<string, unknown> {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.prepare_serbian_tts_g2p import SerbianG2P, TOKEN_TO_ID, latinize, espeak_data_parent
from sr_styletts2.timings import key_text
g2p = SerbianG2P()
data = json.load(sys.stdin)
out = {}
out["cyrl"] = g2p.phonemize_transcript(data["cyrl"], {})
out["latn"] = g2p.phonemize_transcript(data["latn"], {})
out["dz"] = g2p.phonemize_transcript(data["dz"], {})
out["spokenNumber"] = g2p.spoken_text(data["spokenNumber"])
out["spokenPlain"] = g2p.spoken_text(data["spokenPlain"])
out["spokenDz"] = g2p.spoken_text("ѕид")
out["spokenRoundTrip"] = g2p.phonemize_transcript(g2p.spoken_text(data["spokenNumber"]), {}) == g2p.phonemize_transcript(data["spokenNumber"], {})
out["key"] = key_text(data["cyrl"].split(), latinize)
out["link"] = str(espeak_data_parent())
out["inventoryOk"] = all(c in TOKEN_TO_ID for c in out["cyrl"])
print(json.dumps(out))
`;
  const run = spawnSync(python, ["-c", program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

// The end-to-end case needs the weights. They come from the serbian bundle; absent, the case
// skips and says so, like ocr-llm-bg-scan.test.ts does without its private fixture.
const weightsPresent = (() => {
  const status = spawnSync(python, [scriptPath("models.py"), "--status"], { encoding: "utf-8" });
  try {
    const bundles = JSON.parse(status.stdout) as { id: string; installed: boolean }[];
    return bundles.find((b) => b.id === "serbian")?.installed === true;
  } catch {
    return false;
  }
})();
if (!weightsPresent) {
  console.log("skipping the Serbian narrator end-to-end case: the serbian bundle is not downloaded");
}

describe.skipIf(!g2pReady)("the vendored Serbian G2P", () => {
  // The describe body runs at collection even when the suite is skipped, so the python call is
  // guarded too — an empty record stands in where the environment is absent and no it() runs.
  const r = g2pReady
    ? g2p({
        cyrl: "Књига је на столу.",
        latn: "Knjiga je na stolu.",
        dz: "ѕид",
        spokenNumber: "Године 1943. године, 12,5% више.",
        spokenPlain: "Књига је на столу.",
      })
    : ({} as Record<string, unknown>);

  it("gives both Serbian scripts identical phonemes, inside the tokenizer's inventory", () => {
    expect(r.cyrl).toBe(r.latn);
    expect(r.cyrl).not.toBe("");
    expect(r.inventoryOk).toBe(true);
  });

  it("carries the voiced affricate ѕ as its own phoneme", () => {
    expect(r.dz).toContain("ʣ");
  });

  it("answers the text the voice will speak: Latin script, numbers expanded", () => {
    expect(r.spokenNumber).not.toMatch(/[0-9]/);
    expect(r.spokenNumber).not.toMatch(/[Ѐ-ӿ]/);
    expect(r.spokenNumber).toMatch(/godine/i);
    expect(r.spokenPlain).toBe("Knjiga je na stolu.");
  });

  it("answers a spoken text that phonemises exactly like the written one", () => {
    expect(r.spokenRoundTrip).toBe(true);
    // The affricate the phonemes carry as one code is spelled "dz" in the spoken text
    expect(r.spokenDz).toBe("dzid");
  });

  it("aligns word timings on a transliterated copy of the chunk", () => {
    expect(r.key).toBe("Knjiga je na stolu.");
  });

  it("reaches espeak through the package's own short link", () => {
    expect(r.link).toBe(`/tmp/libratory-espeak-sr-${process.getuid?.()}`); // getuid is optional in @types/node (Windows); always defined here
  });
});

describe.skipIf(!g2pReady)("the Serbian voice names are one list", () => {
  // The narrator's VOICES, models.py's SR_VOICES and the voice catalogue must move together:
  // importing serbian_tts imports torch, so this runs in the main environment like the G2P cases.
  const r = g2pReady
    ? (() => {
        const run = spawnSync(python, ["-c", `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from models import SR_VOICES
from sr_styletts2.serbian_tts import VOICES
print(json.dumps({"serbian_tts": list(VOICES), "models": list(SR_VOICES)}))
`], { encoding: "utf-8" });
        if (run.status !== 0) throw new Error(run.stderr);
        return JSON.parse(run.stdout) as { serbian_tts: string[]; models: string[] };
      })()
    : { serbian_tts: [], models: [] };

  it("names the same voices in the narrator, the bundle and the catalogue", () => {
    const catalogue = serbianVoices.map((v) => v.id.replace("sr-styletts2:", ""));
    expect(r.models).toEqual(r.serbian_tts); // the bundle's files and the narrator's voices are one list
    expect(r.models).toEqual(catalogue); // and both name what the voice picker offers
    expect(r.serbian_tts).toEqual(catalogue);
  });
});

describe("the Serbian narrator's revision", () => {
  it("is models.py's — the narrator imports it and defines neither constant of its own", () => {
    // A definition of the narrator's own would let the two drift: the bundle status would say
    // "installed" over a narrator that fails offline. Read from the source, so it needs no
    // Python environment and runs wherever the suite does.
    const narrator = readFileSync(scriptPath("synthesize_sr_tts.py"), "utf-8");
    expect(narrator).toMatch(/^from models import .*\bSR_REPO\b.*\bSR_REVISION\b/m);
    // Annotated (`SR_REPO: str = …`), chained (`SR_REPO = SR_REVISION = …`) and tupled all define
    // it too; a comparison that starts a line does not
    expect(narrator).not.toMatch(/^\s*SR_(REPO|REVISION)\b(?![^=\n]*[=<>!]=)[^=\n]*=/m);
    // Nor is another module's name imported under either of them — on any line but a comment, so
    // prose that mentions the name is left alone
    expect(narrator).not.toMatch(/^[^#\n]*\bas\s+SR_(REPO|REVISION)\b/m);
  });
});

describe.skipIf(!weightsPresent)("the Serbian narrator end to end", () => {
  type NarratorEvent = {
    type: string;
    total?: number;
    chunk?: number;
    totalChunks?: number;
    audioSeconds?: number;
    chunks?: number;
    message?: string;
  };
  type TimedWord = { text: string; after: string; startMs: number; endMs: number };

  const rewritten = "Imao je 1½ kg šećera. Било је 25°C у подне.";
  const passage = "Године 1943. у Београду је живело око 370.000 становника.";
  // The server's own subprocess environment, the fallback flag included: it can put a line on stderr
  const narratorEnv = { ...process.env, HF_HUB_OFFLINE: "1", PYTORCH_ENABLE_MPS_FALLBACK: "1" };

  function narrate(input: string, output: string, chunksDir: string): NarratorEvent[] {
    const run = spawnSync(
      python,
      [scriptPath("synthesize_sr_tts.py"), "--input", input, "--output", output, "--voice", "dragana", "--chunks-dir", chunksDir],
      { encoding: "utf-8", env: narratorEnv },
    );
    // A successful run's stderr is empty: the two torch load warnings are silenced by message in
    // the script, and anything left on stderr would sit at the top of a real failure's message.
    expect(run.stderr, run.stdout).toBe("");
    expect(run.status, run.stdout).toBe(0);
    // Only lines that start a JSON object are events; espeak or a library may print otherwise.
    return run.stdout.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line) as NarratorEvent);
  }

  async function timedWords(chunksDir: string, index: number): Promise<TimedWord[]> {
    const file = path.join(chunksDir, `chunk-${String(index).padStart(3, "0")}.words.json`);
    return JSON.parse(await readFile(file, "utf-8")) as TimedWord[];
  }

  function span(words: TimedWord[], text: string): number {
    const word = words.find((w) => w.text === text);
    if (!word) throw new Error(`no word ${text} in ${words.map((w) => w.text).join(" ")}`);
    return word.endMs - word.startMs;
  }

  it("narrates rewritten chunks around a silent one, and carries the page's own words", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sr-narrator-"));
    try {
      const input = path.join(dir, "input.txt");
      const output = path.join(dir, "ch000.wav");
      const chunksDir = path.join(dir, "chunks");
      await writeFile(input, `${rewritten}\f* * *\f${passage}`, "utf-8");
      const events = narrate(input, output, chunksDir);

      // Every event the server reads, in the shape it reads it (tts.ts synthesizeChunkedBackend)
      expect(events[0]).toEqual({ type: "chunks", total: 3 });
      const progress = events.filter((e) => e.type === "progress");
      expect(progress.map((e) => e.chunk)).toEqual([1, 2, 3]);
      expect(progress.map((e) => e.totalChunks)).toEqual([3, 3, 3]);
      const seconds = progress.map((e) => e.audioSeconds ?? 0);
      expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
      const meta = await parseFile(output, { duration: true });
      expect(meta.format.sampleRate).toBe(24000);
      const done = events.at(-1);
      expect(done?.type).toBe("done");
      expect(done?.chunks).toBe(3);
      expect(Math.abs((done?.audioSeconds ?? 0) - (meta.format.duration ?? 0))).toBeLessThan(0.2);
      // The rewrite is announced, with what it changed
      const notices = events.filter((e) => e.type === "notice").map((e) => e.message ?? "");
      expect(notices).toHaveLength(1);
      expect(notices[0]).toContain("Chunk 1 rewritten for the Serbian voice");
      expect(notices[0]).toContain("½→i po");

      // The middle chunk has nothing to say. It is half a second of silence, not a failed chapter
      // and not an empty file: buildSyncMapFromChunks refuses a chunk of no length and would leave
      // the whole chapter without a sync map.
      const silent = await parseFile(path.join(chunksDir, "chunk-002.wav"), { duration: true });
      expect(silent.format.sampleRate).toBe(24000);
      expect(silent.format.duration).toBeCloseTo(0.5, 2);
      expect(await timedWords(chunksDir, 2)).toEqual([]);
      const map = await buildSyncMapFromChunks(chunksDir, Math.round((meta.format.duration ?? 0) * 1000));
      expect(map?.chunks.map((c) => c.text)).toEqual([rewritten, "* * *", passage]);

      // The timings carry the page's own tokens — every one, in order, rebuilding the chunk
      const first = await timedWords(chunksDir, 1);
      expect(first.map((w) => w.text + w.after).join("")).toBe(rewritten);
      expect((await timedWords(chunksDir, 3)).map((w) => w.text + w.after).join("")).toBe(passage);
      const placed = first.filter((w) => w.endMs > w.startMs);
      expect(placed.length / first.length).toBeGreaterThanOrEqual(0.85);
      // Placed is not enough: inside a replace block every written token takes an equal share of one
      // stretch (phoneme_words.py written_word_spans), which looks placed and times nothing. The
      // four words of "Књига је на столу." read at real phoneme durations are not four equal quarters.
      const durations = first.map((w) => w.endMs - w.startMs);
      expect(Math.max(...durations)).toBeGreaterThan(Math.min(...durations) * 1.5);
      // A token the rewrite expanded keeps the time of every word made from it: "25°C" is said as
      // four words and is the longest in its sentence; "1½" is three and outlasts the "kg" after it
      expect(span(first, "25°C")).toBeGreaterThan(span(first, "подне.") * 2);
      expect(span(first, "1½")).toBeGreaterThan(span(first, "kg"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);

  it("names the chunk in a failing run's stderr", async () => {
    // 中文 is left as written by the guard — the phonemiser decides, and refuses it (measured) —
    // so the chapter fails with Unspeakable, and the job's error must say which chunk it was
    const dir = await mkdtemp(path.join(os.tmpdir(), "sr-narrator-fail-"));
    try {
      const input = path.join(dir, "input.txt");
      const output = path.join(dir, "ch000.wav");
      await writeFile(input, "中文.", "utf-8");
      const run = spawnSync(
        python,
        [scriptPath("synthesize_sr_tts.py"), "--input", input, "--output", output, "--voice", "dragana"],
        { encoding: "utf-8", env: narratorEnv },
      );
      expect(run.status, run.stdout).not.toBe(0);
      expect(run.stderr, run.stdout).toContain("Error: Chunk 1: the Serbian voice cannot speak sentence 1 of 1");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);

  it("splits an over-long chunk into pieces whose records and silence line up", async () => {
    // In-process, because the assertions need the pieces the script only turns into audio: the
    // model's 4800-sample pause is inserted by render, and both the piece records' starts and the
    // silence between the pieces must agree with the audio they describe.
    const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
import numpy as np
import torch
from synthesize_sr_tts import select_device, weight_dir
from sr_styletts2.serbian_tts import SerbianTTS

tts = SerbianTTS(model_dir=${JSON.stringify(scriptPath("sr_styletts2"))}, device=select_device(), weights_dir=weight_dir(True))
torch.manual_seed(0)
pieces = tts.phonemize("Књига је написана у Београду, у Новом Саду и у Нишу. " * 12)
signal, records = tts.render(pieces, "dragana", with_timing=True)
sig = signal.numpy()
silence = all(
    bool(np.all(sig[records[i].start + records[i].samples:records[i + 1].start] == 0))
    for i in range(len(records) - 1)
)
print(json.dumps({
    "pieces": len(pieces),
    "records": len(records),
    "lenOk": len(sig) == sum(r.samples for r in records) + 4800 * (len(records) - 1),
    "startsOk": all(records[i].start == records[i - 1].start + records[i - 1].samples + 4800 for i in range(1, len(records))),
    "silenceOk": silence,
}))
`;
    const run = spawnSync(python, ["-c", program], { encoding: "utf-8", env: narratorEnv });
    expect(run.status, run.stderr).toBe(0);
    const r = JSON.parse(run.stdout) as { pieces: number; records: number; lenOk: boolean; startsOk: boolean; silenceOk: boolean };
    expect(r.records).toBe(r.pieces);
    expect(r.records).toBeGreaterThanOrEqual(2);
    expect(r.lenOk).toBe(true);
    expect(r.startsOk).toBe(true);
    expect(r.silenceOk).toBe(true);
  }, 300_000);

  it("reads a chunk longer than one piece through the script, and resumes from its chunk files", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sr-narrator-long-"));
    try {
      // Longer than the model's context, so the script's own loop renders it as several pieces
      const long = "Књига је написана у Београду, у Новом Саду и у Нишу. ".repeat(9).trim();
      const input = path.join(dir, "input.txt");
      const output = path.join(dir, "ch000.wav");
      const chunksDir = path.join(dir, "chunks");
      await writeFile(input, long, "utf-8");

      const count = spawnSync(python, ["-c", `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from synthesize_sr_tts import select_device, weight_dir
from sr_styletts2.serbian_tts import SerbianTTS
tts = SerbianTTS(model_dir=${JSON.stringify(scriptPath("sr_styletts2"))}, device=select_device(), weights_dir=weight_dir(True))
print(json.dumps(len(tts.phonemize(${JSON.stringify(long)}))))
`], { encoding: "utf-8", env: narratorEnv });
      expect(count.status, count.stderr).toBe(0);
      expect(Number(count.stdout.trim())).toBeGreaterThanOrEqual(2);

      const first = narrate(input, output, chunksDir);
      expect(first[0]).toEqual({ type: "chunks", total: 1 });
      expect(first.at(-1)?.type).toBe("done");
      expect(existsSync(`${output}.partial`)).toBe(false);
      const bytes = await readFile(output);
      const words = await timedWords(chunksDir, 1);
      expect(words.map((w) => w.text + w.after).join("")).toBe(long);
      expect(words.filter((w) => w.endMs > w.startMs).length / words.length).toBeGreaterThanOrEqual(0.85);
      const chunkFile = path.join(chunksDir, "chunk-001.wav");
      const written = (await stat(chunkFile)).mtimeMs;

      // Again on the same chunk files: nothing is rendered a second time — the chunk's file keeps
      // its writing time — and the chapter comes out byte for byte
      const second = narrate(input, output, chunksDir);
      expect(second.filter((e) => e.type === "progress")).toHaveLength(1);
      expect((await stat(chunkFile)).mtimeMs).toBe(written);
      expect(await readFile(output)).toEqual(bytes);
      expect(existsSync(`${output}.partial`)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 300_000);
});
