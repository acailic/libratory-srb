"""The protective layer in front of the phonemiser — and the honest failure when it is not enough.

eSpeak's Serbian voice both reads what it should refuse (an emoji is named aloud, a ligature is
spelled as its Unicode name, a superscript becomes "two") and refuses what a reader could say
(`½`, `±`, `ß`, the typographic apostrophe ʼ — `ValueError: Unhandled eSpeak phone …`), and on
some things it is simply silent (٣, a lone №). So the rewrite runs on **every** chunk, not only
when a call raises: °C/°F are spelled out, fractions, exponents and the signs a Serbian reader
names aloud become their words, a typographic minus becomes the word or the hyphen, numbers
dressed as symbols and digits outside ASCII take their plain form, a word the typesetter split
at a line end with a soft hyphen is joined — a line end, or the single space the server's chunker
left in its place — a superscript run is read as the footnote marker,
the exponent or the furniture it is, letters outside the two Serbian alphabets map by sound or
spelling (or lose their marks), the two modifier letters that are apostrophes become ', and the
rest of the modifier letters are dropped — the voice reads them as their code point's digits or
refuses them. What is neither a letter the tables claim nor something the
voice already reads — emoji, pictographs, marks, format characters — is dropped. What changed is
reported as a notice; when a sentence still cannot be spoken, Unspeakable fails the chapter
naming it — as written where the rewrite left every sentence alone. Nothing is skipped silently.

rewrite_tokens says where every token of the protected text came from: the narrator aligns word
timings on those tokens — what the voice was given, word for word with the spoken text — and
folds their times back onto the page's own (`page_words` in timings.py), so a word the rules
inserted belongs to the token that carries it and a token the rules dropped whole counts for
nothing.

Standard library only, so it is testable with any python3. `read` is the narrator's callable:
value -> (phoneme pieces, the text the voice will speak).
"""

import re
import unicodedata

