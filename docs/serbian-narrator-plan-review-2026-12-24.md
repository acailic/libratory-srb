# Serbian narrator plan — review (2026-12-24)

Reviewed: `.superpowers/sdd/serbian-narrator-plan.md` as first written (2721 lines, ten tasks), before any of it was executed.

The reviewing agent had no file-write tool, so the controller saved its report verbatim below and added a short addendum at the end. The plan file itself lives outside `docs/` while under revision; once execution starts it moves to `docs/serbian-narrator-plan.md`.

---

## Summary

**Verdict: fix first.** Critical 0, Important 8, Minor 10.

- **I-1** (plan 2350–2358): `measure_placement.py` puts the repo root on `sys.path` where it needs `scripts/`, so it cannot import and Task 9 cannot produce the spec's measurement.
- **I-2** (plan 270–272 vs 464): the guard test expects `‖` dropped, but `protect` keeps punctuation, so the case fails against the plan's own code.
- **I-3** (plan 1244–1256, 1301, 1326–1336): the bundle test asserts the revision hash inside a block that only names `SR_REVISION`; its brace-free case can never fail.
- **I-4** (plan 1744–1746, 1825–1836): the dispatch test mocks `node:fs/promises` without `rm`, and its failure case reaches `rm` at `tts.ts:564`.
- **I-5** (plan 796–831): the g2p tests need `espeakng_loader` and never skip; CI's `test` job uses a stub venv, so `pnpm test` goes red there.
- **I-6** (plan 1446–1450, 1605, 2478–2486): no test can tell per-word times from one evenly-shared stretch; the e2e and the measurement count shared words as placed.
- **I-7** (plan 9, 95–101, 2595, 2668): the audition ran on its own venv (torch 2.16.0, transformers 5.16.1), not the main `.venv` (2.13.0, 4.57.6); the model first runs on `.venv` only in Task 6, and Task 10 publishes the audition's realtime figure.
- **I-8** (plan 2645–2651): the licensing entry says no code is redistributed, while Task 4 vendors it into the repo, the image and the desktop app.

---

**Scope.** `.superpowers/sdd/serbian-narrator-plan.md` (2721 lines, ten tasks), read in full, checked against the spec's Part 1 (`tasks/serbian-croatian-narrator.md`, since archived as `docs/serbian-croatian-narrator-spec.md`), the brief's "Blueprint decisions", the plan report, and the repository. Paths below are relative to the repository root. "Plan N" is a line of the plan.

**Method.** Read-only. No shell was available, so no test, typecheck, Python or git command was run. Two findings (I-2, M-1) rest on a language-runtime fact rather than a file and are marked.

## Findings

### Important

**I-1. Task 9's measurement script cannot import what it needs.**
- Plan: 2350 inserts `Path(__file__).resolve().parent.parent.parent`; 2351–2355 import; 2357–2358 insert again.
- Evidence: the file is created at `scripts/sr_styletts2/measure_placement.py` (plan 2313, 2324). Three `.parent`s from it is the repository root; `phoneme_words.py` and the `sr_styletts2` package live in `scripts/`. Run by path, `sys.path[0]` is the script's own directory.
- Why: `from phoneme_words import …` raises `ModuleNotFoundError` first, then `sr_styletts2…` would too. Step 2's smoke run and Step 3's full run both fail, so the placement share the spec requires is never measured and the README table stays empty.
- Correction: insert `Path(__file__).resolve().parent.parent` once, before the first import, and delete the second insert.

**I-2. A guard test expects punctuation to be dropped.**
- Plan: 270–272 expects `"Возња"` for `"Возња 🚗‖①"`; 464 keeps every `P` and `Z` category.
- Evidence: `‖` (U+2016) is category `Po` in the Unicode database CPython 3.12 ships — a runtime fact, not executed here. `protect` gives `"Возња ‖"`: the emoji and `①` drop, the space and `‖` stay.
- Why: the case fails at Task 2's first green run. The escape clause at 558–560 covers only Cyrillic case-mapping and sort order, so a transcribing worker may instead make the code drop punctuation the number normaliser reads.
- Correction: change the input to `"Возња 🚗①"` or expect `"Возња ‖"`, and add a positive case that `—` survives.

