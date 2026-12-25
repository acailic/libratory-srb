"""Sample positions for the model's per-phoneme durations — the bridge from acoustics to words.

StyleTTS2 predicts one duration (in frames) per phoneme token and builds the audio from them, so
the frames are the clock: 600 samples per frame, measured with no drift over a sentence in the
audition. timed_pieces turns what the renderer answered about each piece — its tokens, durations
and sample count — into the (phoneme, start sample, end sample) triples scripts/phoneme_words.py
aligns words against, and page_words carries the aligned words' times back onto the tokens the
page shows. Standard library only, so it is testable with any python3.
"""

from collections import namedtuple

SAMPLES_PER_FRAME = 600

# The phonemiser encodes three phones espeak spells as digraphs (aː, oʊ, l̩) into private-use code
# points the tokenizer was trained on (prepare_serbian_tts_g2p.py MULTI_PHONE_CODES). The word
# aligner keeps only alphabetic characters, and a private-use code point is none — so the codes are
# decoded back to their IPA, on the audio's tokens and on each word's own phonemes alike.
PUA_TO_IPA = {"\ue000": "aː", "\ue001": "oʊ", "\ue002": "l̩"}

# What the renderer answers about one piece: the phoneme tokens the audio was built from (<bos>
# first, <eos> last), one duration in frames per token, the samples the piece produced, and where
# the piece sits in the chunk's audio — the model's own 4800-sample pause between pieces is counted
# in `start`.
Piece = namedtuple("Piece", "tokens durations samples start")


def to_ipa(phonemes):
    return "".join(PUA_TO_IPA.get(c, c) for c in phonemes)


def key_text(tokens, latinize):
    """The chunk's written words, transliterated the way the phonemiser sees them.

    written_word_spans pairs written and spoken tokens by their letters, and Cyrillic Књига never
    equals Latin Knjiga: without this, every word of a Cyrillic chunk falls into one stretch with
    its time shared out evenly — and still passes the thresholds. The original tokens go back into
    the words before the timings are written; this is only the alignment key.
    """
    return " ".join(latinize(token) for token in tokens)


def page_words(tokens, rewritten, words):
    """The chunk's own tokens, each carrying the time of the rewritten words made from it.

    chunk_words (phoneme_words.py) answers one word per token of the *rewritten* text — what the
    voice was given, word for word with the text it speaks — and `rewritten`
    (text_guard.rewrite_tokens) says which written tokens each of them came from. A written
    token's time runs from the start of its first word to the end of its last: "25°C" covers the
    four words the voice says for it. A token the rewrite dropped whole sits at the end of the word
    before it, taking no time, and never counts against the aligner's thresholds, which saw only
    the rewritten tokens. tokens is the chunk's own `split()`, in order.
    """
    if len(rewritten) != len(words):
        raise ValueError(f"{len(rewritten)} rewritten tokens for {len(words)} aligned words")
    spans = {}
    for word, (_token, sources) in zip(words, rewritten):
        for source in sources:
            start, end = spans.get(source, (word["startMs"], word["endMs"]))
            spans[source] = min(start, word["startMs"]), max(end, word["endMs"])
    page = []
    previous_end = 0
    for index, token in enumerate(tokens):
        span = spans.get(index)
        if span is None:
            start = end = previous_end
        elif index > 0 and spans.get(index - 1) == span:
            # The second of two written tokens one rewritten word was made from — the halves of a
            # split word, or the two tokens of a degree sign: it takes the whole word's time, not
            # what is left after the first half took it
            start, end = span
        else:
            start, end = max(span[0], previous_end), max(span[1], previous_end)
        page.append({
            "text": token,
            "after": " " if index < len(tokens) - 1 else "",
            "startMs": start,
            "endMs": end,
        })
        previous_end = end
    return page


def timed_pieces(pieces):
    """(phoneme, start sample, end sample) for every phoneme token, chunk-relative.

    The per-frame sample count is measured across the whole chunk (samples over durations); it
    must stay within ±1 of SAMPLES_PER_FRAME or the durations do not describe the audio, and there
    are no timings — the chunk falls back to sentence highlighting, as an engine without word
    timings does. <bos> and <eos> take frames — the clock runs over them — but name no phoneme.
    """
    if not pieces:
        return []
    # Each piece's two lists must agree before anything is zipped: zip stops at the shorter one,
    # and a producer that dropped a token or a duration would shift every phoneme after it while
    # every word still matched by sound.
    if any(len(piece.tokens) != len(piece.durations) or not sum(piece.durations) or not piece.samples for piece in pieces):
        return []
    total_frames = sum(sum(piece.durations) for piece in pieces)
    total_samples = sum(piece.samples for piece in pieces)
    per_frame = total_samples / total_frames
    if abs(per_frame - SAMPLES_PER_FRAME) > 1:
        return []
    timed = []
    for piece in pieces:
        clock = 0
        for token, duration in zip(piece.tokens, piece.durations):
            if token not in ("<bos>", "<eos>"):
                timed.append((
                    to_ipa(token),
                    piece.start + round(clock * per_frame),
                    piece.start + round((clock + duration) * per_frame),
                ))
            clock += duration
    return timed
