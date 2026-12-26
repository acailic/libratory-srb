*The reviewing agent had no file-write tool, so the controller saved its report below as it was
received, with the markup it travelled in decoded and nothing else changed. The controller's
dispositions follow the report after the rule.*

# The closure of the fourth review — review (2026-12-26)

Reviewed: the range `d45df59..44eefcb` on `feat/serbian-croatian-narrator` (`4c3be3b`, `d1ffe5b`, `44eefcb`) from the saved diff `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.superpowers/sdd/review-followups-3.diff` (269 lines). The documentation was read from `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.superpowers/sdd/review-followups-3-docs.diff` (368 lines). The two review files were read directly:

- `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/review-2026-12-25-serbian-croatian.md`
- `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/reviews/2026-12-25-serbian-croatian-followups-review.md`

Each claim was then checked against the working tree. The reviewer ran nothing: no test, no typecheck, no lint, no git command, no server, no docker. Every verdict below is a reading. Nothing under `vers2/` was opened.

Two things changed while the review ran; both are reported as they stood at the last read.

- **The two review files were read twice.** The first read had `FOURTH_REVIEW_VERDICT`, "the earlier page where they split evenly" and no addendum. The second has none of the three. Line numbers below are the second read's (331 lines and 372).
- **The documentation is committed.** `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.git/logs/HEAD:62-63` shows `88d6cd5` and `9e2660f` after `44eefcb`, so the tip is no longer `44eefcb`. `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.git/refs/heads/main:1` still reads `b2c6f58`, the first merge only.

## Verdict

**Approved with comments** — 0 Critical, 0 Important, 2 Minor, 6 nits.

The three commits close all ten findings of the fourth review as claimed. The tie rule, the tally line and the pin do what their comments say, and the tests fail on the code each commit replaced. The two Minor findings are statements that are no longer true of the tree: one comment in a test, and two counts in the languages plan that `4c3be3b` itself made stale. The corrections the record still needs are in the last section and are not counted here.

## Critical

None.

## Important

None.

## Minor

1. **A test comment says every file of 39 pages or more has two candidates; from 41 pages they have three.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.test.ts:119`, "39 pages and more give two candidates".
   - What is wrong: `scriptSamplePages(41)` is `[5, 20, 21]`, because the middle page is its own candidate again above 40 (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.ts:203`). Only 39 and 40 pages give `[5, 20]`. The case's premise is true, since it asserts `[5, 20]` on the next line; only the comment's range is wrong.
   - Why it matters: "comments must match the code" is the rule this range closes under.
   - Fix: "A 39- or 40-page file gives two candidates, so two pages that disagree always split evenly".

2. **The languages plan's counts of sampler cases were made stale by the closure that cites them.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md:124`, "six sampler cases and two more through `sampleBookScript`"; and `:172`, "read as six in all; there are eight".
   - What is wrong: after `4c3be3b` there are nine cases under `samplePageScript` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.test.ts:73-142`) and two under `sampleBookScript` (`:144-156`). That is eleven where the fourth review counted eight. The second sentence is offered as the correction of the first and is now false of the tree.
   - Also in that file: the heading at `:25` dates the section "2026-12-24 and 2026-12-25", and the fourth-review block at `:159` says the later page "wins a tie now". That closure was committed on 2026-12-26.
   - Why it matters: the section promises that where it and the tree disagree, the section says what moved.
   - Fix: `:124` "six sampler cases at that commit and two more through `sampleBookScript`". `:172` "there were eight, and the three tie cases of `4c3be3b` make eleven". `:25` "2026-12-24 to 2026-12-26".
   - The addendum's row for Nit 2 quotes the first sentence as written (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/reviews/2026-12-25-serbian-croatian-followups-review.md:358`); it needs no change once the plan's sentence carries "at that commit".

## Nits

