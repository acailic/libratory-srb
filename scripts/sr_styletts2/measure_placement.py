#!/usr/bin/env python3
"""Development measurement: how many words the Serbian narrator places a time on.

    measure_placement.py --passages DIR [--voice dragana] [--device auto] [--weights DIR]

Development only — never imported by product code. Chunks each passage the way the server chunks
Serbian text (180/40 over sentences on blank-line paragraphs — a Python stand-in for
lib/tts-chunks.ts), speaks every chunk exactly as scripts/synthesize_sr_tts.py does
(speakable -> render -> timed_pieces -> chunk_words on the rewritten tokens -> page_words), and
answers one JSON line per passage: chunks, chunks whose word timings survived the reliability
thresholds, the share of the page's lettered tokens a time was placed on, matchedShare — the
share of the rewritten tokens an equal opcode really matched, which a replace block's
evenly-shared stretches cannot fake — and the realtime factor: audio seconds over the time of
the whole loop. The loop is the narrator's work plus this script's own diagnostic passes, and it
leaves out the narrator's quarter-second pause between chunks, so the factor reads a little lower
than the narrator alone. A first line carries the device, the versions and the platform. Wikisource
page furniture is stripped first — {{templates}}, [[links]], external links (the label stays),
<poem>, '''bold''', categories, and <center> blocks whole. The passages do not go through
lib/normalizer.ts, so this is an approximation of what the server would hand the voice; on plain
prose the stripping is a no-op.
"""

import argparse
import difflib
import json
import platform
import re
import sys
import time
from pathlib import Path

import torch

# Two parents from this file is scripts/, where phoneme_words.py, models.py and the sr_styletts2
# package all live.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from phoneme_words import _HAS_LETTER, _IS_WORD, _key, chunk_words, spoken_word_spans, written_word_spans  # noqa: E402
from sr_styletts2.prepare_serbian_tts_g2p import latinize  # noqa: E402
from sr_styletts2.serbian_tts import VOICES, SerbianTTS  # noqa: E402
from sr_styletts2.text_guard import rewrite_tokens, speakable  # noqa: E402
from sr_styletts2.timings import key_text, page_words, timed_pieces, to_ipa  # noqa: E402
from models import SR_REPO, SR_REVISION  # noqa: E402

_WIKI_BLOCK = re.compile(r"<center\b[^>]*>.*?</center>", re.S | re.I)
_WIKI_TEMPLATES = re.compile(r"\{\{[^{}]*\}\}")
_WIKI_LINK = re.compile(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]")
_WIKI_EXTERNAL_LABEL = re.compile(r"\[https?://[^\s\]]+\s+([^\]]*)\]", re.I)
_WIKI_EXTERNAL_BARE = re.compile(r"\[https?://[^\s\]]+\]", re.I)
_WIKI_CATEGORY = re.compile(r"\[\[Категорија:[^\]]*\]\]")
_WIKI_COMMENT = re.compile(r"<!--.*?-->", re.S)
_WIKI_REF = re.compile(r"<ref[^>]*>.*?</ref>", re.S | re.I)
_WIKI_REF_SELF = re.compile(r"<ref[^>]*/>", re.I)
_WIKI_TAG = re.compile(r"</?(?:center|poem|small|big|div|span|blockquote|gallery|score)\b[^>]*>", re.I)
_WIKI_EMPHASIS = re.compile(r"'{2,}")
_WIKI_HEADING = re.compile(r"^=+\s*.*?\s*=+\s*$", re.M)
_SENTENCE = re.compile(r"[^.!?]+(?:[.!?]+|$)")


def strip_wiki(text):
    """Wikisource wikitext down to what a reader sees on the page.

    A <center> block goes whole: it is a heading plate or a scene break the server's own text
    would carry differently. An external link keeps its label and loses its address.
    """
    text = _WIKI_BLOCK.sub("", text)
    while "{{" in text:
        stripped = _WIKI_TEMPLATES.sub("", text)
        if stripped == text:
            break
        text = stripped
    text = _WIKI_COMMENT.sub("", text)
    text = _WIKI_REF.sub("", text)
    text = _WIKI_REF_SELF.sub("", text)
    text = _WIKI_TAG.sub("", text)
    text = _WIKI_CATEGORY.sub("", text)
    text = _WIKI_LINK.sub(r"\1", text)
    text = _WIKI_EXTERNAL_LABEL.sub(r"\1", text)
    text = _WIKI_EXTERNAL_BARE.sub("", text)
    text = _WIKI_EMPHASIS.sub("", text)
    text = _WIKI_HEADING.sub("", text)
    return text


