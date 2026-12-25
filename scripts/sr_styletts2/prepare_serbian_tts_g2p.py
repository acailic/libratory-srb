"""Create a Latin transcript and character-per-phone manifest from clean.tsv.

Vendored from adlinga/styletts2-76m-serbian at 5b451e8a938f94b4c38b6158fc72be74c67a0a09
(Apache-2.0). Every local change is marked `# Vendored change:` — see README.md.
"""

import argparse
from collections import Counter
import csv
import ctypes
import os  # Vendored change: the espeak link needs getuid
import json
from pathlib import Path
import re
import unicodedata

import espeakng_loader
from .normalize_serbian_numbers import normalize_numbers  # Vendored change: relative import


CYRILLIC = "абвгдђежзијклљмнњопрстћуфхцчџш"
LATIN = "a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š".split()
TRANSLITERATION = {
    ord(cyr): lat
    for cyr, lat in zip(CYRILLIC + CYRILLIC.upper(), LATIN + [x.title() for x in LATIN])
}
MULTI_PHONE_CODES = {
    "ts": "ʦ",
    "dz": "ʣ",
    "tʃ": "ʧ",
    "dʒ": "ʤ",
    "tɕ": "ʨ",
    "dʑ": "ʥ",
    "aː": "\ue000",
    "oʊ": "\ue001",
    "l̩": "\ue002",
}
STRESS = "ˈˌ"
PHONE_SYMBOLS = "abdefhijklmnoprstuvxzŋɐɑəɛɡɪɲʃʊʎʒʣʤʥʦʧʨ\ue000\ue001\ue002"
PUNCTUATION_SYMBOLS = '!"(),.:;?'
SPECIAL_TOKENS = ("<pad>", "<bos>", "<eos>", "<mask>", "<unk>")
TOKEN_TO_ID = {
    token: index
    for index, token in enumerate((*SPECIAL_TOKENS, " ", *PUNCTUATION_SYMBOLS, *STRESS, *PHONE_SYMBOLS))
}
PUNCTUATION = re.compile(r'([.,!?;:()"]+)')
SEPARATE_CYRILLIC = re.compile(r"([длн])(?=ж|ј)", re.I)
SEPARATE_PAIRS = {"дж", "лј", "нј"}
DZ_LETTER = re.compile("([ѕЅ])")


# Vendored change: espeak-ng keeps its data path in a fixed-size buffer, and a long venv path
# (167 characters in the audition) truncates it — every phonemiser call then dies with
# "Error processing file '…/phontab'" and the process exits with no Python error. The remedy is
# the short symlink scripts/synthesize_piper_tts.py uses, under this package's own name: Piper's
# link points at the data folder itself, this one at its parent, and two narration jobs must never
# re-point one link under each other.
def espeak_data_parent() -> Path:
    real_parent = Path(espeakng_loader.get_data_path()).parent
    link = Path(f"/tmp/libratory-espeak-sr-{os.getuid()}")
    if not (link.is_symlink() and link.resolve() == real_parent.resolve()):
        # The tts pool runs two narrators at once and either can land here. The link is made
        # under a name of its own and swapped in with one rename, so neither ever removes a link
        # the other has just made.
        temp = link.with_name(f"{link.name}.{os.getpid()}")
        try:
            temp.unlink(missing_ok=True)
            temp.symlink_to(real_parent)
            os.replace(temp, link)
        except OSError as exc:
            # Another narrator may have swapped in a link of its own a moment ago. If it points
            # where this one needs, the race resolved itself; anything else is a real failure.
            if link.is_symlink() and link.resolve() == real_parent.resolve():
                pass
            else:
                raise RuntimeError(f"Could not create the short espeak link {link} -> {real_parent}: {exc}") from exc
    return link


def latinize(text):
    return unicodedata.normalize("NFC", text).translate(TRANSLITERATION).replace("ѕ", "dz").replace("Ѕ", "Dz")


def protect_clusters(text):
    # These Cyrillic letter pairs encode two consonants. eSpeak merges
    # their Latin digraphs without a boundary, even in common exceptions.
    def insert_boundary(match):
        start = match.start()
        pair = text[start : start + 2].lower()
        return match[0] + "-" if pair in SEPARATE_PAIRS else match[0]

    return SEPARATE_CYRILLIC.sub(insert_boundary, text)