**I-3. Task 5's test fails on its own bundle, and its third case cannot fail.**
- Plan: 1249 asserts the revision hash in `bundle("serbian")`; the bundle literal at 1326–1336 names `SR_REVISION`, and the hash is assigned at 1301, outside the braces.
- Evidence: `packages/server/src/lib/model-bundles.test.ts:9` — `bundle()` returns only the text between a bundle's braces. For the third case (1252–1256), `source.slice(source.indexOf('"id": "serbian"'))` begins after the `{` its pattern requires, so `not.toMatch` passes for any source.
- Why: Task 5 cannot go green as written, and the guard meant to keep the dict brace-free verifies nothing.
- Correction: assert on `source` — `toContain('SR_REVISION = "5b451e8a938f94b4c38b6158fc72be74c67a0a09"')` — and on the block — `toContain("_hf_revision_cached(SR_REPO, SR_REVISION, SR_FILES)")` and `toContain("revision=SR_REVISION")`. Drop the third case; the first already fails once a nested brace breaks `bundle()`, and 1260–1261 allows dropping it.

**I-4. The dispatch test's failure case calls a function its mock does not provide.**
- Plan: 1744–1746 export only `writeFile`; 1825–1836 close with code 1.
- Evidence: `packages/server/src/lib/tts.ts:5` imports `rm`; `:564` calls it on every non-zero close. The model, `tts-say-dispatch.test.ts:31-33`, has the same factory but only closes with 0 (`:99`); no dispatch test in the repo closes non-zero under this mock.
- Why: the error is thrown inside the `close` listener and leaves `emit`, so the only test of "stderr becomes the job's error" cannot pass.
- Correction: add `rm: vi.fn(async () => {})` to the `vi.hoisted` object (1727–1742) and to the factory.

**I-5. The g2p tests need the main Python environment and do not skip without it.**
- Plan: 796, 800–822 (the helper throws on non-zero exit), 824–831 (called in the describe body, no `skipIf`).
- Evidence: `.github/workflows/test.yml:76-88` — the `test` job points `CONDA_ENV_PATH` at a venv holding only pypdf, pypdfium2, pillow and numpy, then runs `pnpm test`. `import espeakng_loader` fails there. The precedents the plan cites do skip: `attention-words.test.ts:48`, `loudkit-attention.test.ts:43`.
- Why: the describe throws at collection, so `sr-g2p.test.ts` fails the server suite in CI and on any checkout without `.venv`. Only the weights-gated case skips.
- Correction:
  ```ts
  const g2pReady = spawnSync(python, ["-c", "import espeakng_loader, num2words"], { encoding: "utf-8" }).status === 0;
  if (!g2pReady) console.log("skipping the Serbian G2P cases: the main Python environment (espeakng-loader, num2words) is not built");
  describe.skipIf(!g2pReady)("the vendored Serbian G2P", () => { /* unchanged */ });
  ```

**I-6. No test can tell per-word times from one evenly-shared stretch.**
- Plan: 1446–1450 (`placed` = `endMs > startMs`); 2480 (`placed` = `spans[i] is not None`); 1605 (the call that must use `key_text`).
- Evidence: `scripts/phoneme_words.py:94-113` — inside a `replace` block every written token gets an equal share, so a key that matches nothing still "places" every word with start < end. `key_text` is pinned for one plain sentence (850–852), but the e2e passes whether or not the narrator uses it, and Task 9 reports the same share either way. This is the failure the spec's "Resolved while planning" names.
- Correction:
  - In the e2e: `const durations = placed.map((w) => w.endMs - w.startMs); expect(Math.max(...durations)).toBeGreaterThan(Math.min(...durations) * 1.5);` — an even share of "Књига је на столу." gives four equal quarters.
  - In `measure_placement.py`: also report the share of written tokens matched by an `equal` opcode.
  - Add a weights-gated case for a chunk over 254 phonemes: `len(signal) == sum(r.samples) + 4800 * (len(records) - 1)`, `records[i].start == records[i-1].start + records[i-1].samples + 4800`, and the 4800 samples after each piece but the last are silent.

**I-7. The audition's measurements were not made on the environment the plan ships in.**
- Plan: 9, 95–101 ("measured in the audition … ~18x realtime on Metal"), 2595 and 2668 (both figures published in README and AGENTS.md).
- Evidence: `data/auditions/sr-hr-2026-12-24/harness/render.mjs:21` runs StyleTTS2 through `venv-styletts2/bin/python`. That venv holds torch 2.16.0, transformers 5.16.1 and numpy 2.5.5 (`pyvenv.cfg`, its `*.dist-info`); `.venv` holds torch 2.13.0, transformers 4.57.6 and numpy 1.26.4 (`pyproject.toml:11-16`). Upstream pins `transformers==5.16.1` (`requirements.txt:2`).
- Why: "runs unchanged on the main environment" is the plan's premise, yet the model first runs on `.venv` in Task 6 — in a test that skips without weights (1417, 1425) and one manual step. The realtime figure Task 10 publishes was measured on a different torch.
- Correction: after the weights land, run one sentence on `.venv` printing `torch.__version__`, `transformers.__version__`, `numpy.__version__` and elapsed against audio seconds. Name those versions in Task 9's table, use that run's figure in Task 10 or attribute it, and reword 95–101.