SERBIAN_CYRILLIC = set("абвгдђежзијклљмнњопрстћуфхцчџш")
# š must be here: a Serbian letter that stays as written, not one the mark-strip may shorten.
SERBIAN_LATIN = set("abcčćdđefghijklmnoprsštuvzž")
# Cyrillic letters outside the Serbian alphabet, by the sound a Serbian reader gives them — the
# soft sign ь joins the hard one ъ as nothing. An uppercase letter keeps its case on the first
# letter of its replacement.
CYRILLIC_BY_SOUND = {
    "й": "ј", "ы": "и", "э": "е", "ё": "јо", "ю": "ју", "я": "ја", "щ": "шт", "ъ": "", "ь": "",
    "є": "је", "і": "и", "ї": "ји", "ґ": "г", "ў": "у", "ѓ": "ђ", "ќ": "ћ", "ѣ": "е", "ѳ": "ф", "ѵ": "и",
}
# The two modifier letters that are apostrophes: U+02BC is what many fonts produce for '
# (donʼt) — the phonemiser refuses it as written — and U+02BB is the ʻokina (Hawaiʻi), which
# it does not refuse but reads as its code point's digits (donʻt → "d o n slovo dva be be t",
# measured), so both are mapped to '.
_MODIFIER_APOSTROPHE = {"ʼ": "'", "ʻ": "'"}
# Latin letters a Serbian page can pick up from a name or a quotation, by their nearest Serbian
# spelling. Both cases are spelled out, so case survives the mapping.
LATIN_BY_SPELLING = {
    "ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "ß": "ss", "æ": "ae", "Æ": "Ae",
    "œ": "oe", "Œ": "Oe", "ð": "d", "Ð": "D", "þ": "t", "Þ": "T", "ı": "i", "ŋ": "n", "Ŋ": "N",
    "ħ": "h", "Ħ": "H", "ǆ": "dž", "Ǆ": "Dž", "ǅ": "Dž", "ǉ": "lj", "Ǉ": "Lj", "ǈ": "Lj",
    "ǌ": "nj", "Ǌ": "Nj", "ǋ": "Nj",
    # Both digraph blocks — U+01C4–U+01C6 and the one Serbian and Croatian typography actually
    # uses, U+01F1–U+01F3. As written, unnormalised, the digraph loses its ž: eSpeak reads both
    # Ǳив and ǲив as "Div". NFKC takes U+01F1 to "DZ", which it reads as the letter names
    # "de ze", and U+01F2 to "Dz", which it reads ʥ — the table sends both to "Dž".
    "ǳ": "dž", "Ǳ": "Dž",
    # ẞ is not here: it doubles by its neighbours — SS in a word written in capitals, ss
    # otherwise — decided in _guarded where the text is at hand.
}
# °C / °F — and the single-codepoint signs — are spelled out; a lone ° stays, eSpeak reads it
# "stepen".
_DEGREES = re.compile(r"°\s*([CFcf])(?![A-Za-z0-9])|℃|℉")
_DEGREE_WORDS = {"c": "stepeni Celzijusa", "f": "stepeni Farenhajta"}
# What may stand between the halves of a word the typesetter split: spaces or tabs with at most
# one line end among them (a CRLF pair included), all optional — the server's chunker
# (lib/tts-chunks.ts) collapses every whitespace run of a paragraph to one space before the
# narrator reads a chunk, so the split word usually arrives as `ку\u00ad ћа`, a space where the
# line end was. A blank line is still no join: a paragraph break is not a split word.
_LINE_END = re.compile(r"[ \t]*(?:\r?\n[ \t]*)?")
# Vulgar fractions eSpeak refuses, by the words a Serbian reader says. ↉ has none: dropped.
_FRACTION_WORDS = {
    "½": "pola", "¼": "jedna četvrtina", "¾": "tri četvrtine", "⅓": "jedna trećina",
    "⅔": "dve trećine", "⅛": "jedna osmina", "⅜": "tri osmine", "⅝": "pet osmina",
    "⅞": "sedam osmina", "⅕": "jedna petina", "⅖": "dve petine", "⅗": "tri petine",
    "⅘": "četiri petine", "⅙": "jedna šestina", "⅚": "pet šestina", "⅐": "jedna sedmina",
    "⅑": "jedna devetina", "⅒": "jedna desetina",
}
_DROPPED_FRACTION = "↉"
_SUPERSCRIPT_WORDS = {"²": "na kvadrat", "³": "na kub"}
# The superscript digits' plain values. A run of them is a footnote marker after three or more
# letters (lib/normalizer.ts strips no superscript, so књига² reached the voice as "knjiga dva"
# and књига¹ as "knjiga jedan" — both measured; књизи² behaves the same), an exponent in a
# quantity — after a digit, after one or two letters (м², см², km²), after a closing bracket,
# directly before a letter, or when signed — and page furniture anywhere else, dropped.
_SUPERSCRIPT_VALUE = {ch: str(value) for value, ch in enumerate("⁰¹²³⁴⁵⁶⁷⁸⁹")}
_SUBSCRIPT_DIGITS = set("₀₁₂₃₄₅₆₇₈₉")
# Signs a Serbian reader names aloud — eSpeak refuses some (±, ≈, ≠, and a lone ⁻) and goes
# silent on №; ⁺ and ⁼ it reads correctly, but the old guard dropped all three.
_SIGN_WORDS = {
    "№": "broj", "§": "paragraf", "©": "autorska prava", "×": "puta", "÷": "podeljeno",
    "±": "plus minus", "≈": "približno", "≠": "nije jednako", "≤": "manje ili jednako",
    "≥": "veće ili jednako", "⁻": "minus", "⁺": "plus", "⁼": "jednako",
}
_SENTENCE_TERMINATOR = re.compile(r"[.!?…]+[\"'”’«»›“)}\]]*")
# The bullet is punctuation by category (Po), but the contract drops it: it is page furniture no
# reader says, like the symbols around it in the drop rule.
_DROPPED_PUNCTUATION = set("•")


