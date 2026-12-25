"""The protective layer in front of the phonemiser — and the honest failure when it is not enough.

eSpeak's Serbian voice both reads what it should refuse (an emoji is named aloud, a ligature is
spelled as its Unicode name, `²` becomes "two") and refuses what a reader could say (`½`, `±`,
`ß` — `ValueError: Unhandled eSpeak phone …`). So the rewrite runs on **every** chunk, not only
when a call raises: °C/°F are spelled out, fractions, superscripts and the signs a Serbian reader
names aloud become their words, a typographic minus becomes the word or the hyphen, numbers
dressed as symbols take their plain form, letters outside the two Serbian alphabets map by sound
or spelling (or lose their marks), and what is neither a letter the tables claim nor something
the voice already reads — emoji, pictographs, marks, format characters — is dropped. What changed
is reported as a notice; when a sentence still cannot be spoken, Unspeakable fails the chapter
naming it. Nothing is skipped silently.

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
# Latin letters a Serbian page can pick up from a name or a quotation, by their nearest Serbian
# spelling. Both cases are spelled out, so case survives the mapping.
LATIN_BY_SPELLING = {
    "ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "ß": "ss", "ẞ": "ss", "æ": "ae", "Æ": "Ae",
    "œ": "oe", "Œ": "Oe", "ð": "d", "Ð": "D", "þ": "t", "Þ": "T", "ı": "i", "ŋ": "n", "Ŋ": "N",
    "ħ": "h", "Ħ": "H", "ǆ": "dž", "Ǆ": "Dž", "ǅ": "Dž", "ǉ": "lj", "Ǉ": "Lj", "ǈ": "Lj",
    "ǌ": "nj", "Ǌ": "Nj", "ǋ": "Nj",
}
# °C / °F — and the single-codepoint signs — are spelled out; a lone ° stays, eSpeak reads it
# "stepen".
_DEGREES = re.compile(r"°\s*([CFcf])(?![A-Za-z0-9])|℃|℉")
_DEGREE_WORDS = {"c": "stepeni Celzijusa", "f": "stepeni Farenhajta"}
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
_SUPERSCRIPT_DIGITS = set("⁰¹⁴⁵⁶⁷⁸⁹")
_SUBSCRIPT_DIGITS = set("₀₁₂₃₄₅₆₇₈₉")
# Signs a Serbian reader names aloud — eSpeak refuses some (±, ≈, ≠) and goes silent on №.
_SIGN_WORDS = {
    "№": "broj", "§": "paragraf", "©": "autorska prava", "×": "puta", "÷": "podeljeno",
    "±": "plus minus", "≈": "približno", "≠": "nije jednako", "≤": "manje ili jednako",
    "≥": "veće ili jednako",
}
_SENTENCE_TERMINATOR = re.compile(r"[.!?…]+[\"'”’«»›“)]*")
_WHITESPACE_RUN = re.compile(r"\s+")
# The bullet is punctuation by category (Po), but the contract drops it: it is page furniture no
# reader says, like the symbols around it in the drop rule.
_DROPPED_PUNCTUATION = set("•")


class Unspeakable(RuntimeError):
    """A sentence the protective layer could not make speakable — the chapter's error names it."""

    def __init__(self, sentence, position, total, reason, more=0):
        self.sentence = sentence
        self.position = position
        self.total = total
        self.reason = reason
        self.more = more
        message = f"the Serbian voice cannot speak sentence {position} of {total}: “{sentence}” ({reason})"
        if more:
            noun = "sentence" if more == 1 else "sentences"
            verb = "fails" if more == 1 else "fail"
            message += f"; {more} more {noun} in this chunk {verb} too"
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
    full-stop ⒈→1., and the Roman-numeral characters as their capital letters (Ⅷ→VIII). None
    for every other symbol — ½ is a fraction the fraction table claims first, Ⓐ is dropped."""
    category = unicodedata.category(ch)
    if category == "Nl":
        return unicodedata.normalize("NFKC", ch).upper()
    if category == "No":
        plain = unicodedata.normalize("NFKC", ch)
        if plain and all(c in "0123456789()." for c in plain):
            return plain
    return None


def _resolve_letter(ch):
    """A letter's replacement: the tables; else its compatibility form without its marks, every
    resulting letter resolved again until it stops changing; None keeps the letter as written and
    leaves it to the phonemiser (Ω, 中文)."""
    if ch in CYRILLIC_BY_SOUND:
        return CYRILLIC_BY_SOUND[ch]
    if ch in LATIN_BY_SPELLING:
        return LATIN_BY_SPELLING[ch]
    lower = ch.lower()
    if lower in CYRILLIC_BY_SOUND:
        mapped = CYRILLIC_BY_SOUND[lower]
        return mapped.capitalize() if ch.isupper() else mapped
    if lower in LATIN_BY_SPELLING:
        return LATIN_BY_SPELLING[lower]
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
    """(the protected text, what the notice reports) — the contract's rules, in this order."""
    text = unicodedata.normalize("NFC", text)
    out = []
    changes = {}  # character -> notice item; the first occurrence of a character wins
    spelled = False  # a °C/°F sign was spelled out — reported first, by name
    minus = None  # "-" or "minus" — reported last, by name
    i = 0
    while i < len(text):
        ch = text[i]
        degree = _DEGREES.match(text, i) if ch in "°℃℉" else None
        if degree:
            letter = degree.group(1) or ("f" if degree.group(0) == "℉" else "c")
            words = _DEGREE_WORDS[letter.lower()]
            out.append(_spaced(words, text, degree.start(), degree.end()))
            spelled = True
            i = degree.end()
            continue
        if ch == "−":
            before = _neighbour(text, i, -1)
            after = _neighbour(text, i, 1)
            if before is not None and before.isdecimal() and after is not None and after.isdecimal():
                out.append(_spaced("minus", text, i, i + 1))
                minus = "minus"
            else:
                out.append("-")
                minus = "-"
            i += 1
            continue
        if ch in _FRACTION_WORDS or ch == _DROPPED_FRACTION:
            if ch == _DROPPED_FRACTION:
                changes.setdefault(ch, _notice_item(ch, ""))
            else:
                whole = _neighbour(text, i, -1)
                words = _FRACTION_WORDS[ch]
                if whole is not None and whole.isdecimal():
                    # Half a unit after a whole number is "po", not "pola"; "i" connects them.
                    words = "i po" if ch == "½" else f"i {words}"
                out.append(_spaced(words, text, i, i + 1))
                changes.setdefault(ch, _notice_item(ch, words))
            i += 1
            continue
        if ch in _SUPERSCRIPT_WORDS:
            out.append(_spaced(_SUPERSCRIPT_WORDS[ch], text, i, i + 1))
            changes.setdefault(ch, _notice_item(ch, _SUPERSCRIPT_WORDS[ch]))
            i += 1
            continue
        if ch in _SUBSCRIPT_DIGITS:
            plain = unicodedata.normalize("NFKC", ch)
            out.append(plain)
            changes.setdefault(ch, _notice_item(ch, plain))
            i += 1
            continue
        if ch in _SUPERSCRIPT_DIGITS:
            before = text[i - 1] if i > 0 else None
            if before is not None and unicodedata.category(before)[0] == "L":
                plain = unicodedata.normalize("NFKC", ch)
                out.append(plain)
                changes.setdefault(ch, _notice_item(ch, plain))
            else:
                # Glued to a number it would change the number: dropped.
                changes.setdefault(ch, _notice_item(ch, ""))
            i += 1
            continue
        plain = _plain_number(ch)
        if plain is not None:
            out.append(plain)
            changes.setdefault(ch, _notice_item(ch, plain))
            i += 1
            continue
        if ch in _SIGN_WORDS:
            out.append(_spaced(_SIGN_WORDS[ch], text, i, i + 1))
            changes.setdefault(ch, _notice_item(ch, _SIGN_WORDS[ch]))
            i += 1
            continue
        if ch.lower() in SERBIAN_CYRILLIC or ch.lower() in SERBIAN_LATIN:
            out.append(ch)  # Serbian letters of both scripts stay (ѕ reaches _resolve_letter and
            i += 1          # stays there too — the phonemiser voices it as its own dz phone)
            continue
        if unicodedata.category(ch)[0] == "L":
            mapped = _resolve_letter(ch)
            if mapped is None:
                out.append(ch)  # a letter no table claims after the strip: the phonemiser decides
            else:
                out.append(mapped)
                changes.setdefault(ch, _notice_item(ch, mapped))
            i += 1
            continue
        category = unicodedata.category(ch)
        if ch in _DROPPED_PUNCTUATION:
            changes.setdefault(ch, _notice_item(ch, ""))
            i += 1
            continue
        if category[0] in ("P", "Z") or category in ("Sc", "Nd") or ch in ("+", "=", "°") or ch.isspace():
            out.append(ch)  # the model's number normaliser and eSpeak's prosody read these
            i += 1
            continue
        changes.setdefault(ch, _notice_item(ch, ""))  # dropped: named in the notice, gone from the text
        i += 1
    joined = "".join(out)
    return _WHITESPACE_RUN.sub(" ", joined).strip(), (spelled, minus, changes)