**I-8. The licensing entry says the opposite of what the plan does.**
- Plan: 2645–2647 ("redistributes neither weights nor code — both download from the model repo"); 2650–2651 (espeak "used as data … never linked").
- Evidence: Task 4 vendors the code into `scripts/sr_styletts2/`, which reaches users through `Dockerfile:82` and `packages/desktop/package.json:67-68`. espeak-ng is loaded by ctypes into the narrator's own process (`.venv/lib/python3.12/site-packages/espeakng_loader/__init__.py:17-27`).
- Why: `docs/tts-licensing.md` exists to be the record read before relicensing (its lines 3–6). The obligations are met — `LICENSE` and `NOTICE` are vendored, changes are marked — so it is the record that is wrong.
- Correction: "The weights are never redistributed; they download at the pinned revision. The release code is vendored under Apache-2.0 with its `LICENSE` and `NOTICE`, and every local change is listed in the README beside it." For espeak: "loaded into the narrator's Python process through `espeakng-loader`, as Kokoro's English phonemiser and Piper load it — a subprocess of the server".

### Minor

- **M-1.** Plan 1971 `new Set(SR_VOICES)` on an `as const` tuple makes `Set<"dragana" | …>`, and 1989 calls `.has(voice)` with a `string` — a type error by the library signature (not executed here). Contrast `tts.ts:125-127`. Write `new Set<string>(SR_VOICES)`.
- **M-2.** Plan 1863 places `serbianVoices` after `narratorVoices`, which 1900 spreads. As written that is a use-before-initialisation error; `tts.ts` aside, `voice-catalog.ts:144-150` shows the array. Put both constants before `narratorVoices`.
- **M-3.** `describe_rewrite` (plan 508–518) reports `°C → stepeni Celzijusa` as "° dropped" and `− → -` as "− dropped", because it diffs characters and knows neither rewrite (408–410). The notice and book log then misstate the change.
- **M-4.** `weight_dir` (plan 1526–1535) fetches only the chosen voice when `HF_HUB_OFFLINE` is unset, while `SerbianTTS.__init__` loads nine (1038–1039). A hand-run without the variable fails with a raw file error.
- **M-5.** The e2e (plan 1438) parses every stdout line as JSON. The loader prints to stdout on failure (`espeakng_loader/__init__.py:26`), and the audition driver skips non-JSON lines for the same import chain (`render.mjs:162-170`). Parse only lines starting with `{`.
- **M-6.** `_hf_revision_cached` (plan 1317) tests `is None`; the hub returns `_CACHED_NO_EXIST` for a cached "not on hub" answer (`huggingface_hub/file_download.py:1397-1399`). Use `isinstance(path, str)` (1357–1368).
- **M-7.** `espeak_data_parent` (plan 926–935) lets two narrator processes starting together unlink each other's link between check and `espeak_Initialize`. Narrow, and the `tts` pool runs two. Re-check after `symlink_to` fails with `FileExistsError`.
- **M-8.** Docs and scratch state:
  - Plan 2671–2674 leaves "the two on MPS" at `AGENTS.md:388`, though the narrator also calls `empty_cache`.
  - `AGENTS.md:598`'s dispatch list is not updated.
  - `README.md:349`'s bundle list does not gain the 305 MB bundle.
  - Anchors are off: 2617 points at line 349 but the sentence is at 355; 2627 says 355 but the paragraph is at 358; 2142–2147 says "BgTTS line" where `document-narration.test.ts:21` is Piper.
  - 2586–2588 and 2624 add Part 2's Croatian rows to a plan scoped to Part 1; record that so the other plan does not repeat it.
- **M-9.** Plan 871–884 copies from the audition checkout on the strength of its `.revision` text file. After Task 6's download, compare `shasum -a 256` of the checkout's `model.safetensors` with the blob name under the hub cache, which is that hash.
- **M-10.** Scratch state:
  - Plan 1660–1661 reuses `/tmp/sr-*-chunks`, so a second run after a code fix resumes from the old chunks and words. Remove the directory before each run.
  - The e2e's `mkdtemp` directory (1427) is never removed.

