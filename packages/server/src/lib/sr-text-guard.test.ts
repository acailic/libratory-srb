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
from sr_styletts2.text_guard import protect, rewrite_tokens, split_sentences, speakable
data = json.load(sys.stdin)
`;
  const run = spawnSync("python3", ["-c", header + program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout || "{}") as Record<string, unknown>;
}

function protect(text: string): unknown {
  return guard(`print(json.dumps({"out": protect(data["text"])}))`, { text }).out;
}

// The property case's record, checked by a small guard instead of a cast.
interface PropertyEntry {
  tokens: [string, number[]][];
  joined: string;
  protect: string;
}

function isPropertyRecord(value: unknown): value is Record<string, PropertyEntry> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((entry) => {
    if (typeof entry !== "object" || entry === null) return false;
    const record = entry as { tokens?: unknown; joined?: unknown; protect?: unknown };
    if (typeof record.joined !== "string" || typeof record.protect !== "string" || !Array.isArray(record.tokens)) {
      return false;
    }
    return record.tokens.every((pair) => {
      if (!Array.isArray(pair) || pair.length !== 2) return false;
      const [token, sources] = pair;
      return (
        typeof token === "string" &&
        Array.isArray(sources) &&
        sources.every((index) => typeof index === "number")
      );
    });
  });
}

// The contract's invariants over one rewritten text: every source index inside the text's own
// words, every sources list ascending without duplicates, no token empty or holding whitespace.
function invariantProblems(text: string, tokens: [string, number[]][]): string[] {
  const problems: string[] = [];
  // text.split() as Python splits it: on whitespace runs, none at the ends — JS's bare split()
  // returns the whole string, so the words come out of a trimmed whitespace split
  const trimmed = text.trim();
  const words = trimmed === "" ? 0 : trimmed.split(/\s+/).length;
  for (const [token, sources] of tokens) {
    if (token === "") problems.push("empty token");
    if (/\s/.test(token)) problems.push(`token with whitespace: ${JSON.stringify(token)}`);
    let previous = -1;
    for (const index of sources) {
      if (!Number.isInteger(index) || index < 0 || index >= words) {
        problems.push(`source ${index} outside 0..${words - 1}`);
      } else if (index <= previous) {
        problems.push(`sources not ascending: ${previous} then ${index}`);
      }
      previous = index;
    }
  }
  return problems;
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
    expect(protect("−5 − 3")).toBe("-5 minus 3"); // both uses in one chunk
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

  it("reads a superscript exponent as its words and a subscript as its digit", () => {
    expect(protect("25 km²")).toBe("25 km na kvadrat");
    expect(protect("5 m³")).toBe("5 m na kub");
    expect(protect("H₂O")).toBe("H2O");
    expect(protect("x⁴")).toBe("x na 4"); // an exponent on a name reads as one too
    expect(protect("10¹")).toBe("10 na 1"); // glued to a number it is an exponent, not a changed number
  });

  it("drops a superscript footnote marker after three letters, and page furniture anywhere else", () => {
    expect(protect("књизи¹")).toBe("књизи"); // eSpeak would read "knjizi jedan"
    expect(protect("књизи² и ³")).toBe("књизи и");
    expect(protect("м²")).toBe("м na kvadrat"); // one or two letters: a quantity, not a footnote
    expect(protect("см²")).toBe("см na kvadrat");
    expect(protect("10²")).toBe("10 na kvadrat");
    expect(protect("10⁴")).toBe("10 na 4");
    expect(protect("x¹²")).toBe("x na 12");
    expect(protect("(x+1)²")).toBe("(x+1) na kvadrat"); // after a closing bracket
    expect(protect("²")).toBe("");
    expect(protect("10⁻³")).toBe("10 na minus 3"); // ⁻ directly before the digits is the sign
    expect(protect("Cl⁻")).toBe("Cl minus"); // without digits it is a sign word
    expect(protect("Na⁺")).toBe("Na plus");
    expect(protect("мол⁻¹")).toBe("мол na minus 1"); // a signed run is never a footnote marker
    expect(protect("min⁻¹")).toBe("min na minus 1"); // mol⁻¹ and min⁻¹ keep their "per"
    expect(protect("sin²x")).toBe("sin na kvadrat x"); // a run before a letter is a square, not a footnote
    expect(protect("cos²α")).toBe("cos na kvadrat α"); // α stays: the phonemiser reads it "alfa"
    expect(protect("књизи²")).toBe("књизи"); // nothing lettered follows: still a footnote marker
    expect(protect("књизи² је")).toBe("књизи је");
    expect(protect("2024²")).toBe("2024 na kvadrat"); // after a digit it stays an exponent
    expect(protect("H₂O")).toBe("H2O"); // subscripts unchanged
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

  it("drops a numeral character with no plain Roman-numeral form", () => {
    expect(protect("ↀ")).toBe(""); // ↀ does not decompose: the phonemiser reads it as code-point digits
    expect(protect("ↅ 5")).toBe("5");
  });

  it("joins a word the typesetter split across a line end or the space the server's chunker left", () => {
    expect(protect("ку\u00ad\nћа")).toBe("кућа");
    expect(protect("Schwei\u00ad \n  draht")).toBe("Schweidraht");
    expect(protect("ку\u00ad\n\nћа")).toBe("ку ћа"); // a blank line is a break, not a split word
    expect(protect("ку\u00ad ћа")).toBe("кућа"); // the chunker collapses a line end to one space
    expect(protect("Schwei\u00ad draht")).toBe("Schweidraht"); // the space form joins too
    expect(protect("ку\u00ad\tћа")).toBe("кућа"); // a tab the chunker would have collapsed as well
    expect(protect("ку\u00ad\r\nћа")).toBe("кућа"); // a CRLF line end is one line end
    expect(protect("Schwei\u00addraht")).toBe("Schweidraht"); // no whitespace: joined all the same
    // Edges the pattern's empty match makes worth naming: a join needs a letter after the gap
    expect(protect("ку\u00ad")).toBe("ку"); // the hyphen ends the text
    expect(protect("ку\u00ad   ")).toBe("ку"); // whitespace, then the end of the text
    expect(protect("ку\u00ad 5")).toBe("ку 5"); // a digit after it is no second half
    expect(protect("ку\u00ad\r\n\r\nћа")).toBe("ку ћа"); // a CRLF blank line
    expect(protect("ку\u00ad\n   \nћа")).toBe("ку ћа"); // a blank line holding spaces
  });

  it("turns a digit outside ASCII into its value", () => {
    expect(protect("٣ ٥ година")).toBe("3 5 година");
    expect(protect("１２")).toBe("12");
  });

  it("reads the modifier letters that are apostrophes and drops the rest", () => {
    expect(protect("donʼt")).toBe("don't"); // U+02BC: the phonemiser refuses it as written
    expect(protect("Hawaiʻi")).toBe("Hawai'i"); // the ʻokina
    expect(protect("dʹ ʺ ˊ ˆ ˇ")).toBe("d"); // read as code-point digits, or refused like ˈ ˌ ː
    expect(protect("xⁿy")).toBe("xny"); // a modifier letter with a plain letter under it stays
  });

  it("keeps case through the mappings it gained", () => {
    // An uppercase letter only its lowercase tables is capitalised like the Cyrillic branch
    // does; the key is pinned inside the case and removed again.
    const r = guard(
      `import sr_styletts2.text_guard as g