class SerbianG2P:
    def __init__(self):
        self.library = espeakng_loader.load_library()
        data_parent = espeak_data_parent()  # Vendored change: short link, see espeak_data_parent
        if self.library.espeak_Initialize(2, 0, str(data_parent).encode(), 0) <= 0:
            raise RuntimeError("Could not initialize eSpeak NG")
        if self.library.espeak_SetVoiceByName(b"sr") != 0:
            raise RuntimeError("Could not select the Serbian eSpeak NG voice")
        self.convert = self.library.espeak_TextToPhonemes
        self.convert.argtypes = [ctypes.POINTER(ctypes.c_char_p), ctypes.c_int, ctypes.c_int]
        self.convert.restype = ctypes.c_char_p

    def chunks(self, text):
        pointer = ctypes.c_char_p(text.encode("utf-8"))
        while pointer.value:
            result = self.convert(ctypes.byref(pointer), 1, 2 | (ord("|") << 8))
            if result:
                yield result.decode("utf-8")

    def phonemize(self, text, inventory, *, diagnostic=False):
        result = []
        for part in PUNCTUATION.split(text):
            if PUNCTUATION.fullmatch(part):
                result.append(part)
                continue
            for chunk in self.chunks(part):
                words = []
                for word in chunk.split():
                    encoded = []
                    for unit in filter(None, word.split("|")):
                        phone = unicodedata.normalize("NFC", unit.lstrip(STRESS))
                        stress = unit[: len(unit) - len(unit.lstrip(STRESS))]
                        if not phone:
                            raise ValueError(f"Stress without a phone in {text!r}")
                        code = MULTI_PHONE_CODES.get(phone, phone)
                        if not diagnostic and (len(code) != 1 or unicodedata.category(code)[0] == "M"):
                            raise ValueError(f"Unhandled eSpeak phone {phone!r} in {text!r}")
                        if inventory.setdefault(code, phone) != phone:
                            raise ValueError(f"Phone code collision for {code!r}")
                        encoded.append(stress + code)
                    if encoded:
                        words.append("".join(encoded))
                if words:
                    result.append(" ".join(words))
        return re.sub(r' +([.,!?;:)])', r'\1', " ".join(result))

    def phonemize_transcript(self, text, inventory, *, diagnostic=False):
        # Keep the original word boundaries when inserting the voiced affricate.
        parts = DZ_LETTER.split(text)
        encoded = []
        for index, part in enumerate(parts):
            if index % 2:
                encoded.append(MULTI_PHONE_CODES["dz"])
            else:
                latin = normalize_numbers(latinize(protect_clusters(part)))
                latin = re.sub(r"[+_]+", " ", latin).replace("/", " sleš ")
                phones = self.phonemize(latin, inventory, diagnostic=diagnostic)
                if phones and part[:1].isspace():
                    phones = " " + phones
                if phones and part[-1:].isspace():
                    phones += " "
                if not phones and part and part.isspace():
                    phones = " "
                encoded.append(phones)
        return " ".join("".join(encoded).split())

    # Vendored change: word timings map the words the voice speaks back to the ones written on the
    # page, so the phonemiser also answers the text it will speak — Latin script with numbers
    # expanded — separately from the phonemes. This is phonemize_transcript's non-phonemising half.
    def _readable(self, part):
        latin = normalize_numbers(latinize(protect_clusters(part)))
        return re.sub(r"[+_]+", " ", latin).replace("/", " sleš ")

    def spoken_text(self, text):
        parts = DZ_LETTER.split(text)
        encoded = []
        for index, part in enumerate(parts):
            if index % 2:
                # The ѕ the phonemes carry as one affricate; the written side transliterates to "dz"
                encoded.append("dz")
            else:
                readable = self._readable(part)
                if readable and part[:1].isspace():
                    readable = " " + readable
                if readable and part[-1:].isspace():
                    readable += " "
                if not readable and part and part.isspace():
                    readable = " "
                encoded.append(readable)
        return " ".join("".join(encoded).split())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    args = parser.parse_args()
    directory = args.dataset
    g2p = SerbianG2P()
    inventory = dict(zip(PHONE_SYMBOLS, PHONE_SYMBOLS))
    inventory.update({code: phone for phone, code in MULTI_PHONE_CODES.items()})
    frequencies = Counter()
    rows = []
    with (directory / "clean.tsv").open(encoding="utf-8-sig", newline="") as source:
        for speaker, filename, original in csv.reader(source, delimiter="\t", quoting=csv.QUOTE_NONE):
            original = unicodedata.normalize("NFC", original)
            if (speaker, filename) == ("client_id", "path"):
                continue
            latin = latinize(original)
            if any(c.isalpha() and "LATIN" not in unicodedata.name(c, "") for c in latin):
                raise ValueError(f"Non-Latin letter in {filename}: {latin!r}")
            phones = g2p.phonemize_transcript(original, inventory)
            if not phones:
                raise ValueError(f"Empty phone string for {filename}")
            unknown = set(phones).difference(TOKEN_TO_ID)
            if unknown:
                raise ValueError(f"Symbols outside the fixed tokenizer for {filename}: {sorted(unknown)!r}")
            relative_path = f"clips/{filename}"
            frequencies.update(phones)
            rows.append((speaker, relative_path, latin, phones, int((directory / relative_path).is_file()), "ok"))

    with (directory / "clean_g2p.tsv").open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, delimiter="\t", quotechar=None, quoting=csv.QUOTE_NONE, lineterminator="\n")
        writer.writerow(("speaker", "path", "text_latin", "phonemes", "audio_present", "status"))
        writer.writerows(rows)
    with (directory / "g2p_symbols.json").open("w", encoding="utf-8") as output:
        json.dump(
            {
                "backend": "eSpeak NG sr",
                "tokenizer_version": 1,
                "token_to_id": TOKEN_TO_ID,
                "phones": {
                    code: {"ipa": phone, "count": frequencies[code]}
                    for code, phone in sorted(inventory.items())
                },
                "stress_markers": list(STRESS),
                "other_symbols": [" ", *PUNCTUATION_SYMBOLS],
            },
            output,
            ensure_ascii=False,
            indent=2,
        )
        output.write("\n")
    print(f"{len(rows)} transcripts, {sum(row[-2] for row in rows)} with audio")
    print(dict(Counter(row[-1] for row in rows)))


if __name__ == "__main__":
    main()
