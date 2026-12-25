import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { scriptPath } from "./paths.ts";

// text_guard.py is standard library only, so the system python3 runs it — the phonemiser the
// guard sits in front of is faked, the way phoneme-words.test.ts fakes espeak. The real
// phonemiser answers in sr-text-guard-g2p.test.ts.
function guard(program: string, input: Record<string, unknown>): Record<string, unknown> {
  const header = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.text_guard import protect, split_sentences, speakable
data = json.load(sys.stdin)
`;
  const run = spawnSync("python3", ["-c", header + program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout || "{}") as Record<string, unknown>;
}

function protect(text: string): unknown {
  return guard(`print(json.dumps({"out": protect(data["text"])}))`, { text }).out;
}

describe("text_guard.protect", () => {
  it("knows both Serbian alphabets letter for letter", () => {
    // A letter missing from a set falls through to another rule: the first version of this layer
    // lost š that way, and its rewrite lost s
    const r = guard(
      `import sr_styletts2.text_guard as g
print(json.dumps({"latin": sorted(g.SERBIAN_LATIN), "cyrillic": sorted(g.SERBIAN_CYRILLIC)}))`,
      {},
    );
    expect(r.latin).toEqual([...("abcčćdđefghijklmnoprsštuvzž")].sort());
    expect(r.cyrillic).toEqual([...("абвгдђежзијклљмнњопрстћуфхцчџш")].sort());
  });

  it("leaves clean text of both scripts exactly as it went in", () => {
    const text = "АБВ абв Ѕѕ ABC abc Čč Ćć Dždž Đđ Šš Žž 12,5% € 3 + 4 — крв.";
    expect(protect(text)).toBe(text);
  });

  it("spells out the degree signs one space from the number, and keeps a lone °", () => {
    expect(protect("25°C")).toBe("25 stepeni Celzijusa");
    expect(protect("37 ℃")).toBe("37 stepeni Celzijusa");
    expect(protect("25 °C")).toBe("25 stepeni Celzijusa");
    expect(protect("°C")).toBe("stepeni Celzijusa"); // start of the text: no leading space
    expect(protect("25 °F")).toBe("25 stepeni Farenhajta");
    expect(protect("10℉")).toBe("10 stepeni Farenhajta");
    expect(protect("45°")).toBe("45°"); // a lone ° stays: eSpeak reads it "stepen"
  });

  it("makes the typographic minus the word between digits and the hyphen anywhere else", () => {
    expect(protect("5−3")).toBe("5 minus 3");
    expect(protect("5 − 3")).toBe("5 minus 3");
    expect(protect("−5")).toBe("-5");
  });

  it("turns vulgar fractions into words, with i after a whole number", () => {
    expect(protect("½ kg брашна")).toBe("pola kg брашна");
    expect(protect("1½ kg")).toBe("1 i po kg");
    expect(protect("1 ½ kg")).toBe("1 i po kg");
    expect(protect("2 ¼ шоље")).toBe("2 i jedna četvrtina шоље");
    expect(protect("¾")).toBe("tri četvrtine");
    expect(protect("⅔")).toBe("dve trećine");
    expect(protect("⅓ литра")).toBe("jedna trećina литра");
    expect(protect("⅛⅜⅝⅞")).toBe("jedna osmina tri osmine pet osmina sedam osmina");
    expect(protect("⅕⅖⅗⅘")).toBe("jedna petina dve petine tri petine četiri petine");
    expect(protect("⅙⅚")).toBe("jedna šestina pet šestina");
    expect(protect("⅐⅑⅒")).toBe("jedna sedmina jedna devetina jedna desetina");
    expect(protect("1↉ kg")).toBe("1 kg"); // ↉ has no Serbian words: dropped
  });

  it("reads superscripts as words and subscripts as digits, and drops an exponent on a number", () => {
    expect(protect("25 km²")).toBe("25 km na kvadrat");
    expect(protect("5 m³")).toBe("5 m na kub");
    expect(protect("H₂O")).toBe("H2O");
    expect(protect("x⁴")).toBe("x4");
    expect(protect("10¹")).toBe("10"); // glued to a number it would change the number
  });

  it("undresses numbers dressed as symbols, including the Roman-numeral characters", () => {
    expect(protect("①")).toBe("1");
    expect(protect("⑴")).toBe("(1)");
    expect(protect("⒈")).toBe("1.");
    expect(protect("⑳")).toBe("20");
    expect(protect("⓪")).toBe("0");
    expect(protect("Ⅷ")).toBe("VIII");
    expect(protect("ⅷ")).toBe("VIII");
    expect(protect("глава Ⅷ")).toBe("глава VIII");
  });

  it("says the signs a Serbian reader names aloud", () => {
    expect(protect("2×3")).toBe("2 puta 3");
    expect(protect("2 × 3")).toBe("2 puta 3");
    expect(protect("№5")).toBe("broj 5");
    expect(protect("±5 метара")).toBe("plus minus 5 метара");
    expect(protect("§ 4")).toBe("paragraf 4");
    expect(protect("© 2024")).toBe("autorska prava 2024");
    expect(protect("≈ 5")).toBe("približno 5");
    expect(protect("a ≠ b")).toBe("a nije jednako b");
    expect(protect("a ≤ b")).toBe("a manje ili jednako b");
    expect(protect("a ≥ b")).toBe("a veće ili jednako b");
  });

  it("maps Cyrillic letters outside the alphabet by sound, keeping case, and drops the signs", () => {
    expect(protect("Щука Ёлка")).toBe("Штука Јолка");
    expect(protect("Краљиць")).toBe("Краљиц"); // ь joins ъ as nothing
    expect(protect("трудъ")).toBe("труд");
  });

  it("gives Latin letters their nearest Serbian spelling, then their bare base letter", () => {
    expect(protect("Øßæðþłǈŋħ")).toBe("OssaedtlLjnh");
    expect(protect("Wolfgang Gödel i François")).toBe("Wolfgang Godel i Francois");
    expect(protect("Österreich")).toBe("Osterreich");
    expect(protect("ǿ")).toBe("o"); // as many passes as it takes: ø then the spelling table
    expect(protect("ǽ")).toBe("ae");
    expect(protect("ﬁlm")).toBe("film");
    expect(protect("oﬃce")).toBe("office");
    expect(protect("Ω")).toBe("Ω"); // outside every table after the strip: the phonemiser decides
    expect(protect("中文")).toBe("中文");
    expect(protect("Wolfgang Quxley")).toBe("Wolfgang Quxley"); // q w x y stay
  });

  it("keeps what the number normaliser reads, and drops the rest", () => {
    expect(protect("Возња — крв.")).toBe("Возња — крв."); // punctuation, — included
    expect(protect("Возња🚗")).toBe("Возња"); // emoji
    expect(protect("™®♥★✓•▪")).toBe(""); // symbols with no Serbian word
    expect(protect("a\ue000b")).toBe("ab"); // private use
    expect(protect("l̩")).toBe("l"); // a combining mark
    expect(protect("ку\u00adћа")).toBe("кућа"); // the soft hyphen, a format character
    expect(protect("а\u200bб")).toBe("аб"); // zero-width space
    expect(protect("\ufeffа")).toBe("а"); // byte-order mark
    expect(protect("а\u202eб")).toBe("аб"); // bidi control
    expect(protect("∞√→")).toBe(""); // maths symbols that are not a word here
  });

  it("collapses whitespace runs into one space with none at either end", () => {
    expect(protect("a\nb")).toBe("a b"); // control whitespace is still whitespace
    expect(protect("  Здраво   свете  ")).toBe("Здраво свете");
  });
});

describe("text_guard.speakable", () => {
  it("hands the phonemiser the rewritten text even when it would accept the original", () => {
    const r = guard(`
seen = []
def fixed(value):
    seen.append(value)
    return ["p1", "p2"], value
pieces, spoken, rewritten = speakable(data["text"], fixed)
print(json.dumps({"got": seen, "pieces": pieces, "spoken": spoken, "rewritten": rewritten}))
`, { text: "Høns. Calu." });
    expect(r.got).toEqual(["Hons. Calu."]); // as-written is never preferred: the rewrite runs first
    expect(r.pieces).toEqual(["p1", "p2"]);
    expect(r.spoken).toBe("Hons. Calu.");
    expect(r.rewritten).toBe("ø→o");
  });

  it("returns a clean chunk with an empty notice", () => {
    const text = "АБВ абв Ѕѕ 12,5% € 3 + 4 — крв.";
    const r = guard(`
def fixed(value):
    return ["p"], value
pieces, spoken, rewritten = speakable(data["text"], fixed)
print(json.dumps({"rewritten": rewritten, "spoken": spoken}))
`, { text });
    expect(r.rewritten).toBe("");
    expect(r.spoken).toBe(text);
  });

  it("says nothing for a chunk without a letter or a digit, and never reaches the phonemiser", () => {
    const r = guard(`
def never(value):
    raise AssertionError("read must not be called")
a = speakable("* * *", never)
b = speakable("😀😀", never)
print(json.dumps({"star": a, "emoji": b}))
`, {});
    expect(r.star).toEqual([[], "", ""]); // a scene break is silence, not a failed chapter
    expect(r.emoji).toEqual([[], "", "😀 dropped"]);
  });

  it("reports what changed, in the notice's order", () => {
    const notice = (text: string) =>
      guard(`
def fixed(value):
    return ["p"], value
pieces, spoken, rewritten = speakable(data["text"], fixed)
print(json.dumps({"rewritten": rewritten}))
`, { text }).rewritten;
    expect(notice("−5 °C.")).toBe("°C/°F spelled out, − → -");
    expect(notice("25°C, ½ kg")).toBe("°C/°F spelled out, ½→pola");
    expect(notice("😀 ауто")).toBe("😀 dropped");
    expect(notice("ﬁlm је добар.")).toBe("ﬁ→fi");
    expect(notice("2×3")).toBe("×→puta");
    expect(notice("25 km²")).toBe("²→na kvadrat");
    expect(notice("ку\u00adћа")).toBe("SOFT HYPHEN dropped"); // a character that does not print is named
    expect(notice("1½ kg")).toBe("½→i po");
    expect(notice("2 ¼ шоље")).toBe("¼→i jedna četvrtina");
    expect(notice("ⅷ")).toBe("ⅷ→VIII");
    expect(notice("⑴")).toBe("⑴→(1)");
    expect(notice("10¹")).toBe("¹ dropped");
    expect(notice("5−3")).toBe("− → minus");
    expect(notice("Нешта чисто.")).toBe("");
  });

  it("fails naming the first sentence that still cannot be spoken, as written", () => {
    const r = guard(`
def never(value):
    raise ValueError("Unhandled eSpeak phone 'ç'")
try:
    speakable(data["text"], never)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"named": type(exc).__name__, "message": str(exc), "sentence": exc.sentence,
                      "position": exc.position, "total": exc.total, "reason": exc.reason, "more": exc.more}))