## Verified as correct

- **Transliteration.** The alignment key uses upstream's own `latinize` (plan 697–705; `prepare_serbian_tts_g2p.py:47-48`), the function `phonemize_transcript` calls at `:116` and the plan's `_readable` at 959–960. The remaining differences — number expansion, `+`, `/`, cluster hyphens, `ѕ → dz` — are absorbed by `_key` (`phoneme_words.py:90-91`) and the replace rule (`:105-112`). `chunk_words` is called with the contract's order and sample units (`phoneme_words.py:116-152`; `chunk_io.py:40-58`).
- **600 samples per frame, and the offsets.**
  - Generator frames are 300 samples: iSTFT hop 5 × upsample 10 × 6 (`config.json`, `Modules/istftnet.py:314`).
  - One duration frame is two generator frames: stride-2 convolutions (`:486-488`, `:511-512`) against the ×2 block (`:484`) and F0Ntrain (`acoustic.py:211-218`).
  - iSTFT returns exactly 600 × Σdurations samples.
  - `durations` has one entry per token including `<bos>` and `<eos>` (`acoustic.py:346-349`); `+= 5` lands on `<eos>`.
  - `Piece.start` accumulates `len(signal) + 4800` where the audio gets `PAUSE_SAMPLES` (plan 1094–1096). The expected numbers at 629–635 follow.
- **Chunking.**
  - Scripted engines chunk only at `tts.ts:476`.
  - Chapter synthesis always passes a chunk directory (`workers/synthesize.ts:73`, `108-116`); previews take the same `synthesize` (`main.ts:257-262`).
  - Previews and the sync map read the manifest the script writes (`chunk-previews.ts:59-85`, `sync-map.ts:36-74`).
  - A resume across engines is safe: `dropStaleChunks` compares texts (`chunk-previews.ts:72-85`).
  - A long sentence splits at word boundaries (`tts-chunks.ts:62-79`); one over-long word becomes an `Unspeakable` naming it.
  - The dispatch test's input really separates 180/40 from 240/40.
- **Subprocess contract.**
  - Events, the `.partial` rename (plan 1622–1625) and runner removal (`tts.ts:564`) match `chunk_io.py`.
  - stderr becomes the job error (`tts.ts:550-556`, `571-573`; `workers/synthesize.ts:205-207`).
  - `HF_HUB_OFFLINE` is set at `tts.ts:512`; the three-hour timeout at `:519-522`.
- **Bundle.**
  - The revision is named on both paths (plan 1301, 1332–1333); the file list is ten (1303–1304).
  - `--download-all` iterates `BUNDLES` (`models.py:171-187`); setup, the entrypoint and the desktop app call `--essential` only (`setup.sh:148,156`, `docker-entrypoint.sh:10`).
  - `mcp-routes.test.ts:243` reads a mock (`:36-41`).
  - Both packages are locked through `misaki[en]` (`uv.lock:1116-1123`, `534-535`, `1222-1223`) and present in `.venv`; `pyproject.toml:30` ends as the plan says.
- **espeak link.** Its name is distinct from Piper's (`synthesize_piper_tts.py:44`), always made, and an `OSError` becomes a clear `RuntimeError` (plan 928–934). `os.getuid()` exists in every supported runtime; the desktop app is macOS and Linux.
- **Vendored changes.** Each modified file carries six marked lines, as Step 8 expects. No network or subprocess call is added. Every byte-identical file exists in the checkout.
- **Safety and cost.**
  - No state-changing git, no `docker compose`, no fixed ports.
  - Every server test command names port 55433; the default is 5433 and the setup drops `libratory_test_%` databases there (`test/global-setup.ts:22`, `29`, `79-97`).
  - No cloud engine is involved (`synthesis-cost.ts:45`).
- **Order and completeness.**
  - No task imports a module a later task creates; the `paths.test.ts` entry is added in Task 7, after Task 6 creates the script.
  - Nine ids in the published order, `gender: null`, `grade: "76M"`, `supportsSpeed: false`, under `sr` only.
  - The `notice` event reaches `appendLog` (`workers/synthesize.ts:48`). No `--speed` is passed.
- **Project rules.**
  - The engine union is extended and `VoiceEngine` is unchanged.
  - No `!`; no icon, button or colour class is added, and `check-icons.mjs:6-7` scans web only.
  - Spacing classes are the Bulgarian block's own. No migration.
  - No exhaustive engine switch exists outside `tts.ts`.