class Unspeakable(RuntimeError):
    """A sentence the protective layer could not make speakable — the chapter's error names it.

    `notice` is the chunk's own rewrite description ("" when the rewrite changed nothing), so a
    reader holding the book can follow why the named sentence looks the way it does: the message
    says so when it is not empty — "…; the chunk was rewritten: ½→pola".
    """

    def __init__(self, sentence, position, total, reason, more=0, notice=""):
        self.sentence = sentence
        self.position = position
        self.total = total
        self.reason = reason
        self.more = more
        self.notice = notice
        message = f"the Serbian voice cannot speak sentence {position} of {total}: “{sentence}” ({reason})"
        if more:
            noun = "sentence" if more == 1 else "sentences"
            verb = "fails" if more == 1 else "fail"
            message += f"; {more} more {noun} in this chunk {verb} too"
        if notice:
            message += f"; the chunk was rewritten: {notice}"
        super().__init__(message)


def _needs_space(ch):
    """A neighbour the words must not glue to: anything but whitespace and punctuation."""
    return ch is not None and not ch.isspace() and not unicodedata.category(ch).startswith("P")


def _spaced(words, text, start, end):
    """The words standing one space from an original neighbour that is not space or punctuation."""
    prefix = " " if start > 0 and _needs_space(text[start - 1]) else ""
    suffix = " " if end < len(text) and _needs_space(text[end]) else ""
    return f"{prefix}{words}{suffix}"


def _neighbour(text, index, step):
    """The nearest non-space original character before (step -1) or after (step 1) index."""
    index += step
    while 0 <= index < len(text):
        ch = text[index]
        if not ch.isspace():
            return ch
        index += step
    return None


def _plain_number(ch):
    """The plain form of a number dressed as a symbol: circled ①→1, parenthesised ⑴→(1),
    full-stop ⒈→1., and the Roman-numeral characters as their capital letters (Ⅷ→VIII) — but a
    numeral character whose form is not Roman numerals only (ↀ does not decompose) has none:
    None, so it falls through to the drop rule instead of reaching the phonemiser as itself,
    which reads such characters as their code point's digits. None for every other symbol —
    ½ is a fraction the fraction table claims first, Ⓐ is dropped."""
    category = unicodedata.category(ch)
    if category == "Nl":
        plain = unicodedata.normalize("NFKC", ch).upper()
        return plain if plain and all(c in "IVXLCDM" for c in plain) else None
    if category == "No":
        plain = unicodedata.normalize("NFKC", ch)
        if plain and all(c in "0123456789()." for c in plain):
            return plain
    return None


def _resolve_letter(ch):
    """A letter's replacement: the apostrophes, then the tables; else its compatibility form
    without its marks, every resulting letter resolved again until it stops changing; None keeps
    the letter as written and leaves it to the phonemiser (Ω, 中文) — except a modifier letter
    (Lm), which the walk drops and names in the notice (ˊ dropped, ˆ dropped); only the two
    apostrophes among the modifier letters are mapped, first of all."""
    if ch in _MODIFIER_APOSTROPHE:
        return _MODIFIER_APOSTROPHE[ch]
    if ch in CYRILLIC_BY_SOUND:
        return CYRILLIC_BY_SOUND[ch]
    if ch in LATIN_BY_SPELLING:
        return LATIN_BY_SPELLING[ch]
    lower = ch.lower()
    if lower in CYRILLIC_BY_SOUND:
        mapped = CYRILLIC_BY_SOUND[lower]
        return mapped.capitalize() if ch.isupper() else mapped
    if lower in LATIN_BY_SPELLING:
        mapped = LATIN_BY_SPELLING[lower]
        # An uppercase letter whose lowercase is tabled but which is not itself a key keeps its
        # case, like the Cyrillic branch above.
        return mapped.capitalize() if ch.isupper() or ch.istitle() else mapped
    stripped = "".join(
        c for c in unicodedata.normalize("NFD", unicodedata.normalize("NFKC", ch))
        if unicodedata.category(c) != "Mn"
    )
    if stripped == ch:
        return None
    parts = []
    for c in stripped:
        if unicodedata.category(c)[0] == "L":
            mapped = _resolve_letter(c)
            parts.append(c if mapped is None else mapped)
        else:
            parts.append(c)
    return "".join(parts)