`, { text: "Høns. Çalu. Zèbre." });
    expect(r.named).toBe("Unspeakable");
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 3: “Høns.” (ValueError: Unhandled eSpeak phone 'ç'); 2 more sentences in this chunk fail too",
    );
    expect(r.sentence).toBe("Høns."); // as written — the reader has to find it in the book
    expect(r.position).toBe(1);
    expect(r.total).toBe(3);
    expect(r.reason).toBe("ValueError: Unhandled eSpeak phone 'ç'");
    expect(r.more).toBe(2);
  });

  it("counts the other failures: two failing of three name the first with more 1", () => {
    const r = guard(`
def partly(value):
    if "C" in value or "Z" in value:
        raise ValueError("Unhandled eSpeak phone 'ç'")
    return ["p"], value
try:
    speakable(data["text"], partly)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc), "position": exc.position, "more": exc.more}))
`, { text: "Høns. Çalu. Zèbre." });
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 2 of 3: “Çalu.” (ValueError: Unhandled eSpeak phone 'ç'); 1 more sentence in this chunk fails too",
    );
    expect(r.position).toBe(2);
    expect(r.more).toBe(1);
  });

  it("names the whole chunk when no single sentence reproduces the failure", () => {
    // The fake reads each sentence and refuses only the chunk as a whole: no sentence has more
    // than ten characters, the chunk has twelve
    const r = guard(`