def chunk_like_the_server(text, max_chars=180, min_chars=40):
    """A Python stand-in for lib/tts-chunks.ts with the Serbian limits: chunks never cross a blank
    line; a unit shorter than min_chars joins its neighbour while the two fit in max_chars."""
    chunks = []
    for paragraph in re.split(r"\n\s*\n", text):
        paragraph = re.sub(r"\s+", " ", paragraph).strip()
        if not re.search(r"[^\W_]", paragraph):  # letters or digits, as the server's /[\p{L}\p{N}]/u
            continue
        units = []
        for sentence in _SENTENCE.findall(paragraph):
            sentence = sentence.strip()
            if len(sentence) <= max_chars:
                if sentence:
                    units.append(sentence)
            else:
                current = ""
                for word in sentence.split():
                    candidate = f"{current} {word}" if current else word
                    if len(candidate) <= max_chars:
                        current = candidate
                    else:
                        if current:
                            units.append(current)
                        current = word
                if current:
                    units.append(current)
        merged = []
        for unit in units:
            prev = merged[-1] if merged else None
            if prev is not None and (len(prev) < min_chars or len(unit) < min_chars) and len(prev) + 1 + len(unit) <= max_chars:
                merged[-1] = f"{prev} {unit}"
            else:
                merged.append(unit)
        chunks.extend(merged)
    return chunks


