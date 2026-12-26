#!/usr/bin/env python3
"""Serbian narrator: StyleTTS2-76M (adlinga/styletts2-76m-serbian), nine preset voices, 24 kHz.

The same contract as the other narrator scripts (synthesize_mms_tts.py): JSON events on stdout
(chunks, progress, done — plus a notice when a chunk had to be rewritten, and when a chunk will be
highlighted as a whole because its words could not be timed), chunks separated by \f in the input
file, audio streamed into <output>.partial and renamed when whole, resume from the chunk files,
HF_HUB_OFFLINE=1 set by the caller. Word timings come from the model's own per-phoneme durations:
scripts/sr_styletts2/timings.py places them, scripts/phoneme_words.py aligns the words on a
transliterated copy of the chunk's rewritten tokens so Cyrillic text places too, and timings.py
folds their times back onto the page's own tokens. No --speed: the model has no speed parameter.
"""

import argparse
import json
import os
import sys
import warnings
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

# The model's load prints two torch warnings on stderr, every run: weight_norm's FutureWarning and
# the LSTM dropout UserWarning (the predictor stacks dropout on a one-layer LSTM). The server
# buffers stderr and turns it into the job's error only on a non-zero exit, so they would sit at
# the top of every real failure's message. Silenced by message, never a blanket ignore.
warnings.filterwarnings("ignore", message=r"`torch\.nn\.utils\.weight_norm` is deprecated")
warnings.filterwarnings("ignore", message=r"dropout option adds dropout after all but last recurrent layer")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chunk_io import load_existing_chunk, read_chunks, write_chunk_manifest, write_chunk_words  # noqa: E402
# The repo and revision are models.py's alone — the bundle status and this narrator must name the
# same snapshot, or a status of "installed" could sit over a narrator that fails offline
from models import SR_REPO, SR_REVISION  # noqa: E402
from phoneme_words import chunk_words  # noqa: E402
from sr_styletts2.prepare_serbian_tts_g2p import latinize  # noqa: E402
from sr_styletts2.serbian_tts import SerbianTTS, VOICES  # noqa: E402
from sr_styletts2.text_guard import Unspeakable, rewrite_tokens, speakable  # noqa: E402
from sr_styletts2.timings import SAMPLES_PER_FRAME, key_text, page_words, timed_pieces, to_ipa  # noqa: E402

PAUSE_MS = 250
BREAK_MS = 500  # a chunk with nothing to say — a scene break — is this much silence
SEED = 0
MISSING = "The Serbian narrators are not downloaded — open the voice picker's Serbian pane and press Download (about 305 MB, once)"


def select_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def weight_dir(local_only: bool) -> Path:
    """The cached snapshot holding model.safetensors and the voice files, at the pinned revision.

    Every voice file is resolved, not just the one being read: SerbianTTS loads all nine styles,
    and a hand-run without HF_HUB_OFFLINE would otherwise download one voice and die with a raw
    file error on the second.
    """
    from huggingface_hub import hf_hub_download

    try:
        model_path = Path(hf_hub_download(SR_REPO, "model.safetensors", revision=SR_REVISION, local_files_only=local_only))
        for name in VOICES:
            hf_hub_download(SR_REPO, f"voices/{name}.safetensors", revision=SR_REVISION, local_files_only=local_only)
    except Exception as exc:
        raise RuntimeError(MISSING) from exc
    return model_path.parent