- **The plan report's corrected claims** hold: `tts.ts:476`, `VoiceLibraryModal.tsx:432-435`, the mock at `mcp-routes.test.ts:37`, `.revision`, and `PUA_TO_IPA` equal to `MULTI_PHONE_CODES` (`prepare_serbian_tts_g2p.py:29-31`).

## Verification gaps

- Nothing was executed: no `tsc`, vitest, Python or uv. I-2 and M-1 are reasoned from the Unicode database and the TypeScript library signature.
- Whether the model runs on `.venv` (I-7) — in particular the decoder's `F.interpolate(scale_factor=1/300, mode="linear")` on MPS under torch 2.13.0. The spec lists it as measured; no harness evidence was found.
- Whether `.uv/uv lock` (0.12.5, `scripts/pins.json:4`) leaves the rest of `uv.lock` untouched, as Task 1 Step 4 expects.
- The matched and placed shares on real Serbian audio. Task 6 Step 6 and Task 9 measure them; Task 9 is blocked by I-1.
- Whether the audition checkout's files equal the pinned revision on the hub (M-9).
- Whether anything in the model's import chain prints to stdout on success (M-5).

---

## Controller addendum (2026-12-24)

Two of the gaps above were closed by running the model, not by reading:

- **I-7 — the model does run in the main `.venv`.** One-off script (not product code), loading the audition's copy of the release at the pinned revision with `.venv/bin/python` on MPS. Versions printed by that run: torch 2.13.0, transformers 4.57.6, numpy 1.26.4. Load 7.84 s. One passage of 8.95 s of audio took 1.30 s on the first call (6.9× realtime, MPS warm-up included) and 0.44 s on the second (20.3×). The Cyrillic and the Latin spelling of the passage gave audio of identical length and peak, as the model's identical-phonemes claim predicts. Both tensors finite. Log: `/tmp/libratory-srb-research/logs/sr-main-venv-check.log`.
- **M-5 — nothing in the import chain prints to stdout on success.** The only non-JSON output of that run was two torch warnings on **stderr** at load (`torch.nn.utils.weight_norm` deprecated — a `FutureWarning`; an LSTM `dropout` `UserWarning`). The server's stderr handler (`packages/server/src/lib/tts.ts:550-556`) buffers stderr and logs only lines containing `Error` or `Traceback`, so neither warning reaches the book log; the buffer becomes the job's error only on a non-zero exit (`:571-573`). The narrator script is to silence those two warnings before it imports the model, so a real failure's message is not preceded by them.

All eight Important findings and all ten Minor ones are to be corrected in the plan before it is executed; the plan revision and its re-review are recorded in the task file.

---

## Re-review of the revised plan (2026-12-24)

The same reviewer read the revised plan (2931 lines) after the author corrected all eighteen findings. Nothing was executed; every check was made by reading the plan and the repository.

**Verdict: ready to execute.** All eighteen findings are corrected in the plan text. Three small new observations were made; all three were corrected in the plan before Task 1 ran, as noted after each.

- **I-1: resolved** — one `sys.path.insert(0, …parent.parent)` (= `scripts/`) before the first `scripts/`-relative import; the second insert is gone.
- **I-2: resolved differently, sound** — the test input has no separator before the emoji, so nothing is left to trim; the positive case that an em dash survives is unchanged.
- **I-3: resolved** — the revision hash is asserted on the file's source; the bundle block names `SR_REVISION` in both calls and has no nested brace; the case that could not fail is dropped.
- **I-4: resolved** — `rm` is provided by the `node:fs/promises` mock, so the non-zero-close path in `tts.ts` is covered.
- **I-5: resolved differently, sound** — besides `describe.skipIf`, the phonemiser call inside the suite's body is guarded too: vitest runs a suite's body while collecting, even when the suite will be skipped, so the literal snippet would still have thrown on a checkout without the Python environment.
- **I-6: resolved** — the end-to-end case now requires the placed words' durations to spread beyond 1.5× (an evenly shared stretch gives equal quarters); a weights-gated case checks a chunk over the model's context piece by piece (lengths, start offsets, silent gaps); the measurement reports the share of written tokens an equal opcode matched.
- **I-7: resolved** — speed is stated with the figures measured in the main `.venv` (load 7.84 s; 6.9× on the first call, 20.3× warm); the CPU is "supported and unmeasured"; no audition figure remains. The two torch load-time warnings are silenced by message, and the end-to-end case asserts an empty stderr on success.
- **I-8: resolved** — the licensing entry now says the weights are never redistributed and download at the pinned revision, the release code is vendored under Apache-2.0 with its `LICENSE` and `NOTICE`, and espeak-ng is loaded in the narrator's Python process through `espeakng-loader`.
- **M-1 to M-10: resolved** — each at the plan line the author named; two notes: the measurement script's own weight lookup still resolves a single file, which is harmless once the bundle is downloaded, and the narrator does call `torch.mps.empty_cache()`, so the AGENTS.md sentence is updated accordingly.

