*The reviewing agent had no file-write tool, so the controller saved its report below as it was
received, with the markup it travelled in decoded and nothing else changed. The controller's
dispositions follow the report after the rule.*

# Review, round 2 — chapters from the PDF's own outline

Reviewed 2026-12-26, read-only, on the working tree of `/Users/aleksandarilic/Documents/github/acailic/libratory-srb-outline` (branch `feat/pdf-outline-chapters`, base `9712a39`, nothing committed). Package read: `.superpowers/sdd/review-whole-branch.diff` (16 files); it agrees with the files on disk wherever both were read. Nothing was run.

## 1. Verdict

**Ready with fixes** — 0 critical / 0 important / 3 minor.

The fix round's rules hold up. `closeTo` and the `open` stack are correct on every shape asked about, the contract "`ok` means at least two boundaries, each in front of words of its own" is guaranteed by the structure of the rules and not only by the search, and the timeout and abort paths compose correctly. One gap is left in the lending guard (the chapter before was itself folded), one sentence of the spec does not describe the code, and the plan's amendment paragraph is behind.

## 2. Findings

### Critical

No critical findings.

### Important

No important findings.

### Minor

**1. The lending guard compares against the previous chapter's *folded* start, so a label resting on a chapter that was itself folded is still lent.**
`packages/server/src/lib/outline-chapters.ts:197-212` — the guard is line 207 (`if (above.start <= previousStart) break;`), and `previousStart` is assigned from `p.start` *after* that chapter's own labels were lent (line 211).

Starts are non-decreasing before the fold, so for a label `L` after the previous kept chapter `X`, `L.start >= X's own start >= previousStart`. The guard fires only when all three are equal, i.e. when `X` was not folded. When `X` *was* folded, a label that came to rest on `X`'s own heading block has `L.start > previousStart` and is lent to the chapter after.

Input A (wrong split; by hand against the code):

- Blocks: `0 "PART I" h p1`, `1 text p1 100w`, `2 "Chapter 1" h p2`, `3 text p2 500w`, `4 "Chapter 2" h p2`, `5 text p2 2000w`, `6 "Chapter 3" h p20`, `7 text p20 2000w`
- Outline: `PART I (1, p1)`, `Chapter 1 (2, p2)`, `Part II (1, p2)`, `Chapter 2 (2, p2)`, `Chapter 3 (2, p20)`

