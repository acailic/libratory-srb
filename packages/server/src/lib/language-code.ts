const LANGUAGE_CODES: Record<string, string> = {
  english: "en", bulgarian: "bg", german: "de", french: "fr", spanish: "es",
  italian: "it", portuguese: "pt", russian: "ru", greek: "el", romanian: "ro",
  polish: "pl", czech: "cs", dutch: "nl", hungarian: "hu", swedish: "sv",
  danish: "da", finnish: "fi", norwegian: "no", turkish: "tr", ukrainian: "uk",
  serbian: "sr", croatian: "hr", slovak: "sk", slovenian: "sl", macedonian: "mk",
  arabic: "ar", hebrew: "he", hindi: "hi", indonesian: "id", japanese: "ja", korean: "ko",
  persian: "fa", vietnamese: "vi", "chinese (simplified)": "zh-Hans",
};

// books.language holds an ISO code now and held a language's name before that, and only the names
// were ever translated — so every book that actually had a language set came out "und", while the
// ones that had none came out "en".
export function languageCode(language: string | null): string {
  if (!language) return "en";
  const value = language.trim().toLowerCase();
  // Own keys only: a plain lookup answers Object's own names, "constructor" among them
  if (Object.hasOwn(LANGUAGE_CODES, value)) return LANGUAGE_CODES[value] ?? "und";
  return /^[a-z]{2,3}(-[a-z0-9]+)*$/.test(value) ? value : "und";
}