**New observations, and what was done:**

1. *Minor — the measurement's matched share was inflated.* It counted every written token an equal opcode matched, punctuation-only ones included, whose key is empty. **Corrected in the plan:** only lettered tokens count towards the matched share.
2. *Note, non-blocking — the short espeak link's race.* Two narrators starting together could still remove a link the other had just made, in the moment between the check and the symlink. **Corrected in the plan:** the link is made under a per-process name and swapped in with one `os.replace`, so neither process ever unlinks the other's.
3. *Trivial — Task 10 claimed AGENTS.md changes for Croatian with Lana that it never made.* **Corrected in the plan:** Task 10 carries the README changes for Lana; AGENTS.md needs nothing for her, since its row for macOS `say` already covers every installed system voice.

**Still unverified, and why:**

- Nothing was executed: the revised test code was checked by reading and by hand-tracing.
- Whether the Hub names this repository's weight blobs by their content hash when bytes arrive through xet. The plan's check fails closed — it stops and reports.
- Whether Task 6's first real narrator run reproduces the controller's speed figures and an empty stderr with espeak and the audio writer in the process as well. That is known only when it runs.

---

## Execution addendum (2026-12-25)

What executing the plan found. The review above was made by reading; these are the places where the
plan's own code, run, disagreed with the plan. Each is corrected in `docs/serbian-narrator-plan.md`
and in the code, and the task-scoped reviews are kept under `.superpowers/sdd/review-*.md`.

**Task 1 — nothing.** The lock diff was the two declaration lines; `.uv/uv lock --check` exited 0.

**Task 2 — two errors, then a redesign.**

- `protect()` compared `unicodedata.category(ch)[0]` alone, so the `"Sc"` and `"Nd"` comparisons
  were dead code and every digit and currency sign was dropped. The implementer's first run found
  it; neither review had.
- The whole-chunk test's fake `read` raised on any value containing a space, which sentence 2 keeps,
  so its expected message contradicted its own fake.
- **The design was wrong, and only a measurement showed it.** The task review found that
  `_degrees` glued `25°C` into `25stepeni` and that the drop rule removed fractions and operators,
  and suggested keeping those "for the phonemiser to decide". Before correcting the plan, the
  controller ran 153 strings through the real phonemiser — the vendored `SerbianG2P` in the main
  `.venv`. It **refuses** `½ ¼ ⅓ ± ≈ ≠ ß þ ð`, the typographic minus and Arabic, Hebrew and Chinese
  letters (`ValueError: Unhandled eSpeak phone '(en)'`), so keeping them would have failed
  chapters. It **reads** `×` as "puta", `÷` as "podeljeno", `=` as "jednako", `45°` as "stepen",
  `VIII` as "rimsko osam". It **swallows** `№ ① • ∞ ¥` without a sound. And it **speaks garbage
  with no error**: an emoji by its name ("😀 ауто" → "blago nasmеjano lice auto"), a ligature by its
  Unicode name, `™` as "zig", `²` as "dva", `Ⅷ` as the digits of its code point, `ь` as "meki znak".
  Two things follow. "Phonemise as written first, rewrite only when that raises" never ran for the
  garbage, because nothing raised — so the layer runs on every chunk now. And "symbols are dropped
  by category" was wrong both ways — what espeak reads stays, what it refuses is spelled out in
  words, the rest is dropped and named in the notice.
- A hole found on the way: a chunk with nothing to say — a `* * *` scene break, a lone `…` — made
  the vendored `phonemize` raise "Enter Serbian text or phonemes.", which would have failed the
  chapter. `speakable` now answers `([], "", notice)` for it and Task 6 writes silence.

**Task 3 — the validation boundary.** `timed_pieces` checked only the chunk-wide ratio, and `zip`
between tokens and durations stops at the shorter list: a producer that dropped a token or a
duration would shift every phoneme after it while every word still matched by sound. The `key_text`
case passed a stub that returned its argument, so the transliteration it exists to pin could not
fail. Both found by the task review; the RED run showed the ragged piece's phonemes at shifted
times.