def _notice(spelled, minus, changes):
    """The notice speakable reports: the degree words first, every other change once by code
    point, the minus by name last — "" when protect changed no character."""
    items = []
    if spelled:
        items.append("°C/°F spelled out")
    items.extend(changes[ch] for ch in sorted(changes, key=ord))
    if minus:
        items.append(f"− → {minus}")
    return ", ".join(items)


def protect(text):
    """The text rewritten into what the voice reads correctly — unchanged when it already could.

    NFC first, then the contract's rules: degrees, the typographic minus, fractions, superscripts
    and subscripts, numbers dressed as symbols, signs that are a word, letters, the characters
    the number normaliser reads — and everything else dropped. Whitespace runs become one space,
    with none at either end.
    """
    guarded, _ = _guarded(text)
    return guarded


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
    named — Unspeakable is what the chapter fails with.
    """
    guarded, (spelled, minus, changes) = _guarded(text)
    rewritten = _notice(spelled, minus, changes)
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
            if len(written) == len(sentences):
                # The rewrite did not regroup the sentences: name the one as written, so the
                # reader finds it in the book.
                sentence = written[position - 1]
            raise Unspeakable(sentence.strip(), position, len(sentences), reason, more=len(failures) - 1) from whole
        # The whole chunk failed but no sentence does on its own — name the chunk itself.
        raise Unspeakable((text if text.strip() else guarded).strip(), 1, 1, f"{type(whole).__name__}: {whole}") from whole
