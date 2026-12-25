# scripts/sr_styletts2

Vendored from [adlinga/styletts2-76m-serbian](https://huggingface.co/adlinga/styletts2-76m-serbian)
at `5b451e8a938f94b4c38b6158fc72be74c67a0a09` (published 2026-11-30; vendored 2026-12-24). The
weights and the release code are Apache-2.0, the StyleTTS2-derived code is MIT (see
`LICENSE-StyleTTS2`), the training data is CC-BY-4.0; `NOTICE` travels with the package. The
narrator that runs it is `scripts/synthesize_sr_tts.py`; the bundle that downloads the weights is
`serbian` in `scripts/models.py`.

Byte-identical to upstream: `acoustic.py`, `Modules/istftnet.py`, `Modules/utils.py`,
`normalize_serbian_numbers.py`, `config.json`, `plbert.json`, `vocabulary.json`, `LICENSE`,
`LICENSE-StyleTTS2`, `NOTICE`. `Modules/__init__.py` is an empty file added so `Modules` is a
regular subpackage; upstream ships it as a namespace package.

Local changes (each marked `# Vendored change:` in the file):

- `prepare_serbian_tts_g2p.py`: the phonemiser reaches espeak through the short symlink
  `espeak_data_parent()` makes (`/tmp/libratory-espeak-sr-<uid>`), because espeak-ng keeps its
  data path in a fixed-size buffer and a long venv path truncates it — measured at 167 characters
  in the audition, every call dies with `Error processing file '…/phontab'` and no Python error.
  `SerbianG2P.spoken_text`/`_readable` answer the text the voice will speak — Latin script with
  numbers expanded — separately from the phonemes, which is what maps spoken words back to
  written ones for the word timings. Imports are relative so the package imports as
  `sr_styletts2`. Upstream's clean.tsv CLI stays; it is inert.
- `serbian_tts.py`: weights load from `weights_dir` (the hub cache) while the code and configs
  come from the package itself; `phonemize`/`render` split the upstream `synthesize` so the
  narrator can phonemise first (where unspeakable text raises) and render after, and `render`
  answers each piece's tokens and durations, inserting the model's 4800-sample pause between
  pieces itself so the timings stay true. Imports are relative. Upstream's command-line `main()`
  is carried for provenance and does not run here: its imports are relative and no weights sit
  beside the package. `scripts/synthesize_sr_tts.py` is the entry point, and the phonemiser's short
  link (`os.getuid`, `/tmp`) makes the engine POSIX-only.

Written for Libratory, not upstream: `text_guard.py` (the protective layer in front of the
phonemiser), `timings.py` (per-phoneme durations to word-timing positions), `measure_placement.py`
(development measurement, never imported by product code).
