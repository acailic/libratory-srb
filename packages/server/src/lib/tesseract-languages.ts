import { TESSDATA_LANGUAGES } from "./tessdata-manifest.ts";

// Mirrors packages/web/src/lib/languages.ts, plus codes that list has dropped but stored books carry.
const PACK_BY_ISO: Record<string, string> = {
  ar: "ara", bg: "bul", cs: "ces", da: "dan", de: "deu", el: "ell", en: "eng", es: "spa", fa: "fas", fi: "fin",
  fr: "fra", he: "heb", hi: "hin", hr: "hrv", hu: "hun", id: "ind", it: "ita", ja: "jpn", ko: "kor", nl: "nld",
  no: "nor", pl: "pol", pt: "por", ro: "ron", ru: "rus", sk: "slk", sl: "slv", sr: "srp", sv: "swe", tr: "tur",
  uk: "ukr", vi: "vie", zh: "chi_sim",
  af: "afr", am: "amh", as: "asm", az: "aze", be: "bel", bn: "ben", bo: "bod", br: "bre", bs: "bos", ca: "cat", co: "cos",
  cy: "cym", dv: "div", dz: "dzo", eo: "epo", et: "est", eu: "eus", fo: "fao", fy: "fry", ga: "gle", gd: "gla", gl: "glg",
  gu: "guj", ht: "hat", hy: "hye", is: "isl", iu: "iku", jv: "jav", ka: "kat", kk: "kaz", km: "khm", kn: "kan", ku: "kmr",
  ky: "kir", la: "lat", lb: "ltz", lo: "lao", lt: "lit", lv: "lav", mi: "mri", mk: "mkd", ml: "mal", mn: "mon", mr: "mar",
  ms: "msa", mt: "mlt", my: "mya", ne: "nep", oc: "oci", or: "ori", pa: "pan", ps: "pus", qu: "que", sa: "san", sd: "snd",
  si: "sin", sq: "sqi", su: "sun", sw: "swa", ta: "tam", te: "tel", tg: "tgk", th: "tha", ti: "tir", tl: "fil", to: "ton",
  tt: "tat", ug: "uig", ur: "urd", uz: "uzb", yi: "yid", yo: "yor",
};

export type TesseractLanguage = { pack: string; name: string };

export function packName(pack: string): string {
  return TESSDATA_LANGUAGES.find((l) => l.code === pack)?.name ?? pack;
}

const ISO_BY_PACK: Record<string, string> = {
  ...Object.fromEntries(Object.entries(PACK_BY_ISO).map(([iso, p]) => [p, iso])),
  // The Latin pack belongs to the same language: picking it on the OCR page saves that language
  srp_latn: "sr",
};

export function isoForPack(pack: string): string | null {
  // Own keys only: a plain lookup answers Object's own "constructor" for that name
  return Object.hasOwn(ISO_BY_PACK, pack) ? ISO_BY_PACK[pack] ?? null : null;
}

export function tesseractLanguage(code: string | null): TesseractLanguage {
  if (!code) return { pack: "eng", name: "English" };
  const wanted = code.trim().toLowerCase();
  // Own keys only: a plain lookup answers Object's own "constructor" for that name
  const pack = Object.hasOwn(PACK_BY_ISO, wanted) ? PACK_BY_ISO[wanted] : undefined;
  if (!pack) throw new Error(`Tesseract has no language pack mapped for "${code}"`);
  return { pack, name: packName(pack) };
}

// Serbian is written in two scripts and the page says which. Every other language has one pack.
const PACK_BY_LANGUAGE_AND_SCRIPT: Record<string, Record<string, string>> = {
  sr: { Cyrillic: "srp", Latin: "srp_latn" },
};

export function languageFollowsScript(language: string | null): boolean {
  // Own keys only: `in` is true for inherited ones such as "constructor". hasOwn's PropertyKey
  // rejects null, so the guard stays.
  return language !== null && Object.hasOwn(PACK_BY_LANGUAGE_AND_SCRIPT, language);
}

// The language's first pack stands in when the page's script is unknown or is neither of its two.
export function tesseractLanguageForScript(language: string, script: string | null): TesseractLanguage {
  // Own keys only: a plain lookup answers Object's own "constructor" for that name
  const packs = Object.hasOwn(PACK_BY_LANGUAGE_AND_SCRIPT, language)
    ? PACK_BY_LANGUAGE_AND_SCRIPT[language]
    : undefined;
  if (!packs) throw new Error(`"${language}" is read with one pack whatever the script`);
  const own = script !== null && Object.hasOwn(packs, script) ? packs[script] : undefined;
  const pack = own ?? Object.values(packs)[0];
  if (pack === undefined) throw new Error(`No Tesseract pack mapped for "${language}"`);
  return { pack, name: packName(pack) };
}