def main() -> None:
    parser = argparse.ArgumentParser(description="Synthesize Serbian text to WAV using StyleTTS2-76M")
    parser.add_argument("--input", required=True, help="Path to chunked input text file")
    parser.add_argument("--output", required=True, help="Path to output WAV file")
    parser.add_argument("--voice", required=True, help="Voice name (one of the nine preset voices)")
    parser.add_argument("--chunks-dir", default=None, help="Optional directory to persist per-chunk WAV previews")
    args = parser.parse_args()

    if args.voice not in VOICES:
        raise RuntimeError(f"Unsupported Serbian StyleTTS2 voice: {args.voice}")

    local_only = os.environ.get("HF_HUB_OFFLINE") == "1"
    device = select_device()
    if device.type == "cpu":
        torch.set_num_threads(min(4, torch.get_num_threads()))

    package_root = Path(__file__).resolve().parent / "sr_styletts2"
    tts = SerbianTTS(model_dir=package_root, device=device, weights_dir=weight_dir(local_only))
    sample_rate = tts.sample_rate

    def phonemize_word(token: str) -> str:
        # A word that fails alone has no phonemes to place; it costs its place, not the chunk
        try:
            return to_ipa(tts.g2p.phonemize_transcript(token, {}))
        except Exception:
            return ""

    def read(value):
        return tts.phonemize(value), tts.g2p.spoken_text(value)

    chunks = read_chunks(args.input)
    if args.chunks_dir:
        write_chunk_manifest(args.chunks_dir, chunks)
    print(json.dumps({"type": "chunks", "total": len(chunks)}), flush=True)

    if not chunks:
        raise RuntimeError("No audio chunks were produced")

    silence = np.zeros(int(sample_rate * PAUSE_MS / 1000), dtype=np.float32)
    # Streamed to disk rather than held: a long chapter's float32 audio runs to a gigabyte
    partial_output = args.output + ".partial"
    total_samples = 0
    out = sf.SoundFile(partial_output, "w", samplerate=sample_rate, channels=1, format="WAV")

    for index, chunk in enumerate(chunks, start=1):
        # A chunk spoken before word timings existed is spoken again; the model re-reads it in well under a second
        waveform = load_existing_chunk(args.chunks_dir, index, needs_words=True)
        if waveform is None:
            # One seed per chunk: a resumed run reads the same chapter the first one did
            torch.manual_seed(SEED + index)
            try:
                pieces, spoken, rewritten = speakable(chunk, read)
            except Unspeakable as exc:
                # The job's error must say which chunk of the chapter failed
                raise RuntimeError(f"Chunk {index}: {exc}") from exc
            if rewritten:
                print(json.dumps({"type": "notice", "message": f"Chunk {index} rewritten for the Serbian voice: {rewritten}"}), flush=True)
            words = []
            if not pieces:
                # Nothing in this chunk is there to say — a scene break, a line of punctuation. It is
                # a pause, not a failure: a chunk with no audio would leave the whole chapter without
                # a sync map (buildSyncMapFromChunks refuses a chunk of no length).
                waveform = np.zeros(int(sample_rate * BREAK_MS / 1000), dtype=np.float32)
            else:
                signal, records = tts.render(pieces, args.voice, with_timing=True)
                if device.type == "mps":
                    # Each chunk is a new shape, and the MPS allocator otherwise caches every freed buffer
                    torch.mps.empty_cache()
                waveform = signal.numpy()
                timed = timed_pieces(records)
                reason = ""
                if not timed:
                    # A wrong constant or a drifting model would do this to every chunk of every book,
                    # so the measurement is named rather than the conclusion claimed
                    frames = sum(sum(record.durations) for record in records)
                    samples = sum(record.samples for record in records)
                    reason = f"its {frames} frames of phonemes do not fit its {samples} samples at {SAMPLES_PER_FRAME} a frame"
                else:
                    try:
                        # Aligned on the rewritten tokens — the text the voice was given, word for word
                        # with what it speaks; Cyrillic Књига never equals Latin Knjiga by letter, so on
                        # a transliterated copy. Their times are folded back onto the page's own tokens,
                        # so the sync map carries the book's words: aligned on those directly, a word
                        # the rewrite inserted ("i po" for ½) can pair with a written "i" and take its
                        # time, and a token the rewrite dropped counts as a word that was not placed.
                        rewritten = rewrite_tokens(chunk)
                        aligned = chunk_words(key_text([token for token, _ in rewritten], latinize), spoken, phonemize_word, timed, sample_rate)
                        if aligned:
                            words = page_words(chunk.split(), rewritten, aligned)
                        else:
                            reason = "too few of its words matched the audio's phonemes"
                    except Exception as exc:  # timings are a bonus; a failure costs them, not the chapter
                        reason = f"aligning its words failed ({type(exc).__name__}: {exc})"
                        words = []
                if reason:
                    # On stdout with the other events: the server shows stderr only on a failed run
                    print(json.dumps({"type": "notice", "message": f"Chunk {index} will be highlighted as a whole, without word timings: {reason}"}), flush=True)

            # Written only when the chunk was spoken here: a chunk resumed from the directory keeps
            # the words it was given then
            if args.chunks_dir:
                os.makedirs(args.chunks_dir, exist_ok=True)
                sf.write(os.path.join(args.chunks_dir, f"chunk-{index:03d}.wav"), waveform, sample_rate)
                write_chunk_words(args.chunks_dir, index, words)

        out.write(waveform)
        total_samples += len(waveform)
        if index < len(chunks):
            out.write(silence)
            total_samples += len(silence)

        total_seconds = round(total_samples / sample_rate, 1)
        print(json.dumps({"type": "progress", "chunk": index, "totalChunks": len(chunks), "audioSeconds": total_seconds}), flush=True)

    out.close()
    os.replace(partial_output, args.output)
    total_seconds = round(total_samples / sample_rate, 1)
    print(json.dumps({"type": "done", "audioSeconds": total_seconds, "chunks": len(chunks)}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)
