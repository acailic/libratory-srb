"""Standalone Serbian StyleTTS2 inference.

Vendored from adlinga/styletts2-76m-serbian at 5b451e8a938f94b4c38b6158fc72be74c67a0a09
(Apache-2.0). Every local change is marked `# Vendored change:` — see README.md.
"""
import argparse
import json
from pathlib import Path

import soundfile as sf
import torch
from safetensors.torch import load_file
from torch import nn
from transformers import AlbertConfig, AlbertModel

from .acoustic import TextEncoder, ProsodyPredictor, synthesize_with_style  # Vendored change: relative imports
from .Modules.istftnet import Decoder  # Vendored change: relative import
from .prepare_serbian_tts_g2p import SerbianG2P  # Vendored change: relative import
from .timings import Piece  # Vendored change: what render answers about each piece

ROOT = Path(__file__).resolve().parent
VOICES = ('dragana', 'fisherman', 'businessman', 'student', 'vendor', 'librarian', 'girl', 'instructor', 'presenter')
PAUSE_SAMPLES = 24000 // 5  # Vendored change: named, so the piece records can count the inter-piece pause


class SerbianTTS:
    def __init__(self, model_dir=ROOT, device="auto", weights_dir=None):  # Vendored change: weights_dir — the weights' directory
        root = Path(model_dir)
        # Vendored change: the weights live in the hub cache (weights_dir); the code and the three
        # small configs are vendored beside this file and always come from the package itself.
        weights = Path(weights_dir) if weights_dir else root
        self.device = torch.device(("cuda" if torch.cuda.is_available() else "cpu") if device == "auto" else device)
        config = json.loads((root / "config.json").read_text(encoding="utf-8"))
        self.sample_rate = config["sample_rate"]
        self.ids = json.loads((root / "vocabulary.json").read_text(encoding="utf-8"))["token_to_id"]
        bert_config = AlbertConfig.from_json_file(str(root / "plbert.json"))
        self.max_phones = bert_config.max_position_embeddings - 2
        hidden = config["hidden_dim"]
        self.net = nn.ModuleDict({
            "bert": AlbertModel(bert_config, add_pooling_layer=False),
            "bert_encoder": nn.Linear(bert_config.hidden_size, hidden),
            "text_encoder": TextEncoder(hidden, 5, config["n_layer"], config["n_token"]),
            "predictor": ProsodyPredictor(config["style_dim"], hidden, config["n_layer"],
                                          config["max_dur"], config["dropout"]),
            "decoder": Decoder(dim_in=hidden, style_dim=config["style_dim"], dim_out=config["n_mels"],
                               **config["decoder"]),
        })
        self.net.load_state_dict(load_file(str(weights / "model.safetensors")), strict=True)
        self.net.to(self.device).eval()
        self.styles = {voice: load_file(str(weights / "voices" / f"{voice}.safetensors"))["style"].to(self.device)
                       for voice in VOICES}
        self.g2p = SerbianG2P()

    # Vendored change: the phoneme pieces the audio is built from, answerable without rendering —
    # the narrator phonemises a chunk first (where unspeakable text raises) and renders after.
    def phonemize(self, value, *, phonemes=False):
        phones = (value if phonemes else self.g2p.phonemize_transcript(value, {})).strip()
        if not phones:
            raise ValueError("Enter Serbian text or phonemes.")
        unknown = sorted(set(phones) - self.ids.keys())
        if unknown:
            raise ValueError(f"Unsupported phoneme symbols: {unknown!r}")
        pieces = []
        while len(phones) > self.max_phones:
            cut = phones.rfind(" ", 0, self.max_phones + 1)
            if cut <= 0:
                raise ValueError("Phoneme sequence exceeds the context length without a word break.")
            pieces.append(phones[:cut])
            phones = phones[cut:].lstrip()
        pieces.append(phones)
        return pieces

    @torch.inference_mode()
    def render(self, pieces, voice="dragana", *, with_timing=False):
        """(audio, piece records) for phoneme pieces.

        Each piece is one forward pass; the model's own 4800-sample pause between over-long pieces
        is inserted here, so the piece records stay true to the audio they describe. The records
        carry each piece's tokens, per-token durations and sample count — what timings.timed_pieces
        turns into word-timing positions. The peak normalisation of the concatenated audio scales
        every sample alike, so it moves no timing.
        """
        if voice not in self.styles:
            raise ValueError(f"Unknown voice {voice!r}. Choose from {', '.join(VOICES)}.")
        audio, records, start = [], [], 0
        for index, piece in enumerate(pieces):
            ids = [self.ids["<bos>"], *(self.ids[c] for c in piece), self.ids["<eos>"]]
            tokens = torch.tensor([ids], device=self.device)
            lengths = torch.tensor([len(ids)], device=self.device)
            mask = torch.zeros_like(tokens, dtype=torch.bool)
            text = self.net.text_encoder(tokens, lengths, mask)
            bert = self.net.bert(tokens, attention_mask=(~mask).int()).last_hidden_state
            prosody = self.net.bert_encoder(bert).transpose(-1, -2)
            if with_timing:
                signal, durations = synthesize_with_style(self.net, text, prosody, lengths, mask,
                                                          self.styles[voice], return_durations=True)
            else:
                signal = synthesize_with_style(self.net, text, prosody, lengths, mask, self.styles[voice])
            signal = signal.flatten().cpu()
            if not torch.isfinite(signal).all() or signal.abs().max() < 1e-5:
                raise RuntimeError("The model produced invalid or silent audio.")
            audio.append(signal)
            if with_timing:
                records.append(Piece(tokens=["<bos>", *piece, "<eos>"], durations=durations.tolist(),
                                     samples=len(signal), start=start))
            if index < len(pieces) - 1:
                audio.append(torch.zeros(PAUSE_SAMPLES))
            start += len(signal) + PAUSE_SAMPLES
        signal = torch.cat(audio)
        signal = signal / signal.abs().max().clamp_min(1)
        return (signal, records if with_timing else None)

    def synthesize(self, value, voice="dragana", *, phonemes=False):
        if voice not in self.styles:
            raise ValueError(f"Unknown voice {voice!r}. Choose from {', '.join(VOICES)}.")
        return self.render(self.phonemize(value, phonemes=phonemes), voice)[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--text")
    inputs.add_argument("--phonemes", help="Use model phoneme codes directly")
    parser.add_argument("--voice", choices=VOICES, default=VOICES[0])
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    parser.add_argument("--output", type=Path, default=Path("speech.wav"))
    args = parser.parse_args()
    if args.device == "cpu" or (args.device == "auto" and not torch.cuda.is_available()):
        torch.set_num_threads(min(4, torch.get_num_threads()))
    tts = SerbianTTS(device=args.device)
    audio = tts.synthesize(args.text if args.text is not None else args.phonemes, args.voice,
                           phonemes=args.phonemes is not None)
    sf.write(args.output, audio.numpy(), tts.sample_rate)
    print(args.output)


if __name__ == "__main__":
    main()
