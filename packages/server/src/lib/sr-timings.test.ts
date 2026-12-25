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
from sr_styletts2.timings import Piece, page_words, timed_pieces, to_ipa, key_text
def word(start, end):
    return {"text": "x", "after": " ", "startMs": start, "endMs": end}


def page_words_fails():
    try:
        page_words(["a", "b"], [("a", [0]), ("b", [1])], [word(0, 1)])
    except Exception as exc:
        return f"{type(exc).__name__}: {exc}"
    return "no error"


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
    "page": page_words(
        ["Imao", "je", "1½", "kg", "šećera."],
        [("Imao", [0]), ("je", [1]), ("1", [2]), ("i", [2]), ("po", [2]), ("kg", [3]), ("šećera.", [4])],
        [word(0, 100), word(200, 250), word(350, 400), word(450, 500), word(550, 750), word(850, 950), word(1050, 1200)],
    ),
    "dropped": page_words(
        ["Реч", "ь", "и", "ß."],
        [("Реч", [0]), ("и", [2]), ("ss.", [3])],
        [word(0, 500), word(600, 700), word(800, 1500)],
    ),
    "joined": page_words(["ку\u00ad", "ћа"], [("кућа", [0, 1])], [word(0, 900)]),
    "unplaced": page_words(["a", "—", "b"], [("a", [0]), ("na", [1]), ("b", [2])], [word(0, 300), word(300, 300), word(400, 900)]),
    "mismatch": str(page_words_fails()),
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

describe("timings.page_words", () => {
  const r = timings();

  it("gives each written token the time of every rewritten word made from it", () => {
    // "1½" was read as "jedan i po": its word runs from the first to the last of the three
    expect(r.page).toEqual([
      { text: "Imao", after: " ", startMs: 0, endMs: 100 },
      { text: "je", after: " ", startMs: 200, endMs: 250 },
      { text: "1½", after: " ", startMs: 350, endMs: 750 },
      { text: "kg", after: " ", startMs: 850, endMs: 950 },
      { text: "šećera.", after: "", startMs: 1050, endMs: 1200 },
    ]);
  });

  it("lets a token the rewrite dropped whole sit at the end of the one before, taking no time", () => {
    // ь reached no word — and counts against nothing, because the aligner never saw it
    expect(r.dropped).toEqual([
      { text: "Реч", after: " ", startMs: 0, endMs: 500 },
      { text: "ь", after: " ", startMs: 500, endMs: 500 },
      { text: "и", after: " ", startMs: 600, endMs: 700 },
      { text: "ß.", after: "", startMs: 800, endMs: 1500 },
    ]);
  });

  it("gives both halves of a word the rewrite joined the one word's time", () => {
    // The rewrite's join is no longer a line-end curiosity: the chunker collapses the line end to
    // one space, so "ку\u00ad ћа" — the form the server delivers — is one rewritten word made
    // from the page's two tokens, and each takes the whole of it
    expect(r.joined).toEqual([
      { text: "ку\u00ad", after: " ", startMs: 0, endMs: 900 },
      { text: "ћа", after: "", startMs: 0, endMs: 900 },
    ]);
  });

  it("keeps an unplaced rewritten word where the aligner put it", () => {
    expect(r.unplaced).toEqual([
      { text: "a", after: " ", startMs: 0, endMs: 300 },
      { text: "—", after: " ", startMs: 300, endMs: 300 },
      { text: "b", after: "", startMs: 400, endMs: 900 },
    ]);
  });

  it("refuses rewritten tokens and aligned words that do not line up", () => {
    expect(r.mismatch).toBe("ValueError: 2 rewritten tokens for 1 aligned words");
  });
});