**Task 4 — a line that could not typecheck.** `process.getuid()` is optional in `@types/node`
(Windows), so the brief's test line failed `tsc` with TS2722. `process.getuid?.()` is the form that
typechecks without `!`; the Python side raises where there is no uid, so the case fails loudly
there rather than passing falsely. Three changed lines of `serbian_tts.py` carried no marker, and
the README said nothing about upstream's command-line `main()` not running here. One suggestion
from the review was wrong when run: "the spoken text phonemises exactly like the written one" does
not hold for `ѕ` (`ʣ` against `ʥ`), so the round trip is pinned on a sentence without it and `ѕ`
on its own. Byte-identity of the ten copied files was verified by the controller with `cmp`, and
the README's release date against the hub's answer for the pinned revision (`createdAt
2026-11-30T23:29:38Z`).

**Second round, the same day.**

- **Task 2, rewritten.** The rewrite runs on every chunk and answers `([], "", notice)` for a chunk
  with nothing to say; 23 cases under the system `python3`, 5 against the real phonemiser (each of
  the nine strings the contract says eSpeak refuses is asserted to raise as written). A third error
  in the first version surfaced on the way: `SERBIAN_LATIN` had no `š`, so under an always-on
  rewrite every Latin-script Serbian chunk would have lost it — and the rewrite itself lost the
  plain `s` the same way before its review. Both alphabets are pinned letter for letter now. Two
  readings of the sentence-splitting contract were settled on purpose: no cut is made before a
  digit (a count that comes out low names a passage the reader can find; one that comes out high
  names a fragment), and a terminator glued to what follows separates nothing.
- **Task 5 — nothing failed.** The task review approved it against the installed hub (0.36.2): the
  per-file status survives an interrupted fetch, a file never fetched, voices fetched under another
  revision and a cached "does not exist"; the three older bundles are unchanged. Two Minors were
  closed at once (the test pins the repository as well as the revision and the whole download call;
  the restated voice list says why it is restated), and the bare-string bundle id went into Task 8
  as a note.
- **Task 6, before it was written.** The first fix for a wordless chunk — zero samples — would
  have cost the whole chapter its sync map: `buildSyncMapFromChunks` refuses any chunk of no
  length. A wordless chunk is a 500 ms pause now.

**Third round, the same day — Tasks 6 to 10, and the fix wave they brought.**

- **Task 6, as implemented.** The review found three Important gaps, all in the plan's own code. Of
  the three ways a chunk ends without word timings, one was announced, one went to stderr (the
  server shows stderr only on a failed run) and one was silent; every one now prints one stdout
  `notice` naming its reason and the consequence. The silent-chunk case asserted only the words
  file, so reverting the pause to zero samples still passed it — the defect the correction had just
  fixed; it now reads the WAV's length and builds the chapter's sync map from the output. Re-reading
  the loop found a fourth: the chunk files were written after the resume branch, so a chunk resumed
  from the directory died with `UnboundLocalError` or had its words overwritten by its neighbour's;
  they are written only when the chunk was rendered there.
- **Task 2's second review, and what the narrator does with it.** Its one Important claim about the
  narrator's loop did not reproduce when measured, and was not taken as written; two smaller
  defects behind it were real, and both are fixed. The timings were aligned on the page's own
  tokens — a guess at the text the voice was given — so a word the rewrite inserted (`i po` for
  `½`) could pair with a written `i` and take its time. The guard now answers, with every rewritten
  token, the written tokens it came from (`rewrite_tokens`), the narrator aligns on the rewritten
  tokens, and Task 3's `page_words` folds their times back onto the page's own: a written token two
  rewritten tokens came from takes the time from the first's start to the last's end, a dropped one
  takes none, and the second half of a joined word takes the whole word's.
- **Task 7 — approved, six Minors closed.** Two assertions could not fail (`speedRangeFor` and
  `voiceLabel` answer the same through their default branches; the first gained an
  `engineForVoiceId` pin, the second was removed), `SR_CHUNKS` was exported for a Task 8 that cannot
  import it, and no dispatch test covered an abort — one does now (`SIGKILL`, `TtsAbortedError`, the
  `.partial` taken away). Two if-chains over the engine union ended in a default meant for one
  engine; a `never` check before each fallthrough makes an engine without a branch a compile error.
  The first attempt at that check failed typecheck, because three Bulgarian engines share the
  preview fallthrough — which is what the check is for.
