# Serbian and Croatian — Dragana and Lana as narrators, both as first-class languages

> The task file of a finished feature, archived from `tasks/` on 2026-12-25 and kept for what it
> decided and why. It is the spec as it was written on 2026-12-24, not a description of the code:
> where the two disagree, `docs/serbian-narrator-plan.md` is right for the narrator (Part 1) and
> `docs/serbian-croatian-languages-plan.md` for the app languages (Part 3). They disagree in six
> places. The protective layer runs on **every** chunk — what it phonemised first and rewrote only on a
> failure never ran for the text the phonemiser reads wrongly without raising — and it spells out,
> drops and names by measurement, not by Unicode category. Word timings are aligned on the chunk's
> *rewritten* tokens and folded back onto the page's own (`page_words`), not on a transliterated
> copy of the chunk. The model bundle is labelled "Serbian voice", not "Serbian voice — Dragana and
> eight more narrators". And the speed below was measured on one short passage; the figure the
> README carries is the whole-passage measurement in `scripts/sr_styletts2/README.md`. The two in
> Part 3: the LLM-OCR path is not left as it is — it reads the page's script too, sampled the way
> the Tesseract engine samples — and the fallback that runs with no language set also separates
> Macedonian from Bulgarian and Serbian, answering `mk`, which the paragraph below does not mention.
> The plans and their reviews are `docs/serbian-narrator-plan.md`, `docs/serbian-croatian-languages-plan.md` and
> `docs/serbian-narrator-plan-review-2026-12-24.md`.

Started 2026-12-24 in the fork `acailic/libratory-srb` (of `subev/libratory`, at 2b170bf). The fork
stays its own: nothing here is written for an upstream pull request, and the upstream review stamp
does not apply.

## Goal

