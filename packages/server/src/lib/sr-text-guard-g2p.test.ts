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

interface HazardOutcome {
  refused: boolean;
  spokenAsWritten: string | null;
  phonesAsWritten: string | null;
  spoken: string | null;
  pieces: boolean;
  error: string | null;
}

// One interface for the whole program's output — the pieces are the phonemiser's phones string
// where read answered and [] where speakable returned silence.
interface GuardRun {
  refuses: Record<string, boolean>;
  pieces: Record<string, boolean>;
  spoken: Record<string, string>;
  notice: Record<string, string>;
  star: [string[], string, string, boolean];
  bothScripts: [[string, string, string], [string, string, string]];
  hazards: Record<string, HazardOutcome>;
  reference: Record<string, string>;
}

// One SerbianG2P for the whole file: the guard's read is exactly what the narrator's wraps —
// phonemes and the text the voice will speak, both from the vendored phonemiser.
function guard(input: { refusing: string[]; spokenCases: string[]; hazards: string[] }): GuardRun {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.prepare_serbian_tts_g2p import SerbianG2P
from sr_styletts2.text_guard import speakable
from sr_styletts2.timings import to_ipa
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
# Both scripts through speakable — a corruption of clean text in the rewrite fails here.
out["bothScripts"] = [
    list(speakable("Књига је на столу.", read)),
    list(speakable("Knjiga je na stolu.", read)),
]
# The measured hazards: what the phonemiser does with the text as written — the text it speaks
# and its phones — and what the guard makes of it. The reference phones are the clean readings
# the as-written ones are judged against ("10" alone, the word alone, Div, Dživ, kuća, ku ća).
out["reference"] = {
    text: to_ipa(g2p.phonemize_transcript(text, {}))
    for text in ["10", "године", "Div", "Dživ", "kuća", "ku ća"]
}
out["hazards"] = {}
for text in data["hazards"]:
    entry = {"refused": refuses(text), "spokenAsWritten": None, "phonesAsWritten": None,
             "spoken": None, "pieces": False, "error": None}
    try:
        entry["spokenAsWritten"] = g2p.spoken_text(text)
        entry["phonesAsWritten"] = to_ipa(g2p.phonemize_transcript(text, {}))
    except Exception:
        pass
    try:
        pieces, said, notice = speakable(text, read)
        entry["spoken"] = said
        entry["pieces"] = bool(pieces)
    except Exception as exc:
        entry["error"] = f"{type(exc).__name__}: {exc}"
    out["hazards"][text] = entry
print(json.dumps(out))
`;
  const run = spawnSync(python, ["-c", program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as GuardRun;
}

describe.skipIf(!g2pReady)("text_guard against the real phonemiser", () => {
  // The describe body runs at collection even when the suite is skipped, so the python call is
  // guarded too — an empty record stands in where the environment is absent and no it() runs.
  const refusing = ["−5 °C.", "½ kg брашна", "¼ шоље", "⅓ литра", "±5 метара", "≈ 5", "a ≠ b", "ß", "5−3"];
  const spokenCases = ["25°C", "2×3", "10÷2", "1½ kg", "№5", "глава Ⅷ", "ﬁlm је добар.", "😀 ауто", "Краљиць"];
  const hazards = ["donʼt", "10⁻³", "٣ године", "Ǳив", "Na⁺", "ку\u00ad\nћа", "ку\u00ad ћа"];
  const r: GuardRun = g2pReady
    ? guard({ refusing, spokenCases, hazards })
    : {
        refuses: {},
        pieces: {},
        spoken: {},
        notice: {},
        star: [[], "", "", true],
        bothScripts: [["", "", ""], ["", "", ""]],
        hazards: {},
        reference: {},
      };

  it("is refused by the phonemiser as written, and speaks after the guard", () => {
    for (const text of refusing) {
      expect(r.refuses[text], text).toBe(true);
      expect(r.pieces[text], text).toBe(true);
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
    const [cyrl, latn] = r.bothScripts;
    expect(cyrl[0], "the pieces").toEqual(latn[0]);
    expect(cyrl[0].length, "the pieces are not empty").toBeGreaterThan(0);
    expect(cyrl[2], "the Cyrillic notice").toBe("");
    expect(latn[2], "the Latin notice").toBe("");
  });

  it("fixes the measured hazards: refused, silent or letter-named as written, spoken after the guard", () => {
    const h = r.hazards;
    expect(h["donʼt"]?.refused, "the typographic apostrophe is refused as written").toBe(true);
    expect(h["donʼt"]?.spoken, "an apostrophe after the guard").toBe("don't");
    // The exponent is silent as written: the same spoken text and the same phones as "10" alone
    expect(h["10⁻³"]?.spokenAsWritten, "the exponent as written reads the number alone").toBe("deset⁻³");
    expect(h["10⁻³"]?.phonesAsWritten, "the exponent adds no phone as written").toBe(r.reference?.["10"]);
    expect(r.reference?.["10"], "the number alone, in phones").toBe("dˈɛsɛt");
    expect(h["10⁻³"]?.spoken, "a signed exponent after the guard").toBe("deset na minus tri");
    // The Arabic digit is silent as written: the same spoken text and the same phones as the word alone
    expect(h["٣ године"]?.spokenAsWritten, "the digit is silent as written").toBe("٣ godine");
    expect(h["٣ године"]?.phonesAsWritten, "the digit adds no phone as written").toBe(r.reference?.["године"]);
    expect(r.reference?.["године"], "године alone, in phones").toBe("ɡˈodɪnɛ");
    expect(h["٣ године"]?.spoken, "an Arabic digit after the guard").toBe("tri godine");
    // The digraph loses its ž as written: read "Div", not the letter names its form DZ gives
    expect(h["Ǳив"]?.spokenAsWritten, "the digraph as written is read Div").toBe("Ǳiv");
    expect(h["Ǳив"]?.phonesAsWritten, "the digraph loses its ž as written").toBe(r.reference?.["Div"]);
    expect(r.reference?.["Div"], "Div, in phones").toBe("dˈiv");
    expect(h["Ǳив"]?.phonesAsWritten, "and is not the letter names").not.toBe(r.reference?.["Dživ"]);
    expect(h["Ǳив"]?.spoken, "the Serbian digraph after the guard").toBe("Dživ");
    expect(h["Na⁺"]?.refused, "eSpeak reads the sign as written").toBe(false);
    expect(h["Na⁺"]?.spokenAsWritten, "the sign is read as written").toBe("Na⁺");
    expect(h["Na⁺"]?.spoken, "a sign word after the guard").toBe("Na plus");
    // The split word in both forms the page and the server produce: as written the soft hyphen is
    // a word of its own with the phones of "ku ća", and the guard joins either into the one word
    for (const form of ["ку\u00ad\nћа", "ку\u00ad ћа"]) {
      const split = h[form];
      expect(split?.spokenAsWritten, `${form}: two words as written`).toBe("ku\u00ad ća");
      expect(split?.phonesAsWritten, `${form}: two words as written, in phones`).toBe(r.reference?.["ku ća"]);
      expect(split?.phonesAsWritten, `${form}: and not the one word`).not.toBe(r.reference?.["kuća"]);
      expect(split?.spoken, `${form}: a split word after the guard`).toBe("kuća");
    }
    expect(r.reference?.["ku ća"], "ku ća, in phones").toBe("kˈu ʨˈa");
  });
});