1. **"For every case here that runs the engine" has one exception.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-llm.test.ts:28`.
   - What is wrong: "refuses without a saved transcription" (`:312-316`) calls the engine's `replaceWords` and is refused at `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-llm.ts:883`, before `withPreparedPages` renders a page (`:886`). Every other case that calls the runner renders one (`:614`, `:516`). Nothing turns on it.
   - Fix: "for every case here that gets as far as a page".

2. **One new case passes on the code the commit replaced.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.test.ts:113-116`, "decides a tie between the two later pages for the later one".
   - What is wrong: with Han on 5, Latin on 20 and Cyrillic on 17, page 20 is both the later page and the first of the two asked. The earlier rule, the first read with the top count, answers the same. The case pins that the tie goes neither to the smaller page nor to the last one asked; the direction is pinned by the case above it (`:104-111`), which the earlier rule fails.
   - Fix, only if this case is meant to pin the direction on its own: a 50-page file has the candidates `[5, 20, 25]`, and `{ 20: "Latin", 25: "Cyrillic" }` must answer Cyrillic on 25. Preference.

3. **Two titles say a little more than their cases exercise.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.test.ts:173` and `:183`.
   - What is wrong: "naming each page that lost with its own script" has one lost page in each sub-case, and the line before `4c3be3b` prints the same text for both; the per-page pin is the next case (`:186-188`). "Says when no majority spoke" is true only of a tie between the language's own scripts: the second sub-case (`:190-191`) has one page of two and says nothing, by design.
   - Fix: `:183` "…and says when the language's own scripts tied".

4. **The pin's remaining edges: to record, not to close.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/sr-g2p.test.ts:142-147`. The narrator's three occurrences of the names are `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/scripts/synthesize_sr_tts.py:36`, `:67` and `:69`, and none begins a line.
   - "tupled" (`:142`) is true of `SR_REPO, SR_REVISION = …`. The parenthesised `(SR_REPO, SR_REVISION) = …` begins with `(` and is not caught.
   - "On any line but a comment, so prose that mentions the name is left alone" (`:145-146`) is true of `#` lines only. A docstring or string literal containing "as SR_REPO" goes red. No line of the narrator has the phrase.
   - An import that rebinds the name without `as`, `from x import SR_REPO` on a second line, passes all three patterns.
   - A false positive is waiting: a continuation line that begins with the name and carries a keyword argument, such as `SR_REPO, "model.safetensors", revision=SR_REVISION,`, reads as a definition, because any `=` after the name counts. It does not fire today, since `:67` and `:69` begin with `model_path` and `hf_hub_download`.
   - The two questions put: the lookahead is not bypassed by a comparison later in the line (it reads only up to the first `=`), and the parenthesised multi-line import is caught (`^` matches at every line, so `    y as SR_REPO,` is a line of its own).
   - Disposition: no further commit. The two gaps and the one false positive belong under "Left as it is" in the record.

5. **The stand-in's two callers still call it well-formed.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/workers/assemble-document.test.ts:29-30` and `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/workers/prepare-bilingual.test.ts:24-25`, "a minimal, well-formed EPUB stands in".
   - What is wrong: the fourth review's Nit 5 named only the stand-in's own comment, and that is the one `d1ffe5b` corrected. The chapters are still written as HTML (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/test/minimal-epub.ts:73`), so the same overclaim stands where the stand-in is used.
   - Fix: "a small EPUB" in both.

6. **"A Latin abstract on page 5 of a Cyrillic book changes nothing" still has one exception.**
   - Where: `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/AGENTS.md:388` and `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md:83`.
   - What is wrong: it holds wherever one other candidate reads Cyrillic, by majority or by a tie decided for the later page. Where the other two candidates give OSD nothing, page 5 is the only page that read and Latin wins (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.ts:269-270`, `:290`).
   - Fix: "changes nothing unless no other sampled page reads Cyrillic".

## Verified by reading

**The ten findings of the fourth review, each closed.**