def select_device() -> torch.device:
    """Where the narrator would run here: CUDA, then MPS, then the CPU."""
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def weight_dir():
    """The cached snapshot holding every file the narrator reads, at the pinned revision.

    Every voice file is resolved, not only the model: SerbianTTS loads all nine styles, so a
    missing one is this script's error too, found here by name.
    """
    from huggingface_hub import hf_hub_download

    model_path = Path(hf_hub_download(SR_REPO, "model.safetensors", revision=SR_REVISION, local_files_only=True))
    for name in VOICES:
        hf_hub_download(SR_REPO, f"voices/{name}.safetensors", revision=SR_REVISION, local_files_only=True)
    return model_path.parent


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--passages", required=True, type=Path)
    parser.add_argument("--voice", default="dragana")
    parser.add_argument("--device", default="auto")
    parser.add_argument("--weights", default=None, help="Weights dir; default is the hub cache at the pinned revision")
    args = parser.parse_args()

    device = torch.device(args.device) if args.device != "auto" else select_device()
    if device.type == "cpu":
        torch.set_num_threads(min(4, torch.get_num_threads()))
    weights = Path(args.weights) if args.weights else weight_dir()
    tts = SerbianTTS(model_dir=Path(__file__).resolve().parent, device=device, weights_dir=weights)

    import transformers
    import numpy

    # The heading of the table in the README is written from this line, never from memory
    print(json.dumps({
        "device": device.type,
        "platform": platform.platform(),
        "torch": torch.__version__,
        "transformers": transformers.__version__,
        "numpy": numpy.__version__,
    }), flush=True)

    def phonemize_word(token):
        try:
            return to_ipa(tts.g2p.phonemize_transcript(token, {}))
        except Exception:
            return ""

    for passage in sorted(args.passages.glob("*.txt")):
        text = strip_wiki(passage.read_text(encoding="utf-8"))
        chunks = chunk_like_the_server(text)
        total_words = placed_words = matched_words = rewritten_words = with_timings = silent = 0
        audio_seconds = 0.0
        failures = []
        started = time.perf_counter()
        for index, chunk in enumerate(chunks, start=1):
            # Counted before anything can raise: a chunk the guard cannot speak still has words,
            # and they belong in the share's denominator
            page_tokens = chunk.split()
            page_lettered = [i for i, t in enumerate(page_tokens) if _IS_WORD.search(t)]
            total_words += len(page_lettered)
            try:
                # One seed per chunk, as the narrator seeds it
                torch.manual_seed(index)
                pieces, spoken, rewritten_notice = speakable(chunk, lambda value: (tts.phonemize(value), tts.g2p.spoken_text(value)))
                if not pieces:
                    # Nothing to say — a scene break: the narrator writes half a second of silence
                    # and no words; such a chunk has no lettered token either
                    silent += 1
                    continue
                signal, records = tts.render(pieces, args.voice, with_timing=True)
                if device.type == "mps":
                    # As the narrator does after every chunk: each chunk is a new shape, and the
                    # MPS allocator otherwise caches every freed buffer
                    torch.mps.empty_cache()
                audio_seconds += len(signal) / tts.sample_rate
                timed = timed_pieces(records)
                # The narrator's chain: chunk_words on the rewritten tokens — the text the voice was
                # given — then page_words folds their times onto the page's own tokens
                rewritten = rewrite_tokens(chunk)
                written_tokens = [token for token, _ in rewritten]
                # The alignment key the narrator aligns on: the rewritten tokens transliterated,
                # because the spoken text is Latin and Cyrillic Књига never equals Latin Knjiga by
                # letter (key_text + latinize, as chunk_words receives them in synthesize_sr_tts.py)
                key_tokens = key_text(written_tokens, latinize).split()
                spoken_tokens = spoken.split()
                word_phonemes = [phonemize_word(t) if _HAS_LETTER.search(t) else None for t in spoken_tokens]
                spoken_spans, sound_match = spoken_word_spans(word_phonemes, timed)
                spans = written_word_spans(key_tokens, spoken_tokens, spoken_spans)
                lettered = [i for i, t in enumerate(key_tokens) if _IS_WORD.search(t)]
                placed = sum(spans[i] is not None for i in lettered)
                # "Placed" here counts the evenly-shared stretches a replace block hands out, which
                # time nothing. The share of rewritten tokens an equal opcode really matched is the
                # number that cannot be faked by a key that matched nothing. Only lettered tokens
                # count towards it: a punctuation-only token has an empty key, matches any other
                # empty key, and would inflate the share past the placed one.
                matcher = difflib.SequenceMatcher(
                    None, [_key(t) for t in key_tokens], [_key(t) for t in spoken_tokens], autojunk=False)
                lettered_set = set(lettered)
                matched_words += sum(
                    1 for tag, i1, i2, _j1, _j2 in matcher.get_opcodes() if tag == "equal"
                    for i in range(i1, i2) if i in lettered_set)
                rewritten_words += len(lettered)
                aligned = chunk_words(key_text(written_tokens, latinize), spoken, phonemize_word, timed, tts.sample_rate)
                if aligned:
                    page = page_words(page_tokens, rewritten, aligned)
                    placed_words += sum(page[i]["endMs"] > page[i]["startMs"] for i in page_lettered)
                    with_timings += 1
                elif page_lettered:
                    # soundMatch is the share of the spoken words' sounds found in the audio — the
                    # 0.7 floor chunk_words applies; it is not the table's matched share
                    failures.append({"chunk": index, "soundMatch": round(sound_match, 3), "placed": f"{placed}/{len(lettered)}", "rewritten": rewritten_notice})
            except Exception as exc:
                failures.append({"chunk": index, "error": f"{type(exc).__name__}: {exc}"})
        share = placed_words / total_words if total_words else 0.0
        matched_share = matched_words / rewritten_words if rewritten_words else 0.0
        seconds = time.perf_counter() - started
        print(json.dumps({
            "passage": passage.name,
            "chunks": len(chunks),
            "withTimings": with_timings,
            "silent": silent,
            "words": total_words,
            "placed": placed_words,
            "share": round(share, 4),
            "rewrittenWords": rewritten_words,
            "matchedShare": round(matched_share, 3),
            "audioSeconds": round(audio_seconds, 1),
            "loopSeconds": round(seconds, 1),
            "realtime": round(audio_seconds / seconds, 1) if seconds else 0.0,
            "failures": failures,
        }), flush=True)


if __name__ == "__main__":
    main()
