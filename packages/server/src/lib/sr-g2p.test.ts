import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { scriptPath } from "./paths.ts";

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