g.LATIN_BY_SPELLING["å"] = "aa"
out = g.protect("Åland")
del g.LATIN_BY_SPELLING["å"]
print(json.dumps({"out": out}))`,
      {},
    );
    expect(r.out).toBe("Aaland");
    // Both digraph blocks: U+01C4–U+01C6 and the one Serbian and Croatian typography uses,
    // U+01F1–U+01F3 — U+01F1 took the compatibility path and came out "DZ", letter names
    expect(protect("Ǳив џ")).toBe("Džив џ");
    expect(protect("dioǳ")).toBe("diodž");
    // ß never begins a word, so a capital ẞ appears only in a word written in capitals
    expect(protect("STRAẞE")).toBe("STRASSE");
    expect(protect("Straẞe")).toBe("Strasse");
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
    expect(protect("5⁼3")).toBe("5 jednako 3"); // ⁼, like ⁺ and ⁻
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
    expect(protect("a\r\nb")).toBe("a b");
    expect(protect("  Здраво   свете  ")).toBe("Здраво свете");
    expect(protect("")).toBe("");
    expect(protect("  \t\n")).toBe("");
  });
});

describe("text_guard.rewrite_tokens", () => {
  const tokens = (text: string): unknown =>
    guard(`print(json.dumps({"out": rewrite_tokens(data["text"])}))`, { text }).out;

  it("says where every token of the protected text came from", () => {
    expect(tokens("Било је 25°C у подне.")).toEqual([
      ["Било", [0]],
      ["је", [1]],
      ["25", [2]],
      ["stepeni", [2]],
      ["Celzijusa", [2]],
      ["у", [3]],
      ["подне.", [4]],
    ]);
    expect(tokens("Imao je 1½ kg šećera.")).toEqual([
      ["Imao", [0]],
      ["je", [1]],
      ["1", [2]],
      ["i", [2]],
      ["po", [2]],
      ["kg", [3]],
      ["šećera.", [4]],
    ]);
    expect(tokens("😀 ауто")).toEqual([["ауто", [1]]]); // a dropped token is in no list
    // A match spanning two written tokens gives both to every piece, so page_words' joined-halves
    // rule gives each written token the whole of it
    expect(tokens("25 ° C")).toEqual([
      ["25", [0]],
      ["stepeni", [1, 2]],
      ["Celzijusa", [1, 2]],
    ]);
    expect(tokens("25°C")).toEqual([["25", [0]], ["stepeni", [0]], ["Celzijusa", [0]]]); // glued: one owner
    expect(tokens("ку\u00ad\nћа")).toEqual([["кућа", [0, 1]]]); // C5 joins the two halves
    // The form the server delivers — the chunker collapsed the line end to one space — joins too:
    // one rewritten token from two written ones
    expect(tokens("ку\u00ad ћа")).toEqual([["кућа", [0, 1]]]);
    expect(tokens("Књига  је\nна столу.")).toEqual([
      ["Књига", [0]],
      ["је", [1]],
      ["на", [2]],
      ["столу.", [3]],
    ]);
    expect(tokens("°C")).toEqual([["stepeni", [0]], ["Celzijusa", [0]]]);
    expect(tokens("😀😀")).toEqual([]); // everything dropped
    // * is punctuation the pass-through keeps: the chunk's silence is speakable's letter and
    // digit check, not the rewrite's
    expect(tokens("* * *")).toEqual([["*", [0]], ["*", [1]], ["*", [2]]]);
  });

  it("gives no tokens for empty and whitespace-only text", () => {
    expect(tokens("")).toEqual([]);
    expect(tokens("  \t\n")).toEqual([]);
  });

  it("protect is exactly the join of the tokens, and every token honours the contract, over the file's other inputs", () => {
    const texts = [
      "АБВ абв Ѕѕ ABC abc Čč Ćć Dždž Đđ Šš Žž 12,5% € 3 + 4 — крв.",
      "−5 − 3",
      "5−3",
      "25°C",
      "1½ kg",
      "1 ½ kg",
      "¾",
      "ↅ 5",
      "глава Ⅷ",
      "⒈",
      "м²",
      "књизи² и ³",
      "10⁻³",
      "Cl⁻",
      "Na⁺",
      "H₂O",
      "donʼt",
      "Hawaiʻi",
      "dʹ ʺ ˊ ˆ ˇ",
      "xⁿy",
      "Ǳив џ",
      "STRAẞE",
      "Straẞe",
      "ку\u00adћа",
      "ку\u00ad\nћа",
      "ку\u00ad\n\nћа",
      "ку\u00ad ћа",
      "Schwei\u00ad \n  draht",
      "Schwei\u00ad draht",
      "٣ ٥ година",
      "１２",
      "Øßæðþłǈŋħ",
      "Ω",
      "中文",
      "😀 ауто",
      "* * *",
      "™®♥★✓•▪",
      "a\ue000b",
      "l̩",
      "а\u200bб",
      "\ufeffа",
      "а\u202eб",
      "∞√→",
      "a\nb",
      "  Здраво   свете  ",
      "[Прво.] Друго.",
      "„Не знам.“ Он",
      "Прво. ½ л. Ставка ⒈ Друго.",
    ];
    const r = guard(
      `out = {}