def _does_not_print(ch):
    """True for the characters a notice cannot show: controls, format, private use, unassigned,
    surrogates — and the marks, which print only on a base they have not got in a notice."""
    category = unicodedata.category(ch)
    return category[0] == "C" or category in ("Mn", "Mc", "Me")


def _notice_item(ch, replacement):
    """`X→Y`, or `X dropped` — with a character that does not print named instead of printed."""
    if replacement:
        return f"{ch}→{replacement}"
    if _does_not_print(ch):
        name = unicodedata.name(ch, f"U+{ord(ch):04X}")
        return f"{name} dropped"
    return f"{ch} dropped"


def _guarded(text):
    """(the protected tokens with the written tokens each was made from, the notice's report).

    The contract's rules, in this order. Every rule emits through the local `emit`, which
    records beside the text the written tokens (`text.split()` numbering) the emitted characters
    came from — so a word the rules insert belongs to the token that carries its mark.
    """
    text = unicodedata.normalize("NFC", text)
    # text.split()'s token index per character position, None on whitespace — precomputed once.
    owner_of = []
    token = -1
    at_space = True
    for ch in text:
        if ch.isspace():
            owner_of.append(None)
            at_space = True
        else:
            if at_space:
                token += 1
                at_space = False
            owner_of.append(token)
    out = []  # the pieces of the protected text
    owners = []  # per piece: the written tokens its characters came from, None when it has none

    def emit(value, start, end):
        """Append value; its owners are every distinct written token with a character in the
        range — the degree rule spans two tokens in "25 ° C", and both then own its words."""
        out.append(value)
        found = sorted({o for o in owner_of[start:end] if o is not None})
        owners.append(found if found else None)

    # The notice's items in occurrence order, each with its sort key — the code point of the
    # character or run that caused it. `reported` keeps every other change reporting once, the
    # first occurrence winning; a superscript run reports every time, so two runs sharing a key
    # both speak (књизи² је м² names the dropped marker and the square).
    occurrences = []
    reported = set()

    def report(key, item):
        if key not in reported:
            reported.add(key)
            occurrences.append((ord(key[0]), item))

    spelled = False  # a °C/°F sign was spelled out — reported first, by name
    minus_uses = set()  # how − was rewritten — "-" and/or "minus"; both are kept and reported
    i = 0
    while i < len(text):
        ch = text[i]
        degree = _DEGREES.match(text, i) if ch in "°℃℉" else None
        if degree:
            letter = degree.group(1) or ("f" if degree.group(0) == "℉" else "c")
            words = _DEGREE_WORDS[letter.lower()]
            emit(_spaced(words, text, degree.start(), degree.end()), degree.start(), degree.end())
            spelled = True
            i = degree.end()
            continue
        if ch == "\u00ad":
            # A soft hyphen a letter precedes and whitespace (with at most one line end) follows is
            # where the typesetter split a word — cleanText (lib/extracted-text.ts) rejoins the
            # soft and ASCII hyphens for extracted prose, but a chapter's custom text and the
            # raw-text fallback reach the narrator without it, and the chunker has by then
            # collapsed the line end to one space, so the halves would reach the voice as two
            # words ("ku ća", measured). The hyphen and that whitespace go together and emit
            # nothing; a blank line after it is a paragraph break, not a split word.
            tail = _LINE_END.match(text, i + 1)
            if (
                i > 0
                and text[i - 1].isalpha()
                and tail.end() < len(text)
                and text[tail.end()].isalpha()
            ):
                report(ch, _notice_item(ch, ""))
                i = tail.end()
                continue
            report(ch, _notice_item(ch, ""))
            i += 1
            continue
        if ch == "−":
            before = _neighbour(text, i, -1)
            after = _neighbour(text, i, 1)
            if before is not None and before.isdecimal() and after is not None and after.isdecimal():
                emit(_spaced("minus", text, i, i + 1), i, i + 1)
                minus_uses.add("minus")
            else:
                emit("-", i, i + 1)
                minus_uses.add("-")
            i += 1
            continue
        if ch in _FRACTION_WORDS or ch == _DROPPED_FRACTION:
            if ch == _DROPPED_FRACTION:
                report(ch, _notice_item(ch, ""))
            else:
                whole = _neighbour(text, i, -1)
                words = _FRACTION_WORDS[ch]
                if whole is not None and whole.isdecimal():
                    # Half a unit after a whole number is "po", not "pola"; "i" connects them.
                    words = "i po" if ch == "½" else f"i {words}"
                emit(_spaced(words, text, i, i + 1), i, i + 1)
                # The key carries the words, not just the character: "½ л и 1½ л" is two changes
                # (½→pola, ½→i po), while the same change twice is still said once. Sorting stays
                # by the character — the key's first code point is the fraction's own.
                report(ch + words, _notice_item(ch, words))
            i += 1
            continue
        if ch in _SUPERSCRIPT_VALUE or (
            ch == "⁻" and i + 1 < len(text) and text[i + 1] in _SUPERSCRIPT_VALUE
        ):
            # A run of superscript digits, signed by ⁻ when one stands directly before it. It is
            # an exponent in a quantity — after a digit (2024² is read as one too, a reading the
            # rule cannot check against a footnote on the number), after one or two letters
            # (м², см², km²), after a closing bracket, directly before a letter (sin²x), or when
            # signed. After three or more letters with nothing lettered after it, a footnote
            # marker; anywhere else page furniture. All measured (see _SUPERSCRIPT_VALUE above).
            start = i
            first = i + 1 if ch == "⁻" else i
            end = first
            while end < len(text) and text[end] in _SUPERSCRIPT_VALUE:
                end += 1
            letters = 0
            j = start - 1
            while j >= 0 and unicodedata.category(text[j])[0] == "L":
                letters += 1
                j -= 1
            before = text[start - 1] if start > 0 else None
            after = text[end] if end < len(text) else None
            # A signed run is never a footnote marker, and neither is a run a letter follows
            # directly — sin²x is a square ("мол na minus 1", "sin na kvadrat x", measured).
            if (
                ch == "⁻"
                or after is not None and after.isalpha()
                or before is not None and (
                    before.isdecimal()
                    or (before.isalpha() and letters < 3)
                    or before in ")]}"
                )
            ):
                digits = text[first:end]
                values = "".join(_SUPERSCRIPT_VALUE[d] for d in digits)
                if ch == "⁻":
                    # One item for the run, the sign's words first: "⁻→na minus, ³→3".
                    words = f"na minus {values}"
                    occurrences.append((ord(ch), ", ".join(
                        [_notice_item(ch, "na minus")]
                        + [_notice_item(d, _SUPERSCRIPT_VALUE[d]) for d in digits]
                    )))
                else:
                    words = _SUPERSCRIPT_WORDS.get(digits, f"na {values}")
                    occurrences.append(
                        (ord(digits[0]), ", ".join(_notice_item(d, words) for d in digits)))
                # _spaced would glue the words to a closing bracket; the exponent is its own
                # quantity — "(x+1) na kvadrat", not "(x+1)na kvadrat".
                prefix = " " if start > 0 and not text[start - 1].isspace() else ""
                suffix = " " if end < len(text) and _needs_space(text[end]) else ""
                emit(f"{prefix}{words}{suffix}", start, end)
                i = end
                continue
            # A footnote marker or page furniture: dropped and named, one item for the run.
            occurrences.append((ord(text[start]), ", ".join(
                _notice_item(c, "") for c in text[start:end])))
            i = end
            continue
        if ch in _SUBSCRIPT_DIGITS:
            plain = unicodedata.normalize("NFKC", ch)
            emit(plain, i, i + 1)
            report(ch, _notice_item(ch, plain))
            i += 1
            continue
        plain = _plain_number(ch)
        if plain is not None:
            emit(plain, i, i + 1)
            report(ch, _notice_item(ch, plain))
            i += 1
            continue
        if unicodedata.category(ch) == "Nd" and ch not in "0123456789":
            # A digit outside ASCII: the phonemiser is silent on every one of them (٣, ٥, ५, ５,
            # ๑ all measured — the number just vanishes), so it becomes its value.
            plain = str(unicodedata.decimal(ch))
            emit(plain, i, i + 1)
            report(ch, _notice_item(ch, plain))
            i += 1
            continue
        if ch in _SIGN_WORDS:
            emit(_spaced(_SIGN_WORDS[ch], text, i, i + 1), i, i + 1)
            report(ch, _notice_item(ch, _SIGN_WORDS[ch]))
            i += 1
            continue
        if ch.lower() in SERBIAN_CYRILLIC or ch.lower() in SERBIAN_LATIN:
            emit(ch, i, i + 1)  # Serbian letters of both scripts stay (ѕ reaches _resolve_letter
            i += 1              # and stays there too — the phonemiser voices it as its own dz phone)
            continue
        if unicodedata.category(ch)[0] == "L":
            if ch == "ẞ":
                # ß never begins a word, so a capital ẞ appears only in a word written in
                # capitals, where the letter doubles: SS between capitals, ss otherwise.
                mapped = "SS" if i > 0 and text[i - 1].isupper() else "ss"
            else:
                mapped = _resolve_letter(ch)
            if mapped is None:
                if unicodedata.category(ch) == "Lm":
                    # A modifier letter no table claims: the phonemiser reads it as its code
                    # point's digits (ʹ ʺ ˆ measured) or refuses it outright (ʼ did, and the
                    # IPA marks ˈ ˌ ː) — dropped, like the marks it sits beside.
                    report(ch, _notice_item(ch, ""))
                else:
                    emit(ch, i, i + 1)  # a letter no table claims after the strip: phonemiser decides
            else:
                emit(mapped, i, i + 1)
                # The key carries the mapping, not just the letter: ẞ is one character with two
                # answers, and a notice keyed by the character alone kept only the first of them.
                # Every other letter maps one way, so its key is what it was. The sort stays by
                # the character — the key's first code point is the letter's own.
                report(ch + mapped, _notice_item(ch, mapped))
            i += 1
            continue
        category = unicodedata.category(ch)
        if ch in _DROPPED_PUNCTUATION:
            report(ch, _notice_item(ch, ""))
            i += 1
            continue
        if category[0] in ("P", "Z") or category in ("Sc", "Nd") or ch in ("+", "=", "°") or ch.isspace():
            emit(ch, i, i + 1)  # the model's number normaliser and eSpeak's prosody read these
            i += 1
            continue
        report(ch, _notice_item(ch, ""))  # dropped: named in the notice, gone from the text
        i += 1
    # Walk the pieces and their owners together: whitespace runs collapse to one space with none
    # at either end — the same result the regex gave — and the characters cut into tokens at the
    # spaces, each token's sources the sorted indexes of the written tokens it was made from.
    tokens = []
    chars = None
    sources = None
    for value, piece_owners in zip(out, owners):
        for c in value:
            if c.isspace():
                if chars is not None:
                    tokens.append(("".join(chars), sorted(set(sources))))
                    chars = sources = None
            else:
                if chars is None:
                    chars, sources = [], []
                chars.append(c)
                if piece_owners is not None:
                    sources.extend(piece_owners)
    if chars is not None:
        tokens.append(("".join(chars), sorted(set(sources))))
    return tokens, (spelled, occurrences, minus_uses)


