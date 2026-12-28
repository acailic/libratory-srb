# Review — chapters from the PDF's own outline, the whole branch

Reviewed 2026-12-26, on the working tree of the worktree `libratory-srb-outline`, branch
`feat/pdf-outline-chapters`, base `9712a39`, nothing committed. Package: `.superpowers/sdd/review-whole-branch.diff`
(16 files, +1189/−24 as the reviewer saw it). Spec: `tasks/pdf-outline-chapters.md`. Plan:
`docs/pdf-outline-chapters-plan.md`. Ledger: `.superpowers/sdd/progress.md`.

**What this file is.** The reviewer was a read-only subagent and its report came back as a message; the
handoff did not name a file for it, which is what this project's review-handoff rule asks for. The
message itself is not recoverable, so this is the controller's record of each finding as it was raised,
with the fix and where the fix closed. It is not the reviewer's text. The review that followed this fix
round was saved as it came back: `docs/reviews/2026-12-26-pdf-outline-chapters-review.md`.

Verdict as raised: *Ready to commit: with fixes* — 0 critical, 1 Important, 6 Minor.

## Findings and where each closed

1. **Important — three never-a-chapter names were in the code, in no test and not in the spec.** "Cover",
   "Start Reading" and "Start of content" had joined `NOT_A_CHAPTER` in an earlier fix without a test that
   would fail if they left, and the spec's rule 7 listed neither the names nor "Begin Reading" as anything
   but a note. Closed in `packages/server/src/lib/outline-chapters.test.ts` ("never makes what a book
   prints without a chapter in it a chapter, whatever its name", nine names) and in the spec's rule 7.

2. **Minor — a label folded onto the block where an earlier kept chapter already starts silently dropped
   a chapter.** The lending walked the parent chain and took each un-kept ancestor's block with no look at
   what was already there. Closed twice over, because writing the test showed the loss happened one step
   earlier: rule 5 now lets a shallower entry end an entry only where that entry starts after it (a label
   listed after a chapter and resting on its block left the chapter no words, and the chapter vanished
   before any fold), and the lending stops before a label that rests on the block where the previous
   chapter starts. Test: "does not let a label that fell back onto an earlier chapter's block merge two
   chapters" — red on the previous rules with Chapter 3 lost, red with only the fold guard with Chapter 4
   lost.

3. **Minor — the spec promised a log line for a missing outline; the code logged nothing.** Right on both
   counts and wrong in the spec: a file without bookmarks has nothing to explain. The spec's Behaviour
   now says an unusable outline is logged with its reason and a file with no bookmarks is detected as
   today, silently.

4. **Minor — the outline script had no timeout, and re-detection passes no abort signal.** `makeOutlineReader`
   now spawns with a 60-second timeout and `SIGKILL`; a script that runs past it is reported like any
   other failure (`was killed by SIGKILL`). Test: "kills a script that has not finished in time, and names
   the signal". Re-detection has no abort signal of any kind, which predates this work.

5. **Minor — the "two words" rule counted whitespace words, not the words `titleSimilarity` sees.**
   `titleSimilarity` drops one-letter words, so "Chapter V" read as "Chapter" and matched the heading
   "Chapter IV"; "Part I: Introduction" was three words by whitespace and two by tokens, and a block
   holding "part" alone scored one half against it — the threshold. A title of three words or fewer is now
   found whole, every word including one-letter ones, in a block holding at most twice as many words plus
   three. Tests: "keeps one roman numeral apart from another", "does not take a sentence for a short
   title", "does not take one word of a three-word title for the title", "places a heading split across
   two blocks under a short title".

6. **Minor — test gaps.** Each has a test now: three levels with the middle one pointing at no page ("reads
   a label above a level that points at no page as the label it is"); two kept entries on one block
   ("keeps the chapter, and not the part that rests on its block"); the AI is not asked when the outline
   is used and is asked when it is not (`outline-detection.test.ts`, with `toc-detect.ts` mocked); the
   legacy single-file calls name no file for the bookmarks (one assertion each in `extract.test.ts` and
   `redetect.test.ts`); the row refreshed after a searchable copy is made during the run ("reads the
   bookmarks from the original when the searchable copy was made in this run"). The branch that logged
   "PDF outline gave fewer than two chapters" is gone rather than tested — see below.

7. **Minor — three small things.** The comment on `Placed.body` said "the words of its whole subtree",
   which is not what it measures; `MIN_TIER_WORDS` was exported with no importer; `pdf_outline.py` made a
   page before the first into page 0. All three fixed; the Python guard has its test ("…or lies before
   page 1").

## What the fix round changed beyond the findings

- **A subtree is positional.** `Placed.parent` is gone. `Placed.subtreeEnd` is the index in `placed` of
  the next entry at the same level or shallower, and a bookmark without a page still closes the subtrees
  open at its level. The parent chain made a part above a level that points at no page a two-word chapter.
- **A label that is not a chapter by its name lends nothing**, as the spec already said of dropped leaves.
  Test: "lets what is not a chapter by its name lend no block, even above the chapters".
- **The entries above the tier are judged from the last back**, so a part is judged with everything inside
  it decided.
- **Rule 9 is a contract.** A randomized run (below) found outlines that answered `ok` with a single
  boundary — two kept entries resting on one block — and one that answered `ok` with a boundary that
  started no chapter, which the slicer drops silently. Both would have reached the "fewer than two
  chapters" branch in `marker.ts`, which had been written off as unreachable. The floor of two is now
  counted after the entries sharing a block are one, and a kept entry stays a chapter only while words of
  its own lie between it and the next boundary on another block. `ok` is never answered with fewer than
  two boundaries, so the branch in `marker.ts` is removed rather than left untested. Tests: "keeps no
  chapter that holds no words before the next boundary", "answers unusable, not one chapter, when all it
  can keep rests on one block".

## Verification

- **RED first.** On the previous rules the rules file failed exactly the six tests that pin the rules
  (roman numerals, a sentence for a short title, one word of a three-word title, the label above a
  page-less level, the label on a chapter's block, the label that is not a chapter by its name); with only
  the fold guard removed, the chapter after the label vanished; with only the floor before the dedupe, the
  one-block outline answered `ok`; with only the equal-start skip removed, two tests failed; the
  no-words test failed with "Part One" kept.
- **GREEN.** The six touched test files together: 96 tests, all passed, behind the shared vitest lock.
  `outline-chapters.test.ts` went from 23 to 35 tests, `pdf-outline.test.ts` 14 to 15,
  `outline-detection.test.ts` 4 to 5, `workers/extract.test.ts` 11 to 12.
- **Whole tree**, after this round and before the second review's fixes: `pnpm typecheck` exit 0; `pnpm lint`
  "Found 69 warnings and 0 errors", none naming a changed file; web suite 33 files, 193 tests; server suite
  once behind the shared lock — 151 files passed, 1 skipped, 1362 tests passed, 5 skipped, 0 failed. After
  the second review's fixes the same run gave 1364 passed, the two tests it asked for.
- **Randomized run.** `/tmp/libratory-vers2-tools/fuzz_outline.mts` (outside the repository): random
  block lists and outlines through the rules and the slicer, checking that `ok` comes with strictly rising
  indices, each with its title, each the start of a sliced chapter titled with its bookmark, each with
  words before the next boundary, and at least two chapters. 300,000 rounds: 6 outlines answering `ok`
  with one boundary. 1,000,000: one boundary starting no chapter. 2,000,000 after both fixes: none. The
  search checks the contract and not where a boundary belongs, which is how the second review's finding
  got past it.
- **The three real books**, read-only through the worktree's detection on the fork's Marker output:
  23 / 34 / 21 chapters, as before. Two boundaries moved, both read against the page. *Hamming*'s chapter 6
  starts at the first paragraph of page 49, which is the chapter's opening ("Having examined the history of
  computer applications…"); its heading is missing from Marker's output, and the old rule had matched a
  paragraph on page 50 that mentions artificial intelligence. The seventh talk of *Poor Charlie* starts at
  its heading like the other ten; it alone had started at the editorial introduction above it.

## Consciously not taken

- `LogFn` is declared in four places; three predate this work.
- Re-detection cannot be cancelled; it passes no signal to anything, and the reader's timeout is what
  bounds the script there.
- Each of the eleven talks in *Poor Charlie* opens with an editorial introduction printed above its
  heading; chapters start at headings, so each introduction is spoken at the end of the talk before. No
  rule over Marker's blocks tells an introduction from the previous chapter's last paragraph (17 of the
  book's 21 chapters have text above their heading on their page, and for the nine that are not talks that
  text is the previous chapter's end), and in five of the eleven the introduction begins on the page
  before the bookmark. Recorded in the spec's Open decisions; the starts can be moved in the crafting view.

## Verification gaps

- This fix round was reviewed next; that report is saved as it came back, in
  `docs/reviews/2026-12-26-pdf-outline-chapters-review.md`. It found one more gap in the lending guard (a
  label resting on the heading of a chapter that had been lent its own part), which is fixed, with the
  reviewer's two inputs as tests.
- CI installs pypdf 6.17.0 (`.github/workflows/test.yml`) while `pyproject.toml` pins 6.21.4, which the
  three Python tests ran against. Not this branch's to change.
- The badge for `method: "outline"` in `BookDetail.tsx` has no unit test; the web package has none under
  `src/pages`.