for text in data["texts"]:
    tokens = rewrite_tokens(text)
    out[text] = {"tokens": tokens, "joined": " ".join(t for t, _ in tokens), "protect": protect(text)}
print(json.dumps(out))`,
      { texts },
    );
    if (!isPropertyRecord(r)) throw new Error("the guard's record does not have the expected shape");
    for (const [text, entry] of Object.entries(r)) {
      expect(entry.joined, text).toBe(entry.protect);
      expect(invariantProblems(text, entry.tokens), text).toEqual([]);
    }
  });

  it("the invariant helper reports a hand-made broken structure", () => {
    expect(invariantProblems("Здраво свете", [["Здраво", [0]], ["свете", [1]]])).toEqual([]);
    expect(invariantProblems("Здраво свете", [["Здраво", [2]]])).toEqual([
      "source 2 outside 0..1",
    ]);
    expect(invariantProblems("Здраво свете", [["Здраво", [1, 0]]])).toEqual([
      "sources not ascending: 1 then 0",
    ]);
    expect(invariantProblems("Здраво свете", [["", [0]]])).toEqual(["empty token"]);
    expect(invariantProblems("Здраво свете", [["Здраво свете", [0]]])).toEqual([
      'token with whitespace: "Здраво свете"',
    ]);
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
    expect(notice("књизи¹")).toBe("¹ dropped");
    expect(notice("књизи² и ³")).toBe("² dropped, ³ dropped");
    expect(notice("10⁴")).toBe("⁴→na 4");
    expect(notice("10⁻³")).toBe("⁻→na minus, ³→3");
    expect(notice("мол⁻¹")).toBe("⁻→na minus, ¹→1");
    expect(notice("sin²x")).toBe("²→na kvadrat");
    expect(notice("cos²α")).toBe("²→na kvadrat");
    // Two runs share a key and both speak, merged by code point, equal keys in occurrence order
    expect(notice("књизи² је м²")).toBe("² dropped, ²→na kvadrat");
    expect(notice("м² је књизи²")).toBe("²→na kvadrat, ² dropped");
    expect(notice("Cl⁻ и 10⁻³")).toBe("⁻→minus, ⁻→na minus, ³→3");
    expect(notice("10⁻³ и Cl⁻")).toBe("⁻→na minus, ³→3, ⁻→minus");
    // The same change twice is said once, as every other change is
    expect(notice("м² и км²")).toBe("²→na kvadrat");
    expect(notice("¹ и ¹")).toBe("¹ dropped");
    expect(notice("(²")).toBe("² dropped");
    expect(notice("ку\u00adћа")).toBe("SOFT HYPHEN dropped"); // a character that does not print is named
    expect(notice("ку\u00ad\nћа")).toBe("SOFT HYPHEN dropped"); // the join is named too
    expect(notice("ку\u00ad\r\nћа")).toBe("SOFT HYPHEN dropped"); // the CRLF join names the hyphen, like the LF one
    expect(notice("ку\u00ad ћа")).toBe("SOFT HYPHEN dropped"); // the space join names it as well
    expect(notice("5⁼3")).toBe("⁼→jednako");
    expect(notice("1½ kg")).toBe("½→i po");
    expect(notice("2 ¼ шоље")).toBe("¼→i jedna četvrtina");
    // The same character with different words is two changes, in occurrence order
    expect(notice("½ л и 1½ л")).toBe("½→pola, ½→i po");
    expect(notice("1½ л и ½ л")).toBe("½→i po, ½→pola");
    expect(notice("½ л и ½ л")).toBe("½→pola"); // the same change twice is still said once
    expect(notice("ⅷ")).toBe("ⅷ→VIII");
    expect(notice("⑴")).toBe("⑴→(1)");
    expect(notice("ↀ")).toBe("ↀ dropped");
    expect(notice("٣ ٥")).toBe("٣→3, ٥→5");
    expect(notice("donʼt")).toBe("ʼ→'");
    expect(notice("dʹ ʺ ˊ ˆ ˇ")).toBe("ʹ dropped, ʺ dropped, ˆ dropped, ˇ dropped, ˊ dropped");
    expect(notice("Ǳив")).toBe("Ǳ→Dž");
    expect(notice("STRAẞE")).toBe("ẞ→SS");
    // The one letter that maps by its neighbours: both of its forms are said, in occurrence order
    expect(notice("STRAẞE i Straẞe")).toBe("ẞ→SS, ẞ→ss");
    expect(notice("Straẞe i STRAẞE")).toBe("ẞ→ss, ẞ→SS");
    expect(notice("STRAẞE i STRAẞE")).toBe("ẞ→SS"); // the same change twice is still said once
    expect(notice("10¹")).toBe("¹→na 1");
    expect(notice("5−3")).toBe("− → minus");
    expect(notice("−5 − 3")).toBe("− → - and minus"); // both uses, the hyphen first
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
                      "position": exc.position, "total": exc.total, "reason": exc.reason, "more": exc.more,
                      "notice": exc.notice}))
`, { text: "Høns. Çalu. Zèbre." });
    expect(r.named).toBe("Unspeakable");
    // The chunk's rewrite is named in the message too: "Høns" reached the voice as "Hons"
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 3: “Høns.” (ValueError: Unhandled eSpeak phone 'ç'); 2 more sentences in this chunk fail too; the chunk was rewritten: Ç→C, è→e, ø→o",
    );
    expect(r.sentence).toBe("Høns."); // as written — the reader has to find it in the book
    expect(r.position).toBe(1);
    expect(r.total).toBe(3);
    expect(r.reason).toBe("ValueError: Unhandled eSpeak phone 'ç'");
    expect(r.more).toBe(2);
    expect(r.notice).toBe("Ç→C, è→e, ø→o");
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
      "the Serbian voice cannot speak sentence 2 of 3: “Çalu.” (ValueError: Unhandled eSpeak phone 'ç'); 1 more sentence in this chunk fails too; the chunk was rewritten: Ç→C, è→e, ø→o",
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

  it("carries the chunk's rewrite notice, and the message says so", () => {
    const r = guard(`
def refuses_pola_or_drugo(value):
    if "pola" in value or "Друго" in value:
        raise ValueError("Unhandled eSpeak phone 'ç'")
    return ["p"], value
try:
    speakable(data["text"], refuses_pola_or_drugo)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc), "notice": exc.notice}))
`, { text: "Прво. ½ л. Друго." });
    expect(r.notice).toBe("½→pola");
    // The rewrite clause comes last, after the count of the other failures
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 2: “Прво. pola л.” (ValueError: Unhandled eSpeak phone 'ç'); 1 more sentence in this chunk fails too; the chunk was rewritten: ½→pola",
    );
  });

  it("carries an empty notice when the rewrite changed nothing", () => {
    const r = guard(`
def paradox(value):
    if len(value) > 10:
        raise RuntimeError("espeak refused the whole chunk")
    return ["p"], value
try:
    speakable(data["text"], paradox)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc), "notice": exc.notice}))
`, { text: "Prva. Druga." });
    expect(r.notice).toBe("");
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 1: “Prva. Druga.” (RuntimeError: espeak refused the whole chunk)",
    );
  });

  it("names a sentence as written only where the rewrite left every sentence alone", () => {
    // read refuses any value containing the substring (as it stands in the chunk); equal counts
    // with rewritten sentences must not name the page's sentence
    const failure = (text: string, refused: string) =>
      guard(`
def selectively(value):
    if ${JSON.stringify(refused)} in value:
        raise ValueError("Unhandled eSpeak phone 'ç'")
    return ["p"], value
try:
    speakable(data["text"], selectively)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"sentence": exc.sentence, "position": exc.position, "total": exc.total, "more": exc.more}))
`, { text });
    const r = failure("Прво. ½ л. Ставка ⒈ Друго.", "pola");
    expect(r.sentence).toBe("Прво. pola л."); // the guarded sentence: "Прво." holds neither ½ nor л
    expect([r.position, r.total, r.more]).toEqual([1, 3, 0]);
    expect(failure("Прво. ½ л. Ставка ⒈ Друго.", "Друго").sentence).toBe("Друго."); // guarded too
    expect(failure("Прво. Друго. Треће.", "Друго").sentence).toBe("Друго."); // unchanged: as written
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
    expect(split("[Прво.] Друго.")).toEqual(["[Прво.]", " Друго."]); // a square bracket closes too
    expect(split("[Прво.} Друго.")).toEqual(["[Прво.}", " Друго."]); // a curly one as well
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