def paradox(value):
    if len(value) > 10:
        raise RuntimeError("espeak refused the whole chunk")
    return ["p"], value
try:
    speakable(data["text"], paradox)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc)}))
`, { text: "Prva. Druga." });
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 1: “Prva. Druga.” (RuntimeError: espeak refused the whole chunk)",
    );
  });
});

describe("text_guard.split_sentences", () => {
  it("cuts after the terminator; the space after it belongs to the next sentence", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("Прва. Друга! Трећа? Четврта")).toEqual(["Прва.", " Друга!", " Трећа?", " Четврта"]);
    expect(split("Prva rečenica. Druga rečenica!")).toEqual(["Prva rečenica.", " Druga rečenica!"]);
  });

  it("runs a full stop on after a number or an abbreviation, and never splits 3.14", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("1876. године. Затим")).toEqual(["1876. године.", " Затим"]);
    expect(split("нпр. ово. Оно.")).toEqual(["нпр. ово.", " Оно."]);
    expect(split("3.14")).toEqual(["3.14"]);
    expect(split("стр. 10–12")).toEqual(["стр. 10–12"]);
    // A sentence may open with a digit, as an abbreviation may be followed by one; without a list of
    // abbreviations the two cannot be told apart, so the cut is not made and the count stays low
    expect(split("Он дође. 3 дана касније.")).toEqual(["Он дође. 3 дана касније."]);
  });

  it("keeps closing quotes and brackets with the terminator", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("„Не знам.“ Он")).toEqual(["„Не знам.“", " Он"]);
    expect(split("Не знам… Он")).toEqual(["Не знам…", " Он"]);
    // A terminator glued to what follows separates nothing
    expect(split("Не знам…Он иде.")).toEqual(["Не знам…Он иде."]);
  });

  it("gives [text] without a terminator or on punctuation only, and [] on whitespace only", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("Здраво свете")).toEqual(["Здраво свете"]);
    expect(split("   ")).toEqual([]);
    expect(split("—")).toEqual(["—"]);
    expect(split("...")).toEqual(["..."]);
  });
});