def _notice(spelled, occurrences, minus_uses):
    """The notice speakable reports: the degree words first, every other change once by code
    point — equal keys in occurrence order, so two superscript runs sharing one both speak when
    they changed differently (књизи² је м²) and the same change is still said once (м² и км²) —
    and the minus by name last, "" when protect changed no character. Both uses of − are kept,
    the hyphen first ("− → - and minus"); a superscript run reports as one item, so a signed
    exponent names its sign before its digits."""
    items = []
    if spelled:
        items.append("°C/°F spelled out")
    for _, item in sorted(occurrences, key=lambda pair: pair[0]):
        if item not in items:
            items.append(item)
    if minus_uses:
        items.append("− → " + " and ".join(use for use in ("-", "minus") if use in minus_uses))
    return ", ".join(items)


def protect(text):
    """The text rewritten into what the voice reads correctly — unchanged when it already could.

    NFC first, then the contract's rules: degrees, the typographic minus, fractions, superscripts
    and subscripts, numbers dressed as symbols, signs that are a word, letters, a word the
    typesetter split across a line end — or the space the chunker left — with a soft hyphen is
    joined, the characters the number normaliser reads — and everything else dropped. Whitespace
    runs become one space, with none at either end.
    """
    return " ".join(token for token, _ in _guarded(text)[0])


