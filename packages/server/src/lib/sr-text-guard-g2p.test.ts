import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { scriptPath } from "./paths.ts";

const python = `${env.CONDA_ENV_PATH}/python`;

// The vendored G2P needs espeakng-loader and num2words — the main environment's interpreter, the
// way sr-g2p.test.ts runs it. CI's test job points CONDA_ENV_PATH at a stub venv that has neither,
// so the cases skip there instead of failing at collection. No model weights are needed:
// SerbianG2P alone.
const g2pReady = spawnSync(python, ["-c", "import espeakng_loader, num2words"], { encoding: "utf-8" }).status === 0;
if (!g2pReady) {
  console.log("skipping the Serbian text-guard cases against the real phonemiser: the main Python environment (espeakng-loader, num2words) is not built");
}

// One SerbianG2P for the whole file: the guard's read is exactly what the narrator's wraps —
// phonemes and the text the voice will speak, both from the vendored phonemiser.
function guard(input: Record<string, unknown>): Record<string, unknown> {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.prepare_serbian_tts_g2p import SerbianG2P
from sr_styletts2.text_guard import speakable
g2p = SerbianG2P()
calls = []
def read(value):
    calls.append(value)
    return g2p.phonemize_transcript(value, {}), g2p.spoken_text(value)

def refuses(value):
    try:
        read(value)
        return False
    except Exception:
        return True

data = json.load(sys.stdin)
out = {}
out["refuses"] = {text: refuses(text) for text in data["refusing"]}
out["pieces"] = {}
out["spoken"] = {}
out["notice"] = {}
for text in data["refusing"] + data["spokenCases"]:
    pieces, said, notice = speakable(text, read)
    out["pieces"][text] = bool(pieces)
    out["spoken"][text] = said
    out["notice"][text] = notice
before = len(calls)
out["star"] = list(speakable("* * *", read)) + [len(calls) == before]
out["cyrl"] = g2p.phonemize_transcript("Књига је на столу.", {})
out["latn"] = g2p.phonemize_transcript("Knjiga je na stolu.", {})
print(json.dumps(out))
`;
  const run = spawnSync(python, ["-c", program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

describe.skipIf(!g2pReady)("text_guard against the real phonemiser", () => {
  // The describe body runs at collection even when the suite is skipped, so the python call is
  // guarded too — an empty record stands in where the environment is absent and no it() runs.
  const refusing = ["−5 °C.", "½ kg брашна", "¼ шоље", "⅓ литра", "±5 метара", "≈ 5", "a ≠ b", "ß", "5−3"];
  const spokenCases = ["25°C", "2×3", "10÷2", "1½ kg", "№5", "глава Ⅷ", "ﬁlm је добар.", "😀 ауто", "Краљиць"];
  const r = g2pReady
    ? guard({ refusing, spokenCases })
    : ({} as Record<string, unknown>);

  it("is refused by the phonemiser as written, and speaks after the guard", () => {
    for (const text of refusing) {
      expect(r.refuses?.[text as keyof typeof r.refuses], text).toBe(true);
      expect(r.pieces?.[text as keyof typeof r.pieces], text).toBe(true);
    }
  });

  it("names what the guard changed, for each refused string", () => {
    expect(r.notice).toEqual({
      "−5 °C.": "°C/°F spelled out, − → -",
      "½ kg брашна": "½→pola",
      "¼ шоље": "¼→jedna četvrtina",
      "⅓ литра": "⅓→jedna trećina",
      "±5 метара": "±→plus minus",
      "≈ 5": "≈→približno",
      "a ≠ b": "≠→nije jednako",
      "ß": "ß→ss",
      "5−3": "− → minus",
      "25°C": "°C/°F spelled out",
      "2×3": "×→puta",
      "10÷2": "÷→podeljeno",
      "1½ kg": "½→i po",
      "№5": "№→broj",
      "глава Ⅷ": "Ⅷ→VIII",
      "ﬁlm је добар.": "ﬁ→fi",
      "😀 ауто": "😀 dropped",
      "Краљиць": "ь dropped",
    });
  });

  it("speaks the rewritten text the way a Serbian reader would", () => {
    expect(r.spoken).toEqual({
      "−5 °C.": "minus pet stepeni Celzijusa.",
      "½ kg брашна": "pola kg brašna",
      "¼ шоље": "jedna četvrtina šolje",
      "⅓ литра": "jedna trećina litra",
      "±5 метара": "plus minus pet metara",
      "≈ 5": "približno pet",
      "a ≠ b": "a nije jednako b",
      "ß": "ss",
      "5−3": "pet minus tri",
      "25°C": "dvadeset pet stepeni Celzijusa",
      "2×3": "dva puta tri",
      "10÷2": "deset podeljeno dva",
      "1½ kg": "jedan i po kg",
      "№5": "broj pet",
      "глава Ⅷ": "glava VIII",
      "ﬁlm је добар.": "film je dobar.",
      "😀 ауто": "auto",
      "Краљиць": "Kraljic", // no ь, no "meki znak"
    });
  });

  it("never reaches the phonemiser for a chunk without a letter or a digit", () => {
    expect(r.star).toEqual([[], "", "", true]);
  });

  it("still gives both Serbian scripts identical phonemes for a clean sentence", () => {
    expect(r.cyrl).toBe(r.latn);
    expect(r.cyrl).not.toBe("");
  });
});