- Minor 1, the tally: closed in `4c3be3b`. Each lost page is named with its own script (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.ts:384`). The comment is as wide as the branch (`:373-374`). The three-way case is pinned (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.test.ts:186-188`).
- Minor 2, the even split: closed in `4c3be3b` by the preferred fix (`ocr-tesseract.ts:282-291`). The tests are at `ocr-tesseract.test.ts:104-111` and `:118-123`; the tally says when a tie decided (`ocr-tesseract.ts:382-385`). The residue is Nit 6.
- Minor 3, "every case in this file": closed in `4c3be3b` at `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-llm.test.ts:26-29` and at `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md:137-138`. The residue is Nit 1.
- Minor 4, the quoted log line: closed at `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md:120-123`, "whenever a page read in another script" and "reading it as Serbian". `packName("srp")` is "Serbian" (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/tessdata-manifest.ts:101`).
- Nit 1, the pattern: closed in `d1ffe5b` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/workers/assemble-document.test.ts:141`).
- Nit 2, the count: closed at the time; stale again (Minor 2).
- Nit 3, the pin: closed in `44eefcb` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/sr-g2p.test.ts:144`, `:147`).
- Nit 4, the worker's comment: softened in `d1ffe5b` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/workers/assemble-document.ts:318-322`) and recorded in the record at `:320-323`. The softened sentence is true: the text export infers (`assemble-document.ts:158`), and the synced EPUB passes the raw name on (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/document-html.ts:135-141`), which the builder turns to `und` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/readaloud-epub.ts:232`).
- Nit 5, the stand-in's comment: corrected in `d1ffe5b` (`minimal-epub.ts:21-30`). The residue is Nit 5.
- Nit 6, the lane case: closed in `d1ffe5b`. `ENGLISH` has 58 Latin letters and no Cyrillic, so it reads `en` (`document-html.ts:168`; the constant is at `assemble-document.test.ts:46-47`).
- The notes outside that diff: `AGENTS.md:388` now reads "trusted only from confidence 1 up", and the code trusts exactly 1 (`ocr-tesseract.ts:192`). The narrator plan's "Superseded" note is at `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-narrator-plan.md:4830-4832`.

**A. `mostReadScript`** (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-tesseract.ts`)

- The tally keeps each script's first page and its count (`:282-287`). The winner is the highest count; on equal counts, the larger first page (`:290`). The page answered is the winner's first page (`:292`).
- All three in one script: one entry, count 3, page 5.
- Latin on 5 and 17, Cyrillic on 20: Latin, 2 to 1, page 5.
- A page that gives OSD nothing never enters `reads` (`:262`).
- Han on 5, Latin on 20, Cyrillic on 17: Latin on 20, because 20 is larger than 17.
- No page in a wanted script: the first script any page read (`:270`), or `{ script: null, page: null, reads: [] }` when nothing read.
- The no-`accept` path is untouched: the diff changes only the comment (`:232-242`) and `mostReadScript`. The loop still breaks at the first answer (`:264`), `wanted[0]` is answered (`:270`), `mostReadScript` is never called, and no `reads` is returned (`:274`). This is pinned at `ocr-tesseract.test.ts:74-86` and `:145-150`.
- "Larger page number" and "the later page" agree in every sentence: `ocr-tesseract.ts:235-239`, `:277-279`, the log at `:385`, the titles at `ocr-tesseract.test.ts:104`, `:113`, `:125`, `AGENTS.md:388`, and `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md:82`.
- No sentence is wrong because the order is `[5, 20, 17]`. The comment at `ocr-tesseract.test.ts:126-127` is right that the middle page is the last asked. The one consequence is Nit 2.

**B. The tally line** (`ocr-tesseract.ts:372-388`)

- `reads` undefined: `outvoted` is empty and the single-page line is printed (`:387`). The tally line is never reached without `reads`.
- In the tally branch there is at least one winning read and at least one lost one. The line is grammatical for one, two or more lost pages, and with or without the tie clause.
- `same` is the number of reads in the winning script (`:378`). `inOwnScripts` is the set `mostReadScript` counted, since `accept` and `scripts` come from one table (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/tesseract-languages.ts:70-85`).
- `tied` is true exactly when another of the language's own scripts has the winner's count (`:381-383`). A tie must set it; a foreign script with an equal count cannot (`ocr-tesseract.test.ts:190-191`).
- Whenever `tied` is true the winner's first page is the larger, so "the later page deciding" is true every time it is printed.
- The comment "where a page of the book read in another script" now matches the branch, which runs on `outvoted.length > 0` (`:377`).