def rewrite_tokens(text):
    """The tokens of protect(text), each with the indexes — as text.split() numbers them — of
    the written tokens whose characters it was made from, including characters the rules
    inserted on their behalf ("stepeni Celzijusa" belongs to the token carrying °C, "i po" to
    the one carrying ½). A token made from two written tokens lists both; a written token
    dropped whole (an emoji, a lone soft sign) appears in no list. The narrator aligns word
    timings on these tokens — what the voice was given, word for word with the spoken text —
    and folds their times back onto the page's own.
    """
    return _guarded(text)[0]


def split_sentences(text):
    """The text's sentences, so a failure can name one; [] for text without words.

    A terminator (`.!?…`, with any closing quotes or brackets after it) ends a sentence only
    where a space follows it or the text ends, and where the first character after it is neither a
    lower-case letter nor a digit: a full stop after an abbreviation or a number runs on, 3.14
    never splits, and a count that comes out low names a passage the reader can still find — a
    count that comes out high names a fragment. The space after a terminator belongs to the
    sentence that follows it.
    """
    sentences = []
    start = 0
    for match in _SENTENCE_TERMINATOR.finditer(text):
        rest = text[match.end():]
        if rest and (not rest[0].isspace() or rest.lstrip()[:1].islower() or rest.lstrip()[:1].isdigit()):
            continue
        if match.end() > start:
            sentences.append(text[start:match.end()])
            start = match.end()
    if start < len(text):
        sentences.append(text[start:])
    sentences = [sentence for sentence in sentences if sentence.strip()]
    if sentences:
        return sentences
    return [text] if text.strip() else []