- **Task 8 — needs fixes, all four closed.** The bundle id was a bare `string` end to end; it is a
  union now — at the gate in the task, and to the wire afterwards (`MODEL_BUNDLE_IDS` drives the
  tRPC input and a guarded MCP tool, and a typo `"serbin"` is refused by name). The one id left as
  `string`, the installed-callback the requeue of waiting books reads, was the review's Important,
  and is typed too. The notice's wrapper kept its margin once the bundle was installed and the
  notice rendered nothing; `ModelBundleNotice` takes a `className` and both wrappers are gone. The
  bundle's label, "Serbian voice — Dragana and eight more narrators", made the notice's sentence say
  the same thing twice; it is "Serbian voice", as the Bulgarian bundle's is "Bulgarian voice".
- **Task 9 — the one-passage speed did not survive.** Measured alone on the GPU (an Apple M5,
  every chunk of eight passages through the narrator's whole chain): 9,240 of 9,242 words in 635
  of 636 chunks carry a time — the one chunk is `— А ти?`, where the voice reduces the conjunction
  to `ɐ` in context while the word alone phonemises as `ˈa` — and the realtime factor is 11.4 and
  12.8 over the two long passages, 8.8–12.8 across all eight; an earlier run gave 10.2 and 11.0
  for the long ones and 9.0–14.3 across all. The 20.3× the plan carried from a one-off run (I-7)
  was one short passage, warm; the README now says about 10–13×. The factor follows how full the
  chunks are, not how long a passage is: a chunk costs 0.6–0.8 s whatever it holds. The script
  differs from the plan's where its own review said the plan was wrong — the diagnostics are taken
  over the transliterated rewritten tokens, a wordless chunk is skipped as the narrator writes
  silence, `<center>` blocks go whole, and the first line of output carries the device and versions
  the heading is written from. The implementer's process stalled without delivering a report; the
  controller checked its artifacts, spoke the one chunk that lost its timings again to name its
  cause, and took the review's corrections into a second measurement.
- **Task 10 — the docs.** The README (the language rows, the engine row, the engines, sync-map,
  narrator, bundle and licensing prose), a licensing section in `docs/tts-licensing.md`, the
  `list_voices` row in `docs/mcp.md`, and in `AGENTS.md` the tool row, the synthesize paragraph,
  the `tts.ts` listing and the Serbian OCR sentence. It left a placeholder where the speed
  belonged, as the plan asked, and Task 9's figure replaced it. `AGENTS.md` also gained one
  paragraph this session earned: the server suite's global setup drops and recreates one template
  database, so two server test processes at once skip hundreds of tests that are not failing.
- **Task 2, the guard's second and third corrections.** The rewritten guard's review found one
  Important gap, in the file that runs the real phonemiser: four of the six measured hazards
  asserted only that the reading as written differed from the reading after the guard — and a
  `None`, what the program records when the phonemiser refuses the text, passes that. Each is
  pinned on the phones now, against a reference: the exponent that is silent (`10⁻³` reads like
  `10`), the digit that vanishes (`٣ године` like `године`), the digraph that loses its ž (`Ǳив`
  like `Div` — the review had it as letter names; that reading belongs to its compatibility
  form), the word split in two (`ku ća` against `kuća`). The Minors went with them: two
  superscript runs sharing a notice key hid one of their changes; a signed run after three
  letters (`мол⁻¹`) and a square a letter follows (`sin²x`) were dropped as footnote markers; a
  match spanning two written tokens (`25 ° C`) gave the second no time; the property case over
  the corpus could not fail; five comments no longer matched what was measured (`ʻ` is read as
  its code point's digits, not refused; `књига²` reached the voice as "knjiga dva"); a `\r\n`
  line end did not join the split word. One deviation of that fix wave was corrected back by the
  controller: identical superscript runs were reported twice, where every other change is said
  once.
- **After the tasks: the final review and the fix waves that answered it.** The whole branch was
  reviewed in two halves on 2026-12-25 (engine: Approved with comments; app: Needs fixes), the fix
  wave in both halves again, the follow-ups to those reviews once more, and the closure of that
  review a fourth time. Every finding, where it was closed and in which commit, is recorded in
  `docs/review-2026-12-25-serbian-croatian.md`; the fourth review's own report is
  `docs/reviews/2026-12-25-serbian-croatian-followups-review.md`. The languages plan carries the
  same record by task in its "As executed and reviewed" section.
