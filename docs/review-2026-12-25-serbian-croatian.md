# Serbian and Croatian — review record (2026-12-25)

Reviewed: the branch `feat/serbian-croatian-narrator` against its merge-base with `main` (`2b170bf`),
in two halves read by two reviewers in parallel — the narrator engine (a 3859-line diff) and
"Serbian and Croatian as languages of the app" (1694 lines) — on 2026-12-25, after every task of the
two plans had been implemented and reviewed as it landed. The record was closed on 2026-12-26, with
the findings of the last review; the file keeps the date of the review it is named for.

No reviewer ran anything: every verdict is a reading, and every "closed" below is the controller's,
with the failing test or the mutation that proved it. A commit is cited only where it closed
something. The same record by task is in the two plans, each under a heading near the top that says
what moved (`docs/serbian-narrator-plan.md`, `docs/serbian-croatian-languages-plan.md`), and the
narrator plan's own review is `docs/serbian-narrator-plan-review-2026-12-24.md`.

This is a fork that stays its own (`acailic/libratory-srb`, of `subev/libratory`): nothing here was
sent upstream, and libratory.dev was not told.

## What the feature is

- **The narrator.** Nine Serbian voices, `sr-styletts2:<name>`, through
  `scripts/synthesize_sr_tts.py` and the vendored release code in `scripts/sr_styletts2/`
  (`adlinga/styletts2-76m-serbian`, at a pinned revision). Word timings come from the model's own
  per-phoneme durations. A protective layer stands in front of a phonemiser that both refuses what a
  reader can say and reads garbage without an error: it spells out what it can, drops the rest, and
  reports every change; a sentence it still cannot make speakable fails the chapter, naming it.
  There is no speed control — the model has none.
- **Croatian.** `say:lana-croatian-croatia`, macOS only: one narrator, by the owner's decision.
- **The app.** Serbian and Croatian in the voice table, the preview sentences and numbered-chapter
  detection. In OCR a Serbian file is read in the script its pages are printed in, Cyrillic or
  Latin. An export says which language it is written in — once, in its package and in the reader
  layer beside it. A hyphenated line break is rejoined in every script.

## The rounds

| Round | What was reviewed | Verdict |
| --- | --- | --- |
| The narrator plan (2026-12-24) | the plan as first written, 2721 lines, ten tasks | fix first — 0 Critical, 8 Important, 10 Minor |
| Each narrator task as it landed (2026-12-24 and 2026-12-25) | Tasks 2–9 | Needs fixes for Tasks 2 (three reviews in a row), 3, 6 and 8; Approved for 4, 5 and 7; Approved with comments for 9. Tasks 1 and 10 had no separate review |
| The languages plan's tasks (2026-12-24) | Tasks 1–5, as they landed | Task 4: one Important, in a line the brief itself had dictated, closed before the next task |
| (2026-12-24) | the minors of the languages plan, then everything else its reviews had left open | closed in two passes |
| The first review of the languages work (2026-12-24) | after two fix passes | Needs fixes — 0 Critical, 1 Important, 6 Minor; all seven closed the next day, before the final review |
| **The final review of the whole feature (2026-12-25)** | the engine | **Approved with comments — 0 Critical, 1 Important, 4 Minor, 6 nits** |
| | the app | **Needs fixes — 0 Critical, 1 Important, 10 Minor, 5 nits** |
| The reviews of the fix wave (2026-12-25) | the engine | Approved with comments — 0 Critical, 0 Important, 0 Minor, 5 nits |
| | the app | Approved with comments — 0 Critical, 0 Important, 4 Minor, 9 nits |
| The review of the follow-ups (2026-12-25) | `ec8d7f1`, `a6ab102`, `fa50491` | Approved with comments — 0 Critical, 0 Important, 3 Minor, 5 nits |
| **The review of that closure (2026-12-25)** | `f95f32c`, `b72b2fb`, `d45df59` and the documentation | **Approved with comments — 0 Critical, 0 Important, 4 Minor, 6 nits** |
| The review of the fourth review's closure (2026-12-26) | `4c3be3b`, `d1ffe5b`, `44eefcb` and the documentation | Approved with comments — 0 Critical, 0 Important, 2 Minor, 6 nits |

No round found a Critical finding. The per-task rounds are closed in the plans' notes on execution;
from the first review of the languages work on, every finding is also below.

## The final review — the engine