**C. The tests** (`ocr-tesseract.test.ts`)

- `:104-111` fails on the earlier rule and on "smaller page"; `:118-123` fails on the earlier rule. Both pin what their titles say.
- `:113-116` fails on "smaller page" and on "last asked" (Nit 2).
- `:125-130` fails if the page answered is the deciding one rather than the first.
- `:186-188` fails on the line before `4c3be3b` ("page 5, page 20 read Han"), and `:190-191` fails without the own-scripts filter.
- Every hand-built `sampled` in the `chooseScriptPack` cases is one the sampler would answer for those reads.

**D. The pin** (`sr-g2p.test.ts:141-147` against `synthesize_sr_tts.py`)

- Annotated, chained and unparenthesised tuple assignments are all caught. `SR_REPO == other`, `!=`, `<=` and `>=` at a line start are not. `SR_REPO: str = "a" if x == y else "b"` is caught.
- `from x import y as SR_REPO` is caught on any line without a `#` before it.
- No false positive on the narrator as it stands.

**E. The shape pattern** (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/workers/assemble-document.test.ts:141`)

- `compression method:\s+(?:none \()?stored\b` accepts "none (stored)" and a bare "stored", and everything the old pattern accepted.
- No false positive is visible: nothing else in an entry block follows `compression method:` with "stored".

**d1ffe5b's comments**

- `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/test/minimal-epub.ts:21-30` is true of `:49-52`, `:62`, `:64`, `:73` and `:74-75`.
- The lane case can only be answered from the lane: `originals` is empty in the lane branch (`assemble-document.ts:218`, `:244-246`, `:323-325`).

**F. Conventions**

- No `!`, no `any`, no union widened, and no new table lookup in the diff.
- The `default` assigning to `never` is untouched (`ocr-tesseract.ts:418`).
- `outvoted[0]?.script` is gone with the need for it.
- No "we" in any added line of either diff. In the two review files the word appears only inside quotations.

**G. The documents**

- `AGENTS.md:388`: the no-language path (`ocr-tesseract.ts:436`, `:452-458`); page 5, page 20 and the middle at 300 dpi (`:30`, `:203`); `--psm 0` (`:189`); "from confidence 1 up" (`:192`). The Serbian sentence matches `:269-270`, `:290` and `:377-385`. The stand-in, the trial with both shares logged and the refusal naming both match `:396-418` and `tesseract-languages.ts:96-116`. The Vision sentence is gone from the paragraph, and `ocr-llm.ts` has no Vision reader.
- `AGENTS.md:619-623`: `exportLanguage` and `documentLanguage` are at `document-html.ts:115-131`. `languageCode` answers "en" for nothing set and "und" for what it cannot read (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/language-code.ts:14-20`).
- `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md`, the A1 bullet (`:75-93`):
  - the Tesseract engine throws and the paid path logs and goes on (`ocr-tesseract.ts:444`, `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/lib/ocr-llm.ts:398-401`, `:430`);
  - `tesseractLanguageForScript` has no caller but the fixture capture and its test (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/packages/server/src/scripts/capture-ocr-fixture.ts:54`).
- The same file, the third and fourth review blocks:
  - the quoted log lines match `ocr-tesseract.ts:385`;
  - the N1 bullet (`:137-138`) and the N2 bullet (`:139-140`, against `ocr-tesseract.ts:403`) are true;
  - the count sentences are Minor 2.
- `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-narrator-plan.md:2883-2889` is true as the previous review read "any assignment". The embedded block (`:2973-2987`) is identical to `sr-g2p.test.ts:135-149`.
- `README.md:232` and `docs/tts-licensing.md` in the diff: nothing false introduced.

## Could not verify

- Every command: `pnpm lint`, `pnpm typecheck`, the four touched test files and the whole suite. The record's rows for `44eefcb` and `9e2660f` (1346 passed) are the controller's. The rise from 1342 is consistent with the four cases `4c3be3b` added, by counting; it is not confirmed.
- Every quoted RED message and mutation proof, including:
  - `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/serbian-croatian-languages-plan.md:160` and `:179`;
  - `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/review-2026-12-25-serbian-croatian.md:220-221` and `:238-239`.
- One quoted RED message in particular. The plan's `:123` and the record's `:187-188` say "to deeply equal", which is the wording of `toEqual`. The assertion committed at `f95f32c` is `toMatchObject` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/.superpowers/sdd/review-followups-2.diff:107`), whose wording is "to match object". The quoted message is true only of a RED run made before the assertion took that form.
- The wording of `unzip -Zv` on this machine, on CI's ubuntu runner, and on any other build.
- OSD on real Serbian scans: how often page 20 or the middle page answers nothing, and whether the later-page rule reads the body on real two-script books. Every majority and tie case is answered from a table.
- Which text of the two review files is committed in `9e2660f`, and whether the second read was edited after it; what `origin/main` holds; and the notes under `refs/notes/review`.
- Carried over from the fourth review and not re-checked: linkedom's serialization, whether `Lana` is a voice `say -v '?'` lists, and the owner's `DATA_DIR`.

## Sentences to correct in docs/review-2026-12-25-serbian-croatian.md

The brief's premises no longer hold: at the second read the placeholder is gone, "the earlier page where they split evenly" is gone, and `4c3be3b`, `d1ffe5b` and `44eefcb` are cited. What follows is against the second read. Line numbers are in `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/review-2026-12-25-serbian-croatian.md`.

**Untrue**

1. Line 237, the fourth review's nits.
   - Current: "The stand-in's comment called its chapters well-formed XHTML → **corrected, `d1ffe5b`**."
   - Why: the comment called the whole file "a well-formed EPUB 3" and never said XHTML.
   - Corrected: "The stand-in's comment called the whole file a well-formed EPUB 3, its HTML chapters included → **corrected, `d1ffe5b`**."
2. Lines 274-275, "How it reached `main`". These describe an event that has not happened.
   - Current: "**The second merge.** The fix wave, its follow-ups and this record, stamped on the final commit and merged the same way."
   - Why: `main` is still at `b2c6f58`, and the sentence names neither the closure of the third review nor that of the fourth, though both are in the range.
   - Corrected, when it is done: "**The second merge.** The fix wave, its follow-ups, the closure of the fourth review and this record, stamped on the final commit and merged the same way."
   - Line 277, "Both merge commits carry `[skip ci]`", is true of one merge until then.
3. Line 1, the title, "(2026-12-25)".
   - Why: the record now carries the closure of the fourth review, the verification of `44eefcb` (line 253, dated 2026-12-26) and this review.
   - Corrected: keep the file name and add to the first paragraph "closed on 2026-12-26".

**Imprecise as a statement of the tree now**

4. Lines 185-188, M1 of the follow-ups review.
   - Current: "→ **Closed, `f95f32c`**: every candidate is asked, the script most pages read in decides, and the tally is logged naming the page that lost. Where the pages split evenly the earlier page won at first; the fourth review, below, moved that to the later one."
   - Corrected: "→ **Closed, `f95f32c`; finished by `4c3be3b`**: every candidate is asked, the script most pages read in decides — the later page where they split evenly — and the tally is logged naming each page that lost with its own script."
5. Line 98, A1.
   - Current: "For a language written in two scripts every candidate page is asked and the script most pages read in decides."
   - Corrected: "… and the script most pages read in decides — the later page where they split evenly (`4c3be3b`)."

**Missing**

6. Lines 34-46, the rounds table: no row for the closure of the fourth review or for its review. Add:
   `| The review of that closure (2026-12-26) | `4c3be3b`, `d1ffe5b`, `44eefcb` and the documentation | Approved with comments — 0 Critical, 0 Important, 2 Minor, 6 nits |`
7. Lines 209-239, "The fourth review": nothing says the closure was reviewed again. Add one closing line once this report is saved, in the form of lines 211-214: the range, the verdict, and the report's path.
8. Lines 285-299, "Could not verify": add the sampler on a real two-script scan. Every majority, tie and silent-page case is answered from a table, and no real Cyrillic-and-Latin scan has been sampled.
9. Lines 301-330, "Left as it is, with the reason": optional, from Nits 4 and 6.
   - The pin's edges: a parenthesised tuple assignment, a plain re-import without `as`, and a keyword argument on a continuation line that begins with the name.
   - A page 5 that is the only sampled page OSD could read decides the script.

**True as they stand, for the record**

- Lines 46, 211-235 and 238-239.
- The verification table and line 262.
- Lines 266-268, on the gate: a note on the final commit covers every commit back to where the branch left `main` (`/Users/aleksandarilic/Documents/github/acailic/libratory-srb/scripts/review.mjs:1-7`, `:59-68`).
- Lines 320-323, the unreadable-language difference.
- Lines 324-325, the README sentence.

The previous report is consistent with its header now: the dispositions it promises at `:1-3` are at `/Users/aleksandarilic/Documents/github/acailic/libratory-srb/docs/reviews/2026-12-25-serbian-croatian-followups-review.md:346-371`. One thing is left to do there: after this review it needs the same kind of addendum, or its header's "with no addendum" premise will describe the wrong file.

---

## Addendum — the controller's dispositions (2026-12-26)

Nine of the ten findings were closed; the tenth is recorded, as the review proposed. The whole-feature record, with these in their place, is `docs/review-2026-12-25-serbian-croatian.md`.

| Finding | Closed by |
| --- | --- |
| Minor 1 — "39 pages and more give two candidates" | the comment: a 39- or 40-page file |
| Minor 2 — the plan's counts and dates | the languages plan: "at that commit"; "there were eight, and the three tie cases of `4c3be3b` make eleven"; the section dated 2026-12-24 to 2026-12-26 |
| Nit 1 — "every case here that runs the engine" | the header: "gets as far as a page" |
| Nit 2 — the tie case passed on the earlier rule | asked on a 50-page file now — `[5, 20, 25]`, Latin on 20, Cyrillic on 25, answering Cyrillic on 25; with the tie clause removed from `mostReadScript` it fails, as do the other two tie cases |
| Nit 3 — two titles | narrowed to what their cases exercise |
| Nit 4 — the pin's edges | **recorded, not closed**: under "Left as it is, with the reason" in the whole-feature record |
| Nit 5 — the stand-in's callers | "a small EPUB" in both |
| Nit 6 — the exception | `AGENTS.md`, the languages plan and the record: the abstract changes nothing unless no other sampled page reads Cyrillic |

Of the sentences the review listed for the record, all nine were taken: the untrue one corrected; the second merge described as the record's own; the closing date in the first paragraph; A1 and M1 stated as the tree stands; this round in the table and under the fourth review; the sampler on a real scan under "Could not verify"; the pin's edges and the page-5-only exception under "Left as it is". The RED message that carried `toEqual`'s wording is quoted without the assertion's verb now, in the record and in the languages plan.