// The scripts a language's pack follows, each with its pack — for the membership test and for the
// logs, which label the packs by script.
export function scriptsOfLanguage(language: string): { script: string; pack: string; name: string }[] {
  const packs = Object.hasOwn(PACK_BY_LANGUAGE_AND_SCRIPT, language)
    ? PACK_BY_LANGUAGE_AND_SCRIPT[language]
    : undefined;
  if (!packs) throw new Error(`"${language}" is read with one pack whatever the script`);
  return Object.entries(packs).map(([script, pack]) => ({ script, pack, name: packName(pack) }));
}

// Whether a script is one the language reads in. The script sampler takes it for a language whose
// pack follows the page's script: every candidate page is asked, and the script most of them read
// in decides. A page printed in a script the language has no pack for — Chinese or Greek, say —
// counts for nothing, and a page in the language's other script is outvoted rather than allowed to
// end the search. (Latin is not "another script" for Serbian: the language is written in both.)
export function readsScript(language: string): (script: string) => boolean {
  return (script) => scriptsOfLanguage(language).some((entry) => entry.script === script);
}

// What a script-following language is read as when no sampled page reads in one of its scripts —
// nothing read at all, or only scripts the language does not read: the one pack installed stands
// in by name, both means a trial between them decides, none fails naming both. Nothing here falls
// back to "the first pack" silently — the caller logs whichever branch answered.
export type UnknownScriptChoice =
  | { how: "only"; choice: TesseractLanguage }
  | { how: "trial"; choices: TesseractLanguage[] }
  | { how: "missing"; wanted: TesseractLanguage[] };

export function packsForUnknownScript(language: string, installed: string[]): UnknownScriptChoice {
  const scripts = scriptsOfLanguage(language);
  const present = scripts.filter((entry) => installed.includes(entry.pack));
  if (present.length === 0) return { how: "missing", wanted: scripts.map(({ pack, name }) => ({ pack, name })) };
  if (present.length === 1) {
    const entry = present[0];
    if (!entry) throw new Error(`No pack of "${language}" is installed`);
    return { how: "only", choice: { pack: entry.pack, name: entry.name } };
  }
  return { how: "trial", choices: present.map(({ pack, name }) => ({ pack, name })) };
}

// Which trial reading wins: the pack that read the larger share of confident words. A tie keeps
// the first, and the engines log both shares with the decision, so a tie is never a silent fall.
export function trialWinner(shares: number[]): number {
  let best = 0;
  for (let i = 1; i < shares.length; i++) {
    if ((shares[i] ?? 0) > (shares[best] ?? 0)) best = i;
  }
  return best;
}

// What OSD's script name usually means, most common first; the book's own language wins when it is set.
const PACKS_BY_SCRIPT: Record<string, string[]> = {
  Latin: ["eng", "fra", "deu", "spa", "ita", "por", "nld", "pol", "ces", "hun", "ron", "tur", "swe", "dan", "fin", "nor", "hrv", "srp_latn", "slv", "slk", "vie", "ind"],
  Cyrillic: ["bul", "rus", "ukr", "srp", "mkd", "bel"],
  Han: ["chi_sim", "chi_tra", "jpn"],
  Japanese: ["jpn"],
  Hangul: ["kor"],
  Arabic: ["ara", "fas", "urd"],
  Hebrew: ["heb"],
  Greek: ["ell"],
  Devanagari: ["hin", "mar", "nep", "san"],
  Thai: ["tha"],
  Armenian: ["hye"],
  Georgian: ["kat"],
  Bengali: ["ben"],
  Tamil: ["tam"],
  Telugu: ["tel"],
  Kannada: ["kan"],
  Malayalam: ["mal"],
  Gujarati: ["guj"],
  Gurmukhi: ["pan"],
  Sinhala: ["sin"],
  Khmer: ["khm"],
  Lao: ["lao"],
  Myanmar: ["mya"],
  Tibetan: ["bod"],
  Ethiopic: ["amh", "tir"],
  Syriac: ["syr"],
  Cherokee: ["chr"],
  Fraktur: ["frk", "deu"],
};

export function packsForScript(script: string | null): string[] {
  // Own keys only: a plain lookup answers Object's own "constructor" for that name
  const packs = script !== null && Object.hasOwn(PACKS_BY_SCRIPT, script) ? PACKS_BY_SCRIPT[script] : undefined;
  return packs ?? [];
}