**Approved with comments — 0 Critical, 1 Important, 4 Minor, 6 nits.**

- **E1 — Important. The soft-hyphen join could not fire from the server.** `lib/tts-chunks.ts`
  collapses every whitespace run of a paragraph to one space before the narrator reads a chunk, so a
  word the typesetter split reached the guard as `ку­ ћа`, never with the line end the join
  required; the guard answered `ку ћа`, two fragments, and a unit test pinned exactly that.
  → **Closed, `6c76e2d`.** The join crosses spaces and tabs with at most one optional line end
  (`_LINE_END` in `scripts/sr_styletts2/text_guard.py`); a blank line is still a paragraph break.
  The pin flipped, and both forms are among the hazards the real phonemiser is asked about.
- **E2 — Minor. The model's revision and the nine voice names were restated three times, tied by no
  test.** → **Closed, `6c76e2d`.** The narrator imports `SR_REPO` and `SR_REVISION` from
  `scripts/models.py` and defines neither; `sr-g2p.test.ts` asserts that the narrator's voices, the
  bundle's and the catalogue's are one list, name for name.
- **E3 — Minor. The MCP `list_voices` description promised a gate that was not there** ("once
  downloaded"). → **Closed, `ec68942`.** It says the narrators need their bundle and names both ways
  to get it. No gate was added, because the MMS voice has none either. `docs/mcp.md` says the same.
- **E4 — Minor. An unspeakable chunk named neither the chunk nor the rewrite it had been given**,
  and the sentence it named was in its guarded form, which the reader cannot find in the book.
  → **Closed, `6c76e2d`.** `Unspeakable` carries the chunk's notice, its message says "…; the chunk
  was rewritten: ½→pola", and the narrator's failure line names the chunk:
  `Error: Chunk 3: the Serbian voice cannot speak sentence 1 of 2: …`.
- **E5 — Minor. The fraction notice kept only the first of two different rewrites** — `½` is "pola"
  or "i po" by context. → **Closed, `6c76e2d`.** A fraction reports under a key made of the
  character and its words; the same change twice is still said once.
- **E6 — nits.** The dispatch test had proved only that the cap is under 240 → **closed,
  `6c76e2d`**: this engine's own 180 cap and 40 floor are pinned. A `voice-catalog.test.ts` line
  that passed by construction → **closed, `6c76e2d`**: the row is asserted by what only it says.
  Two were dismissed with reason and not changed: the end-to-end case asserts an empty stderr,
  which is the contract (the server shows stderr only on a failed run, so a new warning is worth
  failing on); and the guard runs twice per spoken chunk — both runs are pure and answer the same.

## The final review — the app

**Needs fixes — 0 Critical, 1 Important, 10 Minor, 5 nits.**

- **A1 — Important. An unreadable page script stood in with the Cyrillic pack.** For a book set to
  `sr` the pack follows the page's script, which OSD read on one page. When OSD answered nothing,
  the language's first pack stood in: a Latin-script file was read with the Cyrillic pack or, with
  only `srp_latn` installed, refused a pack the book did not need. On the paid path the same choice
  left nothing placed, and that path sampled one of the model's compact JPEGs.
  → **Closed, `de700ae`; finished by `a6ab102` and `f95f32c`.** Both engines sample the same way —
  page 5, page 20 and the middle page, rendered at 300 dpi — and go through one decision
  (`chooseScriptPack` over `packsForUnknownScript`): exactly one pack installed stands in by name and
  the log says so; both installed are tried against the last page asked, the larger share of
  confident words wins and both shares are logged; neither fails naming both. For a language written
  in two scripts every candidate page is asked and the script most pages read in decides — the later
  page where they split evenly (`4c3be3b`).
- **A2 — Minor. The OCR try page preselected the Cyrillic pack for a Serbian book.** → **Closed,
  `de700ae`**: the pack of the page's own script (`preselectOcrPack`).
- **A3 — Minor. `PACKS_BY_SCRIPT` had no `srp_latn`.** → **Closed, `de700ae`.**
- **A4 — Minor. The Extract modal overstated the script detection** ("on each page"), and its note
  changed once the pack list loaded. → **Closed, `de700ae`**: the script is read "from a few of its
  pages", and the note is decided by whether the language follows the script.
- **A5 — Minor. ElevenLabs voices did not preview in Serbian or Croatian** — `previewLanguageFor`
  accepted a language only from the hashed sentence table, and Polish, Dutch, Swedish and Danish
  were excluded by the same line. → **Closed, `46a15a2`.** The brief's premise, that the test
  protected cached previews, was false — the preview file's name already carries the language — so
  the test was corrected rather than kept.
- **A6 — Minor. The text fallback did not reach the read-along EPUB, and one file could carry two
  answers.** → **Closed, `68c8317`; finished by `ec8d7f1` and `b72b2fb`.** The worker resolves an
  export's tag once and hands the same tag to the builder and to the layer. The finding's premise
  that a rewrite's layer was fed the preset id did not reproduce — `lib/p2af.ts` already fed it the
  book's language — and that case stays as a pin.
- **A7 — Minor. `AGENTS.md`'s paragraph 0d described a Vision reader the paid path does not use.**
  → **Closed** in `AGENTS.md`, committed with this record: the paragraph says what the code does,
  and Vision runs in the fixture capture only.
- **A8 — Minor. The archived spec's preface undercounted its disagreements with the code.**
  → **Closed** in `docs/serbian-croatian-narrator-spec.md`: six, with the languages plan named for
  Part 3.
- **A9 — Minor. Hyphenated line breaks were not rejoined in either script** — `(\w)-\n(\w)` is
  ASCII-only. → **Closed, `46a15a2`; corrected by `fa50491`** when the review of the fixes found the
  new rule joining a spaced hyphen.
- **A10 — tests.** No server test turned the names "Serbian" and "Croatian" into codes, so deleting
  either table entry would have shipped `lang="und"` with nothing red; a `custom-<slug>` case
  passed whether it read the book's language or the lane's key; `language-code.test.ts` repeated
  itself. → **Closed, `68c8317`.**
- **A11 — nits.** `language-code.ts` missing from `AGENTS.md`'s listing of `lib/`; the README's
  Croatian row; "we" in `docs/tts-licensing.md`. → **Closed** in those three files, committed with
  this record. The MCP description was the engine's E3.

## The reviews of the fix wave

**Engine — Approved with comments, 0 Critical, 0 Important, 0 Minor, 5 nits.** All in `6c76e2d`
unless said.

- A wording case in `sr-text-guard.test.ts` passes on the old code too → **no change**: it pins the
  wording, and the join is pinned beside it.
- A comment in the dispatch test named one sentence length for four cases → **corrected**.
- The constants half of E2 had no pin: a local `SR_REPO = …` in the narrator would have gone
  unnoticed → **closed**: an ungated case reads the narrator's source. Mutation proof: with
  `SR_REVISION = "mutant"` appended, the case fails.
- `_LINE_END`'s name → **dismissed, taste**: the comment above it says what it matches.
- The soft-hyphen rule's edges were unpinned, and one expression was the only guard for the end of
  the text → **closed**: five pins. Mutation proof: with the guard removed, `protect("ку­")` raises
  `IndexError` and the case fails.
- Outside the diff: `ẞ`, the one letter that maps by its neighbours, reported by its character alone
  → **closed** (RED: `expected 'ẞ→SS' to be 'ẞ→SS, ẞ→ss'`). `lib/extracted-text.ts` requires a line
  end before it strips a soft hyphen → **left as it is**, under "Left as it is" below.

**App — Approved with comments, 0 Critical, 0 Important, 4 Minor, 9 nits.**

- **M1.** Two export paths still answered twice: a text EPUB's package took the tag the worker had
  resolved while the reader layer beside it wrote `und`, and a bilingual EPUB without pages did the
  same through its builder. → **Closed, `ec8d7f1`**: `buildTextP2afLayer` takes the resolved tag,
  `buildBilingualExportLayer` resolves it once and returns it. RED through the worker: the layer
  said `und` where the package said `sr`.
- **M2.** The normalizer's new rule joined a spaced hyphen at a line end: `vratima -\na` became
  `vratimaa`. → **Closed, `fa50491`**: only a hyphen attached to its letter is rejoined. RED:
  `expected 'onsledeći' to be 'on -\nsledeći'`.
- **M3.** The LLM trial case was green only on a machine without `srp` installed. → **Closed,
  `a6ab102`**: it pins the logged decision and accepts either outcome; both cases that run real
  binaries say what they need and skip without them.
- **M4.** The with-pages bilingual export's tag had no test. → **Closed at the unit**
  (`buildP2afLayer`'s `options.language`, `lib/p2af.test.ts`); that branch of the worker is left
  unpinned, with the reason under "Could not verify".
- **N1–N9.** A `switch` without the `never` default → closed; `detectScript` took no abort signal
  → **closed, `a6ab102`**; `mockInstalled.packs` was mutated and never reset → **closed,
  `a6ab102`**; `packForBookLanguage` had no caller left → **removed, `a6ab102`**;
  `scriptSamplePages` was untested → **closed, `a6ab102`**; a page 5 in a third script stopped the
  sampler and the trial ran on it → **closed, `a6ab102`**, then superseded by the majority rule in
  `f95f32c`; two imprecisions in `AGENTS.md`'s paragraph 0d → **closed** with this record; tests
  that needed something they did not name → **closed, `a6ab102`**; two licensing lines past the
  wrap and "region subtag" for `sr-Latn` → **closed**, in `docs/tts-licensing.md` with this record
  and in `ec8d7f1`.

## The review of the follow-ups

**Approved with comments — 0 Critical, 0 Important, 3 Minor, 5 nits**, on the three commits that
closed the two reviews above.

- **M1.** The sampler's comment gave an English abstract as a page that must not end the search —
  English is printed in Latin, a script Serbian reads — and, worse, the sampler stopped at the first
  page reading in one of the language's scripts, so a Cyrillic book with a Latin abstract on page 5
  was read as Latin. → **Closed, `f95f32c`; finished by `4c3be3b`**: every candidate is asked, the
  script most pages read in decides — the later page where they split evenly — and the tally is
  logged naming each page that lost with its own script. RED: `{ script: 'Latin', page: 5 … }` where
  `{ script: 'Cyrillic', page: 20 … }` was expected.
- **M2.** Three wirings had no test. → **Two closed**: `sampleBookScript`'s own case (`f95f32c`),
  and the bilingual export without pages through the worker (`b72b2fb`). The third is M4 above.
- **M3.** A rewrite lane of a book with no language claimed English. → **Closed, `b72b2fb`**: where
  the book says nothing, the lane's own text answers. RED through the worker: `expected 'en' to be
  'sr'`.
- **N1–N5.** A header claiming two cases were the file's first to run the real pdftoppm; a comment
  calling the trial page the book's middle; a revision pin that let `SR_REPO: str = …` through; a
  stand-in EPUB that listed one manifest item for every chapter and kept the chapters outside the
  package; a plan still saying the first page OSD answers. → **Closed**: the first two in
  `f95f32c`, the pin in `d45df59` (with the narrator mutated to an annotated assignment the case
  fails, and the earlier pattern stayed green), the stand-in in `b72b2fb` (`test/minimal-epub.ts`,
  one file, one item and one spine entry per chapter, its shape pinned through a real export), the
  plan in `docs/serbian-croatian-languages-plan.md`.

**Found while closing the stand-in, by no review.** `assemble-document.test.ts` stubbed
`env.DATA_DIR` and expected its exports under the case's own directory. `lib/paths.ts` reads
`DATA_DIR` once, when it loads — from the suite's setup file, through the schema, before any test
file's stub exists — so every run of that file left its exports under the checkout's
`packages/server/data/output/`. Both worker test files remove what they write there now (`b72b2fb`).

## The fourth review

**Approved with comments — 0 Critical, 0 Important, 4 Minor, 6 nits**, on the three commits that
closed the third review and on the documentation that goes with them; its report is
`docs/reviews/2026-12-25-serbian-croatian-followups-review.md`. The reviewer had no way to write a
file, so the report there is as it was received, with the controller's dispositions after it.

- **An even split was decided for page 5** — the front-matter candidate, and the page the later
  candidates exist to get past. Latin on page 5 against Cyrillic on page 20 read Latin: the case
  the majority rule was added for, in every file with two candidates and in every three-candidate
  file where one page gave OSD nothing.
  → **Closed, `4c3be3b`**: the script first read on the later page wins a tie. RED: `expected {
  script: 'Latin', page: 5 … } to match object { script: 'Cyrillic', page: 20 … }`.
- **The tally gave every lost page the first one's script**, so a line could call a Cyrillic page
  Han. → **Closed, `4c3be3b`**: each lost page is named with its own, and where the language's own
  scripts tied the line says "the later page deciding".
- **"Every case in this file" was not true**: only the cases of `ocr-llm.test.ts` that run the
  engine render a page. → **Closed, `4c3be3b`**, and in the languages plan's own record of the
  third review.
- **A plan quoted a log line with a pack name the code never prints.** → **Closed** in
  `docs/serbian-croatian-languages-plan.md`.
- **Nits.** The shape case's pattern needed the bracket this machine's `unzip` prints → **closed,
  `d1ffe5b`**. "Six sampler cases, two of them through" read as six in all → **closed** in the
  plan. The revision pin took a line-initial comparison for a definition and could not see an
  import under the name → **closed, `44eefcb`**: with an import under the name added to the
  narrator the case fails, and a comparison that starts a line leaves it green. The worker's
  comment said the text exports read a lane's language the same way → **softened, `d1ffe5b`**, and
  the one difference is under "Left as it is". The stand-in's comment called the whole file
  a well-formed EPUB 3, its HTML chapters included → **corrected, `d1ffe5b`**. The rewrite-lane case could not tell the lane's text
  from the original's → **closed, `d1ffe5b`**: the original is English now, and with the worker made
  to read the original the case fails (`expected 'en' to be 'sr'`).

That closure was read once more: **Approved with comments — 0 Critical, 0 Important, 2 Minor, 6
nits**, its report `docs/reviews/2026-12-26-serbian-croatian-closure-review.md`. The two Minor
findings were statements the closure itself had made stale — a test comment calling every file of 39
pages or more a two-candidate file (from 41 it has three), and two counts of sampler cases in the
languages plan — and both are corrected. Of the nits: the tie between the two later pages is asked
on a 50-page file now, where the earlier rule answered the other way (with the tie clause removed
from the code, the three tie cases fail); a header in `ocr-llm.test.ts`, two test titles and the
stand-in's two callers say no more than is true; and "a Latin abstract on page 5 changes nothing"
carries its one exception, here and in `AGENTS.md` — it holds as long as one other sampled page
reads Cyrillic. One nit is recorded under "Left as it is", not closed: the edges of the narrator's
revision pin.

## Verification

Each line is a committed tree exported with `git archive` and checked alone: `pnpm lint` (69 warnings
and 0 errors every time, all older than this branch), `pnpm typecheck` (exit 0 every time), then
every suite against the fork's own database.

| Tree | desktop | web | server |
| --- | --- | --- | --- |
| `9712a39`, before the first merge (12:51) | 50 passed | 193 passed | 148 files passed + 1 skipped; 1304 passed + 5 skipped |
| `ec68942`, the engine half of the fix wave (14:17) | 50 passed | 193 passed | 1 failed, 1309 passed + 5 skipped |
| `fa50491`, the last commit of the follow-ups (14:45) | 50 passed | 198 passed | 149 files passed + 1 skipped; 1333 passed + 5 skipped |
| `d45df59`, the third review's closure (2026-12-25 15:32) | 50 passed | 198 passed | 149 files passed + 1 skipped; 1342 passed + 5 skipped |
| `44eefcb`, the last commit that changes code (2026-12-26 17:41) | 50 passed | 198 passed | 149 files passed + 1 skipped; 1346 passed + 5 skipped |

The one failure was a flake, not the commit's: `pdf-text-layer.test.ts`'s mixed-PDF case timed out
at 5000 ms under the whole suite's load (the Serbian end-to-end file renders on the GPU for 40
seconds beside it), in a file that commit does not touch; alone the file passes three of three in
about 1.4 seconds. `0301627` gives that case 30 seconds. The five skipped tests are
`ocr-llm-bg-scan.test.ts`, which needs a private fixture of published pages that is not in the
repository.

The commits after `44eefcb` change documentation, comments in three test files and one test case
asked on a 50-page file instead of a 34-page one. The tip that reaches `main` was verified the same
way once more before the stamp; a record cannot name the commit it is committed in, so that run's
numbers are in the stamp's note.

## How it reached `main`

`main` is protected by a gate, not by a setting: `scripts/review.mjs`, run from the pre-push hook,
refuses a push to `main` unless every non-merge commit in it is covered by a note under
`refs/notes/review`.

- **The first merge, `b2c6f58` (2026-12-25).** The tree as it stood after the final review's verdicts
  were in, `9712a39`, stamped on that commit and merged `--no-ff` from a separate worktree, never by
  switching branches in the working checkout. The stamp's level was "high (two reviewers: engine,
  app)" and its outcome line said both verdicts and that the fix wave follows.
- **The second merge, which carries this record.** The fix wave, its follow-ups, the closures of
  the third and fourth reviews and the two reviews after them, stamped on the final commit and
  merged the same way.

Both merge commits carry `[skip ci]`, and that is deliberate. The fork has GitHub Actions enabled
and inherits the upstream release pipeline: a push to `main` runs the tests, and success tags `v*`
and dispatches the release and Docker workflows, which run `scripts/ship.mjs` against release
secrets this fork does not have. A merge here would either fail there or publish a release nobody
asked for. So the tree is proven by the exports above instead, and no workflow has run and no tag
has been created on the fork. Turning the pipeline into something that fits the fork — at the least
disabling `deploy.yml` — is the owner's decision, not this record's.

## Could not verify

- **The stand-in and the trial on a real scan.** No real scan whose script OSD cannot read was at
  hand, so those two branches are exercised on blank pages and with an injected reader, and
  `confidentShare` has never been asked to tell two packs apart on a real page.
- **The script sampler on a real two-script scan.** Every majority, tie and silent-page case is
  answered from a table of what OSD would say. How often page 20 or the middle page gives OSD
  nothing on a real book, and whether the later-page rule reads the body of a real Cyrillic-and-Latin
  one, has not been measured.
- **The with-pages bilingual export through the worker.** It needs pages, a prepared pairing and
  timed recordings together; no worker-level fixture builds all three. Its mechanism is pinned at
  the unit.
- **How often the space form of a split word reaches the guard with the hyphen intact** for
  extracted prose — see the open edge below.
- **Lana's pronunciation.** The Croatian voice was checked by the length of what it produced and by
  the preview file, not by listening to it.
- **The narrator's realtime figures** are those measured for the plan, on one machine with nothing
  else on its GPU; they were not measured again for this record.
- **CI.** Nothing ran on the fork, by design (above).

## Left as it is, with the reason

- **A split word in extracted prose.** `lib/extracted-text.ts` strips a soft hyphen only after a
  line end, so a word that reaches it as two halves with a space and the hyphen intact stays split
  for every engine. The fork has no commit in that file, and changing what `cleanText` strips would
  alter the text every other engine reads; the guard's join covers where the space form arises —
  the raw-text fallback and a chapter's custom text.
- **The one-pack stand-in.** A Cyrillic book with only the Latin pack installed and a script OSD
  cannot read is read with the Latin pack, where refusing and asking for `srp` would have been
  right. The stand-in is logged by name, and a wrong-alphabet read is flagged by the garbled measure
  that offers Redo with Surya; refusing whenever the script cannot be read would bring back the
  refusal A1 removed for a Latin book with only the Latin pack. No real scan was available to
  measure a confident-share threshold, so none was invented.
- **`inferLanguage` answers `bg` for Cyrillic without discriminating letters and `en` for Latin.**
  That reading now reaches a synced EPUB's layer and, on re-import, the book row. It is the reading
  every text export already made, and the book's language stays editable.
- **`tasks/piper-voices.md` lists Serbian among the languages Piper covers.** Piper's one voice
  filed under `sr` is Sorbian, not Serbian. The fork does not use that voice and did not touch the
  file.
- **The narrator's revision pin is a guard, not a parser.** It catches an assignment to `SR_REPO` or
  `SR_REVISION` at the start of a line and an import under either name, and leaves three edges: a
  parenthesised tuple assignment, a plain re-import of the name without `as`, and a continuation
  line that begins with the name and carries a keyword argument, which would read as a definition.
  None is in the narrator.
- **A page 5 that is the only sampled page OSD could read decides the script.** Where the other two
  candidates give nothing, there is nothing to outvote it — and nothing to prefer over it either.
- **A lane of a book whose language is a name no tag can read.** Its text EPUB and PDF infer the
  language from the letters; its synced EPUB says `und`. Only a legacy or API-written string
  reaches it — every name in the picker is readable — and the difference is older than the fix
  wave. The comment at the resolution names it.
- **`README.md` still says "the few we recommend come first"** in one sentence. The branch changed
  only the Croatian row there; the sentence is upstream's.
- **Test artifacts under `packages/server/data/`.** Tests run with that package as their working
  directory resolve the relative `DATA_DIR` there, and several of upstream's test files write under
  it without removing anything; about 25 MB of fake audio and EPUBs from earlier runs is there now,
  gitignored. The two files this branch added or changed now remove what they write; the rest is
  upstream's.