Trace: tier 2 (bodies 502 / 2002 / 2002, covered 4004 of 4508). Chapter 1, 2, 3 kept; PART I a label, Part II a label (its lead is 502, Chapter 1's words). Chapter 1 is lent PART I's block, so `previousStart = 0`. Part II finds no heading on pages 2–3 and falls back to the page's first block, 2 — Chapter 1's own heading. Chapter 2's walk: `2 > 0`, no break, `Chapter 2.start = 2`. `keptInOrder` keeps both (`words(0,2) = 102`).

Result: `ok`, indices `[0, 2, 6]`, titles Chapter 1 / Chapter 2 / Chapter 3. The chapter titled "Chapter 1" holds "PART I" and 100 words; "Chapter 2" opens on the heading "Chapter 1" and holds its 500 words.

Input B (a chapter lost; same outline):

- Blocks: `0 PageHeader "PART ONE" p1` (not included), `1 "Chapter 1" h p1`, `2 text 500w`, `3 "Chapter 2" h p1`, `4 text 2000w`, `5 "Chapter 3" h p20`, `6 text 2000w`

PART ONE falls back to block 0 and is lent to Chapter 1 (`previousStart = 0`); Part II rests on block 1 and is lent to Chapter 2, whose start becomes 1. `keptInOrder`: Chapter 1's next is Chapter 2 at 1, `words(0, 1) = 0` — Chapter 1 is un-kept.

Result: `ok`, indices `[1, 5]`, titles "Chapter 2" / "Chapter 3". Chapter 1 is gone; the floor and the fuzz cannot see it, because two boundaries with words remain.

Why it matters: rule 7 of the spec says such a label "lends nothing: … the chapter would vanish into the one before". That sentence is not true of the code when the chapter before is folded, which is every first chapter of a part. It needs three things to coincide (a heading that is not found, a bookmark page where the previous chapter opens, a chapter short enough that the label's lead stays under 1,500), which is why this is Minor and not Important — but detection is automatic and nothing checks it afterwards.

Fix — compare against the previous chapter's own start, taken before anything is lent:

```ts
let previousOwnStart = -1;
for (const [k, p] of placed.entries()) {
  if (!p.kept) continue;
  const own = p.start; // where its own heading is, before anything is lent
  …
      if (above.start <= previousOwnStart) break;
  …
  previousOwnStart = own;
}
```

With that, input A gives `[0, 4, 6]` and input B gives `[0, 3, 5]`, both titled Chapter 1 / 2 / 3. The existing test at `outline-chapters.test.ts:499-516` is unchanged by it (Chapter 3 there is not folded, so its own start and folded start are both 5).

**2. Rule 2 of the spec states the cap as "twice as many words, plus three"; the code uses a fixed nine.**
`tasks/pdf-outline-chapters.md:42-43` against `packages/server/src/lib/outline-chapters.ts:84` (`held.size <= SHORT_TITLE_WORDS * 2 + 3`, with `SHORT_TITLE_WORDS = 3` at line 15).

Read as written — twice *the title's* words — "Chapter 2" allows a block of 7 distinct words and "Index" one of 5; the code allows 9 for every short title. No test tells the two apart (the sentence in `outline-chapters.test.ts:333-342` has 15 distinct words).

Fix: one of the two. The three books were validated with nine, so the cheaper fix is the spec sentence — "in a block holding at most nine distinct words". If the per-title cap was the intent, change the code to `words.length * 2 + 3` and run the three books again.

**3. The plan's amendment paragraph is behind the code.** (Documentation; outside the 16-file diff.)
`docs/pdf-outline-chapters-plan.md:879` says `outline-chapters.test.ts` 23 → 32; the file has 35 tests and the review record says 35. The same paragraph (lines 870–879) does not mention rule 9's contract at all — the `keptInOrder` pass, the floor counted after the equal-start skip, and the `chapters.length >= 2` branch removed from `marker.ts` — all of which the spec describes.

Fix: update the paragraph.

## 3. Answers to checks A–J

**A. `closeTo` and the `open` stack.** Correct on all five shapes, traced against lines 108–136. The stack is strictly increasing in level (each push first pops everything at or deeper than its own level), so popping from the top while `top.level >= level` closes exactly the entries the incoming bookmark ends.

- Levels skipping, A(1) B(3) C(1): at C, `closeTo(1, 2)` sets B.subtreeEnd = 2, then A.subtreeEnd = 2; the final call sets C = 3. A's subtree is {A, B}, B's is {B}.
- Going back down, A(1) B(3) C(2) D(1): C's `closeTo(2, 2)` closes B (= 2) and stops at A; D's `closeTo(1, 3)` closes C (= 3) and A (= 3); D = 4. A's subtree is {A, B, C}, B's {B}, C's {C}.
- A page-less entry at the start, P2(null,1) C1(2) C2(2): nothing open to close; C1 = 1, C2 = 2.
- Two page-less in a row at different levels, P1(1) X(null,3) Y(null,1) C1(2): X closes nothing (the top is 1 < 3); Y closes P1 with end 1; C1 is pushed onto an empty stack, so it belongs to no part.
- A page-less entry at the very end, P1(1) C1(2) C2(2) P2(null,1): P2 closes C2 (= 3) and P1 (= 3); the final `closeTo(-Infinity, 3)` finds nothing left.

**B. The lending walk.** The step-over / break rule is right. Between an open ancestor at level L and the chapter, every placed entry is at a level deeper than L (anything at L or shallower would have closed it), so a closed entry shallower than the shallowest ancestor found so far can only lie *before* that ancestor — outside its subtree — and breaking is correct. A closed entry at or deeper than it is a previous sibling inside the subtree, and stepping over it is what reaches the part.

Under a kept-by-lead part, traced: `PART ONE (lead 1700, kept) → Section A (label) → Chapter 1`, with and without a closed leaf `Section Z` before Section A. Chapter 1's walk lends Section A's block and stops at PART ONE, because it is kept; with Section Z present it is stepped over (closed, level 2 ≥ 2) before PART ONE ends the walk. The part keeps its own block in both. The walk never stops too early.

It can lend too much, in one case — finding 1. The guard's reference point is the previous chapter's folded start rather than its own heading block.

**C. The contract.** It is guaranteed by the rules, not only by the search; I could not construct a counter-example, and the three specific questions each resolve structurally.

- *Can the last kept entry's slice be empty?* No. Every kept entry was kept on `body >= 120` or `lead >= 1500`, both counted from its own start to a point no further than the end of the blocks; the fold only moves a start earlier. The last kept entry's slice runs to the end, so it holds at least 120 words.
- *Can the fold empty the previous chapter's slice?* No. `keptInOrder` runs after the fold and compares each entry with the next kept entry's *folded* start; an entry with no included words before it is un-kept. When an entry it compared against is un-kept later, the true next boundary is at or beyond it and `wordsBetween` is additive over the ranges, so the words already counted are still inside the slice.
- *Can two kept entries share a start after the pass?* Only by resting on one block to begin with, and then both have the same `next` and the same word count, so both survive or neither does; the equal-start skip (line 231) keeps the first with its title. The pass cannot un-keep the first of such a pair and keep the second.

The last piece is that "one included word" and "the slicer keeps the chapter" are the same condition: `joinTextBlocks` (`lib/extracted-text.ts:17-30`) skips exactly `included === false` and empty text, and `sliceChaptersAtIndices` drops a chapter only when its joined text is blank (`marker.ts:293`).

What the search's shape could miss: levels deeper than 3, outlines longer than 7, text blocks that happen to hold a title's words, and heading blocks whose text matches no bookmark. All of these affect *placement*, which the argument above does not depend on. The search also cannot see finding 1, because it checks the contract and not where a boundary belongs.

**D. The leading number.** No legitimate heading is broken. "1984" keeps its one word (`words.length > 1` guards a title that is only a number); "2001 A Space Odyssey" drops "2001" on both sides — the bookmark and the heading "2001 A Space Odyssey" both reduce to `a space odyssey` — and match; "1. Harvard School" is two words against a heading that drops its "1." the same way. The drop is applied to the block as well as the title (`wordsOf(text)` at line 83), so the two stay consistent. A bookmark whose number is spelled differently in print ("Part II" against "PART TWO") is not matched either way; that is what the fallback at line 96 is for.

**E. The cap of nine.** Two corrections to the premise first: "Chapter 1 A Very Long Title Indeed" is seven distinct words (chapter, 1, a, very, long, title, indeed) and is accepted; the cap refuses from ten. And `titleSimilarity`'s penalty is not a cap: a block holding the whole title scores 1, penalised to 0.6, still at or above 0.5 — the penalty only removes partial matches. So the long path never refuses a full containment, while the short path refuses one past nine words. The two paths are inconsistent in that one respect.

Is the fallback right? As built, the failure is mild: `place` returns the page's first block, which *is* the refused heading whenever the heading opens its page — the usual case. It is wrong only when text sits above the heading, and then by that page's worth of paragraphs. The cap is doing a job that is not about length — telling a heading from a sentence that happens to hold "chapter" and a number — and length is a proxy for it. Marker already says which is which: a `SectionHeader` block holding every word is the heading however long, and only a `Text` block needs the cap (`FlatBlock.type`; `pickNumberedChapterIndices` at `marker.ts:219` already relies on it). That would be the better tool. I am not raising it as a finding: no real book in the set hits it, and the outcome when hit is a slightly early start.

**F. The log line.** Accurate. `used` is `indices.length`, which is exactly the number of sliced chapters that carry a bookmark title — labels folded into a chapter and the implicit Preface are rightly not counted, and `depth` is the tier. One imprecision, not worth a change on its own: `total` counts only bookmarks that point at a page, so for the outline of `outline-chapters.test.ts:270-297` the line reads "4 of 5" although the PDF has six bookmarks. "…of 5 bookmarks that point at a page" would be exact.

**G. The `vi.mock`.** It does not leak: vitest scopes `vi.mock` to the test file's module registry, and only `marker.ts` and this file import `./toc-detect.ts` here. It hides nothing that the file asserts on — `marker.ts` imports only `detectChaptersWithLlm` from that module, so the one-export factory is complete, and the mock's `undefined` return after `mockReset()` exercises the "no usable chapters" fall-through, which is a real return path. The "asked exactly once" assertion is robust: `detectChaptersInBlocks` awaits the call once per invocation and only in the LLM branch (`marker.ts:571`), the mock is reset in `beforeEach`, and the first call's `not.toHaveBeenCalled()` is the stronger half. A second call inside the branch, or a call when the outline was used, would fail it.

**H. TypeScript and lint conventions.** Compliant. `"outline"` is added to both literal unions (`marker.ts:66`, `schema.ts:186`) and nothing is widened to `string`; `OutlineDetection` is discriminated on `ok` and both sides are handled. No `!` was added — every index access is guarded (`placed[top.at]`, `blocks[i]`, `numbered[0]?.i ?? 0`, `bodies[...] ?? 0`, `placed[j]?.start ?? blocks.length`); the one `!` in the touched region (`s.title!`, `marker.ts:574`) is the pre-existing line, moved. `JSON.parse` is typed `unknown` and narrowed by the `isOutlineEntry` guard, and both catches narrow with `instanceof Error`. No switch was added, so the `never` pattern does not arise. `lib: ES2022` rules out `findLast`, and the `reduce` at line 176 respects that.

`keptInOrder.slice(k + 1).find(...)` is fine and lint is right to pass it. I would write `keptInOrder.find((q, j) => j > k && q.start > p.start)` — one pass, no copy per entry, and the index guard states what the slice implies. It is a preference, not a defect: `n` is a chapter count.

**I.** See section 4.

**J. The rest of the package.** Nothing further found.

*Timeout with abort* (`pdf-outline.ts:27-75`). The two compose correctly in both orders. Abort first: `handleAbort` kills the child, `close` sees `signal.aborted` and answers `ExtractAbortedError`. Timeout first: the child is killed with SIGKILL, and an abort that lands before `close` is still reported as the abort, because `close` checks `signal.aborted` before the exit code and `readPdfOutline` re-checks it (line 90) — the right precedence for a cancelled extraction, at the cost of one log line. Neither: `code` is null, `killedBy` is "SIGKILL", and the message is "was killed by SIGKILL: …", as the test at `pdf-outline.test.ts:99-104` pins. `finish` is settled once and removes the abort listener on every path, including `error`, so no listener is left behind across many files.

*The workers' plumbing.* Correct in both. `extract.ts:248` passes `source.pdfPath`, which is the original whether `source` is the row as loaded or the row refreshed after the copy was made in this run (`:227-231`); `readablePdfPath(source)` is what Marker reads. The legacy call (`:46`) names no file and `detectChaptersInBlocks` falls back to `pdfPath`, which is the original there. `redetect.ts:80` passes `file.pdfPath` beside `readablePdfPath(file)`, and the legacy call (`:65-68`) names none. These four are the only callers of the two functions. The `llm` OCR path reaches the same branch with `prebuiltLayout`, and its layout is paged like the original.

*Also checked, no issue:* the runtime import graph has no cycle (`pdf-outline.ts` takes `LogFn` and `FlatBlock` as types only); `place` answering `blocks.length` for a bookmark past the last page cannot become an index, because such an entry has no body and is never kept; an empty title yields one empty "word" that no block holds, so it falls back rather than matching anything; a malformed or encrypted outline costs one log line, and a looping one costs at most the 60 seconds.

## 4. Spec compliance

Every test the Testing list promises exists; I counted the `outline-chapters.ts` file at 35. The one wording slip in the list is that the "`marker.ts`:" tests live in `outline-detection.test.ts`, as the plan intended. "Each way a level fails to be a tier" is covered across two tests (too few entries and a low median in "says why an outline cannot be used", coverage under half in "does not let a deeper level that lives under one chapter win").

Sentences the code does not support:

- **Rule 2** (`tasks/pdf-outline-chapters.md:42-43`), "at most twice as many words, plus three" — the code's cap is a fixed nine. Finding 2.
- **Rule 7** (`:101-103`), "A label that came to rest on the block where the chapter before already starts lends nothing" — untrue when the chapter before was itself folded. Finding 1. The rest of rule 7, including the "stepped over" and "a kept entry ends the walk" sentences, matches.

Everything else in rules 1–9, Behaviour, Pieces and Failure handling is true of the code as read. The plan is behind in one paragraph (finding 3).

One observation for the user, not a finding: the rules are written only in `tasks/pdf-outline-chapters.md`, and AGENTS.md's Task Tracking says to delete a task file once the feature is implemented. If it is deleted, rules 1–9 survive only as code comments and the plan's summary.

## 5. Verified locations

All under `/Users/aleksandarilic/Documents/acailic/libratory-srb-outline/`:

- `packages/server/src/lib/outline-chapters.ts` — `:15` `SHORT_TITLE_WORDS`; `:42-47` `wordsOf`; `:68-97` `place` (cap at `:84`, fallback at `:96`); `:99-102` rule 1; `:108-136` placement, `open`, `closeTo` (`:111-119`); `:138-150` rule 4; `:152-164` rule 5; `:167-179` tier; `:181-190` rule 7; `:197-212` lending (guard `:207`, `previousStart` `:211`); `:218-223` `keptInOrder`; `:227-238` rules 8–9 (floor `:237`, equal-start skip `:231`)
- `packages/server/src/lib/marker.ts` — `:66` method union; `:276-308` `sliceChaptersAtIndices` (`:293` the empty-slice drop); `:469-480` `ExtractOptions`; `:557-585` `detectChaptersInBlocks` (`:558` the read, `:562-565` the `ok` branch, `:566` the reason, `:571` the model call); `:587-599`
- `packages/server/src/lib/pdf-outline.ts` — `:23`, `:27-75` `makeOutlineReader` (`:29`, `:34`, `:36-37`, `:50-56`, `:57-72`); `:81-98` `readPdfOutline` (`:90`)
- `scripts/pdf_outline.py:17-34` (`walk`; the page guard at `:34`)
- `packages/server/src/lib/errors.ts:10-18`; `packages/server/src/lib/chapter-rules.ts:1-6`; `packages/server/src/lib/toc-anchor.ts:49-64` (`titleSimilarity`); `packages/server/src/lib/pdf-raw-text.ts:48-54`; `packages/server/src/lib/extracted-text.ts:17-30`
- `packages/server/src/workers/extract.ts:46`, `:109-128` (`:119-120`, `:127`), `:207-249` (`:227-231`, `:248`); `packages/server/src/workers/redetect.ts:65-68`, `:77-81`
- `packages/server/src/schema.ts:186`; `packages/web/src/pages/BookDetail.tsx:1234-1259` (`:1240`, `:1251`)
- Tests: `packages/server/src/lib/outline-chapters.test.ts` (35 `it`s; `:270-297`, `:499-516`, `:528-542`, `:544-556`, `:558-568`, `:570-579`, `:589-599`, `:601-630`); `outline-detection.test.ts:8`, `:31-34`, `:69-75`; `pdf-outline.test.ts:88-104`, `:112-149`; `workers/extract.test.ts:108-145`, `:177-180`; `workers/redetect.test.ts:82-85`, `:115-138`
- `tasks/pdf-outline-chapters.md:32-142`, `:170-195`; `docs/pdf-outline-chapters-plan.md:862-879`; `docs/review-2026-12-26-pdf-outline-chapters.md`; `.superpowers/sdd/review-whole-branch.diff` (the AGENTS.md, marker.ts, worker, schema, web and Python hunks); `/tmp/libratory-vers2-tools/fuzz_outline.mts:26-72`

## 6. Verification gaps

- Nothing was executed: no test, `tsc`, lint or the fuzz script. The counts and results quoted are the controller's; the two traces in finding 1 and the traces in A and B are by hand against the code as read, and would need a test to confirm.
- The three real books' 23 / 34 / 21 and the two moved boundaries were not reproduced.
- The claim that Node clears `spawn`'s `timeout` timer when the child exits is from memory of its internals and was not checked; the observable behaviour (a `close` with signal `SIGKILL`) is what the test pins, and a surviving timer would affect only a test process's exit, not the server.
- pypdf's behaviour for a PDF without an `/Outlines` key (an empty list, not `None`) rests on the passing test "answers an empty list for a PDF without bookmarks" and on reading, not on the installed source. CI's pypdf 6.17.0 against the pinned 6.21.4 is still the gap the previous review recorded.
- Assumed: Marker's block pages are non-decreasing (true of its page-by-page JSON), and `bookFiles.pdfPath` is the original for every row (it is what `extract.ts` types it as).

---

## Addendum — the controller's dispositions (2026-12-26)

All three findings were fixed by the controller, and the reviewer was asked by message to confirm the first by reading the code; its confirmation is saved after this section.

- **Finding 1 (Minor) — fixed as proposed.** In `packages/server/src/lib/outline-chapters.ts` the lending loop's reference is `previousOwnStart`, taken from `p.start` before the entry's own walk, where it was `previousStart`, assigned after it. The two inputs are tests in `outline-chapters.test.ts` — "does not lend a label that rests on the heading of a chapter lent its own part" and "does not let a label on a lent chapter's heading take the chapter away" — and both were red on the previous code exactly as the report traces: `[0, 2, 6]`, and Chapter 1 gone. One correction to input B as the report writes it: with "Part II" on page 2 it is placed on block 5, the first block on page 2 or later, and the trace does not apply; the test puts "Part II" on page 1, which is the shape the trace describes. The reviewer agreed with the correction.
- **Finding 2 (Minor) — the spec was corrected, not the code.** `tasks/pdf-outline-chapters.md`, rule 2, now reads "at most nine distinct words, for any short title"; the three books were validated with nine.
- **Finding 3 (Minor) — already done when the report arrived.** The plan's amendment paragraph had been rewritten while the review ran; it now also describes rule 9's contract and this round.

Taken from the answers, though they were not findings:

- **Check H:** `keptInOrder.find((q, j) => j > k && q.start > p.start)` replaces the slice per entry.
- **Check F:** the log line reads "…of N bookmarks with a page are chapters (depth D)", since `total` counts only those.

Not taken:

- **Check E's suggestion** — a `SectionHeader` holding every word of a short title to count as the heading however long, with the cap kept for `Text` blocks. No book of the three reaches the cap, the outcome when one does is a start one block early, and it would put a second axis under placement that nothing here can validate. The reviewer raised it as an observation.
- **The observation on the task file** was answered rather than dismissed: the plan now ends with "The rules as built", copied from the spec, so the rules stay when `tasks/pdf-outline-chapters.md` is deleted.

The controller's runs after the fixes: the six touched test files together, 98 tests passed behind the shared lock (`outline-chapters.test.ts` 37); `pnpm typecheck` exit 0; `pnpm lint` "Found 69 warnings and 0 errors", none naming a changed file; web suite 33 files, 193 tests; server suite once behind the lock — 151 files passed, 1 skipped, 1364 tests passed, 5 skipped, 0 failed. The three real books: 23 / 34 / 21, every chapter as in the run before. The randomized search after the fix, 2,000,000 rounds: 9,987 usable outlines, no problem — it checks the contract and not where a boundary belongs, which is why this finding was the reviewer's and not its.

### The reviewer's confirmation, by message

Finding 1 is closed, by reading `packages/server/src/lib/outline-chapters.ts:192-216` and the two tests.

**(a) Closed, and the reference is the right one.** The new guard refuses exactly what the old one refused, plus the finding-1 shape. Starts are non-decreasing before the fold, so a label after the previous kept chapter `X` has `L.start >= X`'s own start; the new guard fires only at equality.

- **Refused but should be lent:** I could not construct one. Equality means the label rests on `X`'s own placement block, whether `X`'s heading was found there or `X` fell back onto it. Lending would always open the next chapter on `X`'s heading.
- **Lent but should be refused:** none in the guard's terms. `L.start > X`'s own start means `X` keeps its own start block, so its slice still holds words. The only loose case is the generic fallback imprecision (a label's page whose first block is `X`'s last paragraph), which is a start one paragraph early and was never what the guard was for.
- **Earlier kept chapters:** they cannot collide, because their own starts are at most `X`'s.

**(b) Yes, in every case.** `start` is written in only two places in the file: line 126 at construction, and line 212 inside the walk. Line 212 writes `p`, the entry currently being walked; `above` is only read. `placed` holds distinct objects and each kept entry is visited once, so `ownStart` at line 203 is the construction value. That is also the value `lead` and `body` were counted from, so the guard refers to the block that made the entry a chapter.

**(c) Yes, each fails on its own** if the reference is assigned from `p.start` after the walk. I re-traced both under the old assignment.

- Test A (`outline-chapters.test.ts:544-557`) gives `[0, 2, 6]`, not `[0, 4, 6]`.
- Test B (`:559-571`) gives `[1, 5]` with titles Chapter 2 / Chapter 3, not `[0, 3, 5]`.

Both also fail if the guard became `<`, if `ownStart` were captured after the walk, or if the reference were never updated. The existing test at `:499-516` is unchanged by the new reference, since Chapter 3 there is not folded.

**Your correction to input B is right.** My report said "same outline" but the trace assumed Chapter 1, Part II and Chapter 2 on page 1. With those three on page 2, as the report's outline read, Part II lands on block 5 and the trace does not apply. The test encodes the traced shape.

Findings 2 and 3 also check out: spec rule 2 now reads "at most nine distinct words, for any short title" and rule 7 says "has its own heading" (`tasks/pdf-outline-chapters.md:43`, `:101`); the plan says 23 → 35 and describes the new reference (`docs/pdf-outline-chapters-plan.md:880`, `:884`).

Nothing was run; the two old-reference traces and the re-trace of test B under the new code are by hand.
