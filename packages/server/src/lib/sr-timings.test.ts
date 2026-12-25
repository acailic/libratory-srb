import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { scriptPath } from "./paths.ts";

// timings.py is standard library only, so the system python3 runs it. key_text gets a stub
// transliteration here (one that changes its argument, or the case could not fail) — the real
// latinize() needs espeakng_loader and is asserted in sr-g2p.test.ts, which runs the main
// environment's interpreter.
function timings(): Record<string, unknown> {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.timings import Piece, timed_pieces, to_ipa, key_text
first = Piece(tokens=["<bos>", "k", "ɲ", "<eos>"], durations=[2, 3, 4, 5], samples=14 * 600, start=0)
second = Piece(tokens=["<bos>", "i", "ɡ", "<eos>"], durations=[2, 2, 2, 2], samples=8 * 600, start=14 * 600 + 4800)
drift = Piece(tokens=["<bos>", "a", "<eos>"], durations=[2, 3, 5], samples=10 * 300, start=0)
sloppy = Piece(tokens=["<bos>", "a", "<eos>"], durations=[4, 4, 4], samples=12 * 601, start=14 * 600 + 4800)
over = Piece(tokens=["<bos>", "a", "<eos>"], durations=[4, 4, 4], samples=12 * 601 + 1, start=0)
ragged = Piece(tokens=["<bos>", "a", "b", "c", "<eos>"], durations=[2, 3, 4, 5], samples=14 * 600, start=14 * 600 + 4800)
silent = Piece(tokens=["<bos>", "a", "<eos>"], durations=[0, 0, 0], samples=0, start=0)
print(json.dumps({
    "timed": timed_pieces([first, second]),
    "mixed": timed_pieces([first, sloppy]),
    "key": key_text(["Prva", "druga"], str.lower),
    "ipa": to_ipa("\\ue000j\\ue001"),
    "empty": timed_pieces([drift]),
    "over": timed_pieces([over]),
    "ragged": timed_pieces([first, ragged]),
    "silent": timed_pieces([first, silent]),
    "nothing": timed_pieces([]),
}))
`;
  const run = spawnSync("python3", ["-c", program], { encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

describe("timings.timed_pieces", () => {
  const r = timings();

  it("places every phoneme token at its frames' samples, over the pause between pieces", () => {
    // per_frame = (8400 + 4800) / (14 + 8) = 600 exactly. <bos>/<eos> take frames but no entry.
    expect(r.timed).toEqual([
      ["k", 1200, 3000],
      ["ɲ", 3000, 5400],
      ["i", 14400, 15600],
      ["ɡ", 15600, 16800],
    ]);
  });

  it("decodes the model's private-use phone codes to IPA", () => {
    expect(r.ipa).toBe("aːjoʊ");
  });

  it("measures the frame across the whole chunk, and accepts one a sample off", () => {
    // (8400 + 7212) samples over 26 frames is 600.46: measured per piece, k would start at 1200
    expect(r.mixed).toEqual([
      ["k", 1201, 3002],
      ["ɲ", 3002, 5404],
      ["a", 15602, 18004],
    ]);
  });

  it("gives no timings when the durations do not describe the audio", () => {
    expect(r.empty).toEqual([]);
    expect(r.over).toEqual([]);
    expect(r.nothing).toEqual([]);
  });

  it("gives no timings when a piece's tokens and durations disagree, or it has no frames", () => {
    // zip would stop at the shorter list and every phoneme after it would take its neighbour's time
    expect(r.ragged).toEqual([]);
    expect(r.silent).toEqual([]);
  });

  it("transliterates each written token into the alignment key", () => {
    expect(r.key).toBe("prva druga");
  });
});
