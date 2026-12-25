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

## Placement measurement (2026-12-25, MPS on an Apple M5; main .venv: torch 2.13.0,
transformers 4.57.6, numpy 1.26.4 — from the header line the script prints)

Over the audition passages, every chunk spoken the way `synthesize_sr_tts.py` speaks it. The two
Wikisource pieces are stripped of their page furniture by `measure_placement.py` — templates,
links, `<center>` blocks whole — but they do not go through `lib/normalizer.ts`, so the text is an
approximation of what the server would hand the voice:

| Passage | Chunks | Chunks with word timings | Words placed | Share | Matched share | Realtime |
| --- | --- | --- | --- | --- | --- | --- |
| hr-latn | 14 | 14 | 208/208 | 1.0 | 1.0 | 10.9 |
| sr-cyrl | 14 | 14 | 256/256 | 1.0 | 1.0 | 11.5 |
| sr-latn | 14 | 14 | 256/256 | 1.0 | 1.0 | 8.8 |
| sr-stradija | 330 | 329 | 4518/4520 | 0.9996 | 1.0 | 11.4 |
| sr-vodja | 248 | 248 | 3780/3780 | 1.0 | 1.0 | 12.8 |
| stress-hr-latn | 6 | 6 | 74/74 | 1.0 | 0.811 | 12.6 |
| stress-sr-cyrl | 5 | 5 | 74/74 | 1.0 | 0.811 | 12.2 |
| stress-sr-latn | 5 | 5 | 74/74 | 1.0 | 0.811 | 9.7 |

The `hr` rows are Croatian text through the Serbian voice — recorded for the record, not a
pass/fail. A word is a token with a letter or a digit in it. Words placed and Share count the
page's own tokens, after `page_words` folded the rewritten tokens' times back onto them. Matched
share is taken over the *rewritten* tokens — the text the voice was given — and is the part of
them an equal opcode really matched; the difference is the evenly-shared stretches a replace block
hands out (a number the voice says in several words). One chunk of the whole run lost its word
timings — sr-stradija chunk 117, `— А ти?`: in context the voice reduces the conjunction to `ɐ`,
while the word phonemised alone is `ˈa`, so that word matched none of the audio's phonemes and the
share of its sounds found in the audio fell to 0.667 against the 0.7 floor `chunk_words` applies
(a different quantity from the table's matched share). It is the run's two unplaced words, and the
narrator announces such a chunk and highlights it as a whole.

Realtime is audio seconds over the time of the whole loop — the guard, the phonemiser, the
renderer, the per-chunk `empty_cache` the narrator makes on MPS and the word alignment, plus this
script's own diagnostic passes, which phonemise every spoken word once more — with the model
already loaded and without the narrator's quarter-second pause between chunks, so it reads a
little lower than the narrator alone. It follows how full the chunks are, not how long the passage
is: a chunk costs 0.6–0.8 s whatever it holds (0.6–1.0 s in the second run, with the desktop in
use) and carries 7.3–9.9 s of audio. The two dialogue-heavy stories ran at 11.4x and 12.8x here;
an earlier run of the same chain, before the stripping was corrected, gave 10.2x and 11.0x for them
and 9.0x–14.3x across all eight — the factor moves by a point or two with whatever else the
machine is doing. No other work ran on the GPU during either measurement; the first passage of a
run carries the model's warm-up.