def speakable(text, read):
    """(phoneme pieces, text the voice will speak, description of the rewrite) for one chunk.

    The chunk is rewritten by protect on every call — eSpeak reads what it should refuse, so
    waiting for a failure would never rewrite. A chunk with neither letter nor digit is silence:
    read is not called and the pieces are empty. If read raises for the whole chunk, the guarded
    text is split into sentences and each is read on its own; the first one that still fails is
    named — as written where the rewrite left every sentence alone (equal counts alone lie:
    "Прво. ½ л." splits three and three, but the guarded first sentence holds "pola") — else as
    the guard made it. Unspeakable is what the chapter fails with.
    """
    tokens, (spelled, occurrences, minus_uses) = _guarded(text)
    guarded = " ".join(token for token, _ in tokens)
    rewritten = _notice(spelled, occurrences, minus_uses)
    if not any(ch.isdigit() or unicodedata.category(ch)[0] == "L" for ch in guarded):
        return [], "", rewritten
    try:
        pieces, spoken = read(guarded)
        return pieces, spoken, rewritten
    except Exception as whole:
        sentences = split_sentences(guarded)
        written = split_sentences(text)
        failures = []
        for position, sentence in enumerate(sentences, start=1):
            try:
                read(sentence)
            except Exception as exc:
                failures.append((position, f"{type(exc).__name__}: {exc}"))
        if failures:
            position, reason = failures[0]
            sentence = sentences[position - 1]
            if len(written) == len(sentences) and all(
                protect(written_one) == " ".join(sentences[index].split())
                for index, written_one in enumerate(written)
            ):
                # The rewrite left every sentence as it stands: name the one as written, so the
                # reader finds it in the book. Equal counts alone are not enough — "Прво. ½ л."
                # splits three and three, but the guarded first sentence holds "pola", which
                # "Прво." does not.
                sentence = written[position - 1]
            raise Unspeakable(sentence.strip(), position, len(sentences), reason, more=len(failures) - 1, notice=rewritten) from whole
        # The whole chunk failed but no sentence does on its own — name the chunk itself.
        raise Unspeakable((text if text.strip() else guarded).strip(), 1, 1, f"{type(whole).__name__}: {whole}", notice=rewritten) from whole