- A book in Serbian can be narrated by **Dragana**, the recorded voice of
  [`adlinga/styletts2-76m-serbian`](https://huggingface.co/adlinga/styletts2-76m-serbian), with every
  word timed for read-along, offline, on a Mac and on Linux.
- A book in Croatian can be narrated by the macOS voice **Lana**. That works already; one gap closes.
- Serbian and Croatian behave as first-class languages wherever the app has a language: the book's
  language menu, chapter detection, document export, OCR and voice previews.

## How the narrators were chosen

No off-the-shelf Serbian or Croatian narrator exists, so the user chose by ear from a listening test
(2026-12-24; 73 clips, harness and audio under `data/auditions/sr-hr-2026-12-24/`, gitignored).

- **Piper has no Serbian voice.** Its only `sr_RS` voice, `sr_RS-serbski_institut-medium`, is Sorbian
  (dataset `marytts/serbski-institut-dsb-data`, speakers `hsb` and `dsb`), misfiled under Serbian.
  `tasks/piper-voices.md` repeats the mislabel.
- **Meta MMS** answers 401 for Serbian and Croatian.
- **Croatian has no downloadable neural voice.** Apple's Croatian voice `Lana` reads Serbian in both
  scripts too (a Cyrillic and a Latin sentence come out the same length), and was picked for Croatian.
- **Auditioned and not picked:** Piper `sr_Marko` (hobbyist voice, "prosody … still has a way to go"),
  espeak-ng. **Not auditioned:** a Chatterbox fine-tune (gated behind a consent form that must be
  accepted by the account holder), an F5-TTS fine-tune (its author: "not production ready, still
  hallucinates"), two VITS fine-tunes with no licence or model card.

## Facts about the Serbian model, measured 2026-12-24

- 76M parameters, 24 kHz mono, nine preset voices, Serbian Cyrillic **and** Latin (both scripts give
  identical phonemes and identical audio length). Published 2026-11-30. Weights and release code
  Apache-2.0; StyleTTS2-derived code MIT; training data CC-BY-4.0.
- About 20× realtime on Metal once warm (6.9× on the first call, which includes the warm-up), measured
  on 2026-12-24 in the project's main Python environment. The audition's separate environment gave
  18×. The CPU is supported and has not been measured.
- It runs unchanged on the project's main Python environment (torch 2.13.0, transformers 4.57.6).
  Both packages it needs beyond that, `num2words` and `espeakng-loader`, are already in it through
  Kokoro's English phonemiser. It needs no environment of its own.
- Its context is 254 phonemes. A standard 240-character Cyrillic chunk transliterates to more than
  that, so this engine chunks at 180 characters.
- It predicts one duration per phoneme and builds the audio from them: 600 samples per frame with no
  drift over a sentence. That is what times words.
- It fails the whole utterance on some foreign text: `Gödel`, `François`, a Russian quotation, `°C`.
  Numbers, years, times, abbreviations, URLs and a 400-word sentence pass.
- The pipeline has no speed parameter.
- Its phonemiser passes espeak the parent of its data folder, and espeak-ng keeps its path in a
  fixed-size buffer: from a venv 167 characters away every call dies with
  `Error processing file '…/phontab'` and the process exits with no Python error. The remedy is the
  short symlink `scripts/synthesize_piper_tts.py` already uses.

## Decisions

Taken by the user on 2026-12-24 unless noted.

1. All nine voices are listed, Dragana first. They ship with the model at no cost.
2. No speed control in this version: the slider is disabled for these voices, as for MMS and BgTTS.
3. A sentence that still cannot be spoken after the protective layer fails the chapter, naming the
   sentence. Nothing is skipped silently.
4. The OCR item in part 3 is in scope.
5. The fork stays its own; no upstream pull request, no libratory.dev note.
6. Voices carry no gender: the model card states none, and none is guessed from a name.

## Part 1 — the Serbian narrator

**Voice ids.** `sr-styletts2:<voice>`, voices in the model's own order: `dragana`, `fisherman`,
`businessman`, `student`, `vendor`, `librarian`, `girl`, `instructor`, `presenter`. Labels are the
capitalised names (`Dragana`, `Fisherman`, …), `gender: null`, `grade: "76M"`, `supportsSpeed: false`,
listed under Serbian only.

**Where it runs.** Metal on a Mac, CUDA or the CPU on Linux — chosen as `synthesize_mms_tts.py` does.
The server dispatches it through `synthesizeChunkedBackend` in `lib/tts.ts`, with the main Python
environment, the chunk previews and the three-hour timeout every scripted narrator has.

**Environment.** The main `.venv`. `pyproject.toml` declares `num2words==0.5.14` and
`espeakng-loader==0.2.4`, which the vendored code imports directly and which today arrive only
through Kokoro's phonemiser; the relock adds no package, and `uv.lock` is never edited.

**Weights.** A model bundle `serbian` in `scripts/models.py`, shown as "Serbian voice — Dragana and
eight more narrators": about 305 MB, fetched from
`adlinga/styletts2-76m-serbian` at revision `5b451e8a938f94b4c38b6158fc72be74c67a0a09`, files
`model.safetensors` and `voices/*.safetensors` only. The bundle's status check and its download both
name the revision, because the narrator reads that revision and a status check of the default branch
would not see it. It is downloaded from a notice in the picker's Serbian pane, as the Bulgarian voice
is, and never at setup: not by `scripts/setup.sh`, the Docker entrypoint or the desktop first run.

**Code.** The model's inference code is vendored into `scripts/sr_styletts2/`: `acoustic.py`,
`Modules/istftnet.py`, `Modules/utils.py`, `prepare_serbian_tts_g2p.py`,
`normalize_serbian_numbers.py`, `serbian_tts.py`, the three small configs (`config.json`,
`plbert.json`, `vocabulary.json`), and the upstream `LICENSE`, `LICENSE-StyleTTS2` and `NOTICE`.
A `README.md` there records the repo, the revision, the date, and every local change, as
`scripts/bg_text_normalizer/README.md` does. The local changes are:

- `SerbianG2P` reaches espeak through a short symlink, as Piper's script does.
- The phonemiser can answer the text it will speak — Latin script with numbers expanded — separately
  from the phonemes, because word timings map spoken words back to written ones.
- Synthesis answers, per piece, the tokens and the durations the audio was built from, and inserts
  the pause between over-long pieces itself so timings stay true.
- A protective layer in front of the phonemiser (below).

`scripts/synthesize_sr_tts.py` is the narrator script, modelled on `synthesize_mms_tts.py`: the same
`--input`, `--output`, `--voice` and `--chunks-dir`, the same `chunks` / `progress` / `done` events
on stdout, streamed to `<output>.partial` and renamed when whole, resume from existing chunk audio,
`HF_HUB_OFFLINE=1` honoured, one seed per chunk so a chapter reads the same twice. No `--speed`.

**Text pipeline, per chunk.** As written → protective layer → transliteration to Latin (the model's
own table, digraphs included) → numbers, dates and currency expanded in Serbian (the model's own
normaliser) → espeak-ng `sr` phonemes → a duration per phoneme → audio. The text on the page, in the
sync map and under the highlight stays as written.

**Protective layer.** The chunk is phonemised as written first. If the phonemiser raises, the text is
rewritten and tried again. Latin letters outside the Serbian alphabet lose their diacritics (`ö` →
`o`) or take their nearest Serbian spelling (`ł` → `l`, `ø` → `o`, `ß` → `ss`) while `č ć š ž đ` are
kept; Cyrillic letters outside the Serbian alphabet are mapped by sound (`й` → `ј`, `ы` → `и`,
`э` → `е`, `ё` → `јо`, `ю` → `ју`, `я` → `ја`) or dropped; `°C` and `°F` are spelled out and a lone
`°` dropped; a typographic minus becomes `-`. Characters in no alphabet — emoji, pictographs,
private-use and unassigned code points — are dropped. Currency signs, `+`, `-`, `%` and `/` stay,
because the number normaliser reads them. If it still raises, the chunk is split into sentences to
name the guilty one, and the chapter fails with that sentence in the error.

**Word timings.** Each token's duration becomes `(phoneme, start sample, end sample)` and goes
through `scripts/phoneme_words.py` `chunk_words`, as Piper's and Kokoro's do, with each word
phonemised alone for the alignment. Below the shared reliability thresholds the chunk gets no word
timings and the read-along falls back to sentence highlighting, as for any engine without them.

**Missing weights.** Synthesis fails with a message that names the voice picker.

**Tests.**

- `parseTtsVoice` accepts the nine voices and refuses others under the prefix; preview text for them
  is Serbian; `voiceSupportsSpeed` is false; `voiceHasWordTiming` is true.
- A dispatch test mirroring `tts-mms-dispatch.test.ts`: the voice reaches `synthesize_sr_tts.py`.
- The catalogue lists nine voices under `sr`; `languageCodeFromName("Serbian")` is `sr`.
- The protective layer's rewriting and the durations-to-timings step are pure Python and tested with
  any `python3`, as `phoneme_words.py` is.
- Over the audition's Serbian passages and the whole of two public-domain Serbian prose pieces
  fetched from Wikisource, the share of words placed is reported, as it was for Piper ("120 of 120
  real Bulgarian chunks placed").

**Docs.** A row in each narrator table of the README; an entry in `docs/tts-licensing.md`; the
narrator list in the MCP `list_voices` description; the tool table and the voice-id note in
`AGENTS.md`.

## Part 2 — Croatian with Lana

Already working: Croatian is a book language, installed macOS voices are discovered at runtime, speed
control works, and the picker opens on Croatian for a Croatian book.

- **Closed gap.** There is no Croatian or Serbian preview sentence, so Lana's preview reads English.
  Both are added to `ADDED_PREVIEW_TEXT_BY_LANGUAGE` in `lib/tts.ts`, outside the hashed group, so
  no cached cloud preview is thrown away.
- **Limit.** `Lana` exists only on macOS and only where it is installed. On Linux and in Docker
  Croatian has no neural narrator; the choices there are espeak-ng or a cloud voice.
- **Word timings.** Sentence-level cues only, like every macOS voice.
- **Docs.** A row in the README's language table.

## Part 3 — Serbian and Croatian as app languages

- **Book language menu.** Add `sr` to the codes `languageCodeFromName` tries
  (`packages/web/src/lib/voices.ts`); today Serbian is translated into but cannot be chosen as a
  book's language, and a Serbian translation lane cannot find Serbian voices. `LANGUAGE_LABELS`
  gains `sr` and `hr` so the rail does not depend on the browser.
- **Numbered chapters.** `CHAPTER_NUMBER_PATTERN` (`lib/marker.ts`) gains `поглавље`, `glava` and
  `poglavlje` as chapter words and `део`, `deo`, `dio` as part words.
- **Document export language.** `renderDocumentHtml` and `renderChapterDocuments` take the book's
  language and `assemble-document.ts` passes it, so a Serbian PDF or EPUB is no longer `lang="bg"`
  and a Croatian one no longer `lang="en"`. With no language set, the fallback guesses Serbian for
  Cyrillic containing `ј`, `љ`, `њ`, `ђ`, `ћ` or `џ`, none of which Bulgarian has.
- **OCR of Serbian scans.** A book set to Serbian always gets the Cyrillic Tesseract pack, even when
  the scan is Latin script. For `sr` the pack is chosen from the page's script — `srp` for Cyrillic,
  `srp_latn` for Latin — through the OSD sample the no-language path already takes; a script with no
  installed pack fails naming the pack, as today. The LLM-OCR path is left as it is.

## Resolved while planning, 2026-12-24

Read against the code before implementation; none of them moves a decision above.

- **Word timings align on transliterated text.** `written_word_spans` in `scripts/phoneme_words.py`
  pairs written and spoken tokens by their letters, and Cyrillic `Књига` never equals Latin
  `Knjiga`: every word of a Cyrillic chunk would fall into one stretch with its time shared out
  evenly, and still pass the thresholds. The narrator aligns on a transliterated copy of the chunk
  and puts the original tokens back before the timings are written.
- **Chunks of 180 characters for this engine only** (`SR_CHUNKS`), so a chunk is rarely cut by the
  model at a word boundary. The pause between chunks stays 250 ms as for every narrator; the model's
  own 0.2 s pause only ever falls between the pieces of one chunk.
- **A document export speaks the variant's language** when a translation or rewrite is exported,
  and the book's otherwise. Passing the book's language blindly would label a translated export with
  the source's.
- **The short symlink has its own name**, `/tmp/libratory-espeak-sr-<uid>`, because Piper's points at
  another folder and two narration jobs could otherwise re-point one link under each other.
- **A rewritten chunk is logged.** When the protective layer changes a chunk, the narrator emits a
  `notice` event and the book's log gets the line: the rewrite is never silent.
- **Seed per chunk** is `0 + chunk index`, so a resumed run reads the same as the first.
- **Letters beyond the tables above** are mapped only after a first failure: `щ` → `шт`, Ukrainian
  and Macedonian letters by sound, `æ` → `ae`, `ð` → `d`. Symbols are dropped by Unicode category,
  which does not go stale; currency signs and `+`, `-`, `%`, `/` stay.
- **Preview caches.** A Croatian or Serbian macOS voice already previewed keeps its cached English
  file until it is deleted by hand; that is done once on this machine during verification.

## Not in this task

- Speed for the Serbian voices by time-stretching the audio afterwards.
- A Croatian model in this format. The training recipe and the dataset are open, and would give
  Croatian a narrator on Linux.
- Listing Lana under Serbian as well.
- Slovenian, which is missing from the same code list: an upstream matter.
- The Apple Vision recogniser's mode for Serbian Cyrillic in LLM OCR, untested.

## Risks

- The model is three weeks old and has one author. The pinned revision and the vendored code guard
  against change, not against the weights leaving Hugging Face — the exposure Kokoro already has.
- It has been heard only on the audition passages. The first whole book is the real test.
- No Linux machine and no packaged desktop build were available: those paths are verified by tests
  and review, not by running them.

## Verification

`pnpm lint`, `pnpm typecheck` and `pnpm test` green. Then, on the fork's own stack on this machine —
its Postgres container on 55433, its server on 3134, nothing shared with the upstream checkout that
runs beside it: download the bundle from the picker's notice, make a Serbian book through
`POST /api/books`, narrate a chapter with Dragana and find a sync map with word timings beside its
M4A; set a book's language to Croatian and hear Lana's preview in Croatian; export a Serbian book and
find `lang="sr"` on the document.

## Review handoffs

Reports are written by the orchestrator when a review returns; a path here means the review happened.

- **Narrator plan, before execution** (2026-12-24): `docs/serbian-narrator-plan-review-2026-12-24.md`.
  Verdict was fix first — 8 Important, 10 Minor, none Critical. The plan was revised for all of them
  before Task 1 ran. Its addendum also records the one fact the plan had only assumed and the
  review found unmeasured: the model does run in the main `.venv` (torch 2.13.0,
  transformers 4.57.6), 20× realtime on Metal after warm-up.
- **Languages plan** (`docs/serbian-croatian-languages-plan.md`): no plan review was run. Each of its
  five tasks was reviewed after implementation; two plan errors were caught that way — the export
  wrote a lane's raw key as the document's language, and the paid-OCR path never received the
  page's script. Both are corrected in the plan and the code.
