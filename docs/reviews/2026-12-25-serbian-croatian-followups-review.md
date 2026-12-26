*The reviewing agent had no file-write tool, so the controller saved its report below as it was
received, with the markup it travelled in decoded and nothing else changed. The controller's
dispositions — what closed each finding, and in which commit — follow the report after the rule.*

# Follow-ups to the third review — review (2026-12-25)

Reviewed: the range `fa50491..d45df59` on `feat/serbian-croatian-narrator` — `f95f32c` (the OCR
script sampler), `b72b2fb` (a rewrite lane's language in a synced EPUB, the shared minimal EPUB) and
`d45df59` (the narrator's revision pin) — from the saved diff
`.superpowers/sdd/review-followups-2.diff` (800 lines), and the uncommitted documentation that goes
with it from `.superpowers/sdd/review-followups-2-docs.diff` (294 lines: `AGENTS.md`, `README.md`,
`docs/serbian-croatian-languages-plan.md`, `docs/serbian-croatian-narrator-spec.md`,
`docs/serbian-narrator-plan.md`, `docs/tts-licensing.md`). Each claim was then checked against the
files as they stand in the working tree. The reviewer ran nothing: no test, no typecheck, no lint,
no server, no docker; every verdict below is a reading. Nothing under `vers2/` was opened. Paths are
relative to the repository root, `/Users/aleksandarilic/Documents/github/acailic/libratory-srb`.

## Verdict

**Approved with comments** — 0 Critical, 0 Important, 4 Minor, 6 nits.

The three commits do what they claim. The sampler's counts, tie rule and fallback are as described
and as tested; the lane's tag is resolved from the lane's own text exactly where the book's language
is unset, and nowhere else does the answer change; the pin now refuses an annotated assignment and
does not fire on the narrator. What is left is one log line that can state something false, one
place where the documents promise more than the majority rule delivers, and two sentences in the
documentation that are not true of the code.

## Critical

None.

## Important

None.

## Minor

1. **The tally line gives every outvoted page the first one's script.**
   `packages/server/src/lib/ocr-tesseract.ts:369`
   The line prints every page that lost, then one script for them all — `outvoted[0]?.script`. With
   three candidate pages a winner can hold one and lose two, and the two need not agree. Take
   `reads` = Latin on page 5, Han on page 20, Cyrillic on page 17: Latin and Cyrillic are both
   accepted and split 1–1, the earlier page wins, and the log reads `Latin script on 1 of the 3 pages
   that read — page 20, page 17 read Han — reading it as Serbian, Latin`. Page 17 read Cyrillic.
   Why it matters: this is the one line that explains a two-script decision, and a reader of the
   book's log is told something false about a page. The comment at `:363-364` ("read in both of its
   language's scripts") is narrower than the branch, which runs whenever any page lost — a page in
   a script with no pack included, as `packages/server/src/lib/ocr-tesseract.test.ts:160-165` pins.
   Fix: give each page its own script — `outvoted.map((read) => `page ${read.page} read
   ${read.script}`).join(", ")` — so the line ends `— page 20 read Han, page 17 read Cyrillic —`;
   widen the comment to "in more than one script"; add the three-way case to the `chooseScriptPack`
   block. Defect, in the log only.

2. **An even split is decided for the earlier page, which is the front-matter page.**
   `packages/server/src/lib/ocr-tesseract.ts:280` (`mostReadScript`); the candidate order at `:203`.
   `count > best.count` keeps the first read reached with the top count, and candidates come in the
   order page 5, page 20, the middle. So when the pages that answered split 1–1, page 5's script
   wins — behind the page `scriptSamplePages`' own comment (`:200-201`) calls "front matter printed
   in another script". Two-candidate files always split evenly when their two pages differ:
   `scriptSamplePages(39)` and `(40)` give `[5, 20]`, `(5)` gives `[5, 3]`
   (`packages/server/src/lib/ocr-tesseract.test.ts:46`, `:49`). Three-candidate files split evenly
   whenever one candidate gives OSD nothing, as a blank or illustration page does
   (`packages/server/src/lib/ocr-tesseract.ts:190-192`). In each of these a Cyrillic file with a
   Latin page 5 is still read as Latin — the example M1 was raised for, unchanged. The case "keeps
   the earlier page when the pages that read split evenly" (`…test.ts:104-107`) pins exactly that
   outcome: Latin on 5, Cyrillic on 20, Latin wins.
   Why it matters: three sentences say the abstract changes nothing — `AGENTS.md:388` ("so a Latin
   abstract on page 5 of a Cyrillic book changes nothing"), `docs/serbian-croatian-languages-plan.md:82-83`
   ("a Cyrillic book with a Latin abstract on page 5 reads Cyrillic") and `:114-115`. Each holds
   only where at least two answered pages read the book's script. A wrong pack reads a whole file in
   the wrong alphabet or refuses it. This is one part defect (the documents overclaim) and one part
   preference (which way a tie should go): the code itself does what its comment, its test and the
   plan say.
   Fix, preferred: decide an even split for the script first read on the later page — keep each
   script's first page beside its count and let a tie go to the larger page. Then `…test.ts:104-107`
   becomes "keeps the later page…" (Latin 5, Cyrillic 20 → Cyrillic), with one more case for a
   two-candidate file. If the rule stays, qualify the three sentences ("where the body's script is
   answered by at least two of the pages"), and have the tally line say when a tie decided: `Latin
   script on 1 of the 2 pages that read — page 20 read Cyrillic` leaves the reader to work out that
   no majority spoke.

3. **"Every case in this file" is not true.**
   `packages/server/src/lib/ocr-llm.test.ts:26-28` and `docs/serbian-croatian-languages-plan.md:135-136`.
   The new header says the Serbian cases read "pages the real pdftoppm renders for every case in
   this file", and the plan's N1 bullet says "every case there does". They do not: the
   `normalizePage`, `joinContinuations`, `toMarkerJson`, `fidelity`, `anchorHint` and
   `estimateLlmOcrCostUsd` cases (`ocr-llm.test.ts:98-229`, `:318-322`) and the two free cases at the
   end (`:739-767`) are pure functions and never render a page. Only the cases that call the runner
   do: `makeLlmOcrRunner`'s `run` and `replaceWords` both go through `withPreparedPages`
   (`packages/server/src/lib/ocr-llm.ts:614`, `:886`) to `renderPages` (`:341-350`, `:516`). The
   previous review's premise — "every case in that file already runs pdftoppm" — was wrong the same
   way.
   Why it matters: the comment tells whoever decides what a machine without poppler may run that
   the whole file needs it, and the skip guard at `:29` covers only the two Serbian cases. "Comments
   must match the code" is the rule N1 was raised under. Defect, in a comment and a document.
   Fix: "…pages the real pdftoppm renders for every case here that runs the engine", and in the plan
   "the cases there that run the engine already do, and tesseract is what they add".

4. **The quoted log line names a pack the code never prints.**
   `docs/serbian-croatian-languages-plan.md:120-121`
   The plan quotes `Cyrillic script on 2 of the 3 pages that read — page 5 read Latin — reading it as
   Serbian Cyrillic`. The code prints `own.name` (`packages/server/src/lib/ocr-tesseract.ts:369`),
   which is `packName("srp")` through `scriptsOfLanguage`
   (`packages/server/src/lib/tesseract-languages.ts:75`), and the manifest names that pack `Serbian`;
   the Latin pack is `Serbian, Latin` (`packages/server/src/lib/tessdata-manifest.ts:101-102`). The
   real line ends `reading it as Serbian`, and the suite pins that ending
   (`packages/server/src/lib/ocr-tesseract.test.ts:291`,
   `packages/server/src/lib/ocr-llm.test.ts:734`). The bullet also says the tally is logged "when the
   pages read in both"; it is logged whenever a page lost (Minor 1).
   Why it matters: a reader who greps a book's log for the documented line finds nothing. Defect,
   in a document.
   Fix: `reading it as Serbian`, and "whenever a page read in another script".

## Nits

1. **The comment offers a wording the regex rejects.**
   `packages/server/src/workers/assemble-document.test.ts:133-138`
   The comment gives two forms, macOS "none (stored)" and "Info-ZIP elsewhere 'stored'". The regex
   `compression method:\s+(?:none \()?stored\)` accepts the first and any "… stored)", not a bare
   `stored`. Under the comment's own account of Linux the case would be red on the runner CI uses
   (`.github/workflows/test.yml:20`, with `zip unzip` installed at `:63`) for a reason that has
   nothing to do with the export. Which wording each platform really prints is under "Could not
   verify". Fix: end the pattern at `stored\b`, or drop the claim about the other wording.

2. **A count that reads as six in all.**
   `docs/serbian-croatian-languages-plan.md:122` — "six sampler cases, two of them through
   `sampleBookScript`". The file has eight: six under `describe("samplePageScript")`
   (`packages/server/src/lib/ocr-tesseract.test.ts:73-119`) and two under
   `describe("sampleBookScript")` (`:121-133`). Fix: "six sampler cases and two more through
   `sampleBookScript`".

3. **The pin reads a line-initial comparison as a definition, and cannot see a rebinding by
   import.** `packages/server/src/lib/sr-g2p.test.ts:143`
   `[^=\n]*` stops at the first `=`, so a wrapped `SR_REPO == other` or `SR_REVISION != …` that
   begins a line matches. The narrator has no such line, so nothing fires today (Minor D under
   "Verified by reading"). And `from x import y as SR_REPO` rebinds the name without an assignment;
   the positive half at `:141` does not exclude it either. Preference. If wanted:
   `^\s*SR_(REPO|REVISION)\b(?![^=\n]*[=<>]=)[^=\n]*=` plus a `not.toMatch` for an `as SR_REPO`
   import.

4. **"The text exports read it the same way" holds where the book's language is unset.**
   `packages/server/src/workers/assemble-document.ts:318-321`
   Where it is set to something `languageCode` cannot read, a rewrite lane's synced EPUB still says
   `und` — `readaloudLanguage` falls back to the raw name
   (`packages/server/src/lib/document-html.ts:135-141`) and the builder turns that to `und`
   (`packages/server/src/lib/readaloud-epub.ts:232`) — while the text export infers from the letters
   (`assemble-document.ts:158`). The difference is older than this range, and only a legacy or
   API-written string reaches it: every name in the picker's list is readable
   (`packages/web/src/lib/languages.ts:1-35` against `packages/server/src/lib/language-code.ts:1-9`).
   At `:323`, `exportLanguage` would now give the text path's answer for every lane, since
   `documentLanguage` can no longer be handed `null` there. Fix: soften the clause, or use
   `exportLanguage` and let an unreadable lane be inferred in both exports alike.

5. **"Well-formed EPUB 3" is true of the package, not of the chapter files.**
   `packages/server/test/minimal-epub.ts:70`
   The chapter files are the worker's HTML as it is handed to Vivliostyle — `<!doctype html>` and
   `<html lang="sr">` with no XHTML namespace (`packages/server/src/lib/document-html.ts:53-65`) —
   written into the package as `application/xhtml+xml`. The container, the package document and the
   nav are proper EPUB 3. A reader that parses HTML opens the chapters, which is all the cases need.
   Fix: "well-formed where a worker reads it" in the comment at `:21-27`.

6. **The M3 case cannot tell the lane's text from the original's.**
   `packages/server/src/workers/assemble-document.test.ts:176-188`
   Both carry `SERBIAN_CYRILLIC`, so a lane that inferred from the original's text would pass too;
   today only the lane's own text is on hand there, because `originals` is empty in the lane branch
   (`packages/server/src/workers/assemble-document.ts:218`, `:244-246`, `:259-265`). An English
   original of more than twenty letters reads `en` (`packages/server/src/lib/document-html.ts:168`)
   and would pin it. Preference.

## Verified by reading

**A. The sampler** (`packages/server/src/lib/ocr-tesseract.ts`)

- `mostReadScript` (`:276-283`): strict `>` at `:280` keeps the first read reached with the highest
  count, so a tie goes to the earlier read, and the page answered is the first page of the winning
  script — as its comment says.
- The no-`accept` path is unchanged (`:253-262`, `:266-267`): the first page OSD answers is pushed
  and the loop breaks; `reads[0]` is answered; nothing else is returned.
- With `accept`: `wanted` is the accepted answers, `mostReadScript(wanted)`, and an empty `wanted`
  falls to `reads[0]`, the first script any page read (`:266-267`). With no answer at all the result
  is `script: null, page: null, reads: []` (`ocr-tesseract.test.ts:116-118`).
- `reads` means what the comments say: returned only with `accept` (`:269-271`), holding every page
  that answered, in candidate order; the type comment is at `:220-221`.
- The `osd` directory is removed on every path after its `mkdir`: the `finally` at `:263-265`; each
  page image is removed after detection at `:258`.
- An abort surfaces as `ExtractAbortedError`: `run` rejects with it before spawning and on close
  after an abort (`:42-45`, `:69`); `detectScript` rethrows it when the signal is aborted
  (`:193-196`); neither the loop nor the `finally` swallows it. No case in the range exercises an
  abort inside the sampler.
- `sampleBookScript` (`:288-298`): `accept` is `readsScript(language)` only when
  `languageFollowsScript(language)` (`:296`; `packages/server/src/lib/tesseract-languages.ts:45-53`,
  `:83-85`). So `null` and `bg` are answered by the first page OSD answers, `sr` by every candidate
  — pinned at `ocr-tesseract.test.ts:122-132`.
- Both engines go through it: `chooseLanguage` at `ocr-tesseract.ts:420`, `makeReference` at
  `packages/server/src/lib/ocr-llm.ts:425-427` (a one-pack language skips the sampler). No other
  caller of `samplePageScript` outside its own tests.
- Log strings: the tally `:369`, the single page `:371`, the refusal prefix `:377-379`, "only"
  `:383`, the trial `:394`, "neither" `:400`, the no-language lines `:441-443`, `pagesLabel` `:339`.
  Each is grammatical and true to its branch, with the one exception in Minor 1.
- The trial page (`:386-387`) takes `pagesTried.at(-1)`. By `scriptSamplePages` (`:202-214`) that is
  `ceil(pages/2)` for every size but 9- and 10-page files, where the middle page repeats page 5 and
  the last candidate is the final page. The comment's "in a long book its middle" is accurate.

**B. The lane language** (`packages/server/src/workers/assemble-document.ts`)

- `chapterVariants.text` is `notNull().default("")` (`packages/server/src/schema.ts:252`), so
  `.trim()` at `:245` cannot meet `null`.
- `laneDocuments` (`:244-246`) is every row of the key inside the selection with non-empty text,
  finished audio or not; `candidates` (`:247-258`) is the subset with `audioStatus === "done"`. The
  original lane infers from `originals`, the rows with `status === "done"` (`:260-265`, `:324`),
  which likewise includes rows later skipped at `:283-291`. Both are supersets of what is exported;
  the lane's is the wider, by design.
- No lane with a book language set gets a different tag. `documentLanguage` answers its first
  argument whenever that is truthy (`packages/server/src/lib/document-html.ts:115-117`), and
  `readaloudLanguage` returns `null` only for a rewrite lane with no book language (`:135-141`).
  The one changed case is M3. An empty-string book language now infers where it used to say `en`,
  which is what `documentLanguage`'s own comment calls unset.
- A translation lane still answers from its key (`document-html.ts:128`), in both exports.
- The text EPUB/PDF path (`:158`), the original's synced EPUB (`:324`), the bilingual export with
  pages (`:434`) and `packages/server/src/lib/bilingual-export.ts:96-98` resolve the same way, and
  all three layers take the resolved tag: `packages/server/src/lib/p2af.ts:54` (`options.language`),
  `:145` (`buildVariantP2afLayer`), `:200` (`buildTextP2afLayer`); the builder at
  `packages/server/src/lib/readaloud-epub.ts:232`, its `<dc:language>` at `:198`. The one
  difference is Nit 4.

**C. The tests**

- `assemble-document.test.ts:176-188` goes red without the fix: with no book language the lane
  answered `null`, `languageCode(null)` is `en` (`packages/server/src/lib/language-code.ts:15`), and
  `SERBIAN_CYRILLIC` (`:45`) reads `sr` only through the lane's text.
- The shape case (`:120-151`) pins its title: `listing[0]`, the compression line, two spine entries
  each with an item and its file under `OEBPS/`. Chapters written outside the package leave
  `listing` without `OEBPS/<href>` (`:146`); one item for every chapter fails `:142`.
- `prepare-bilingual.test.ts:176-198` pins the wiring: a `book.language` of `null` handed to the
  build leaves `<dc:language>` empty (`:194` red); a layer built without the tag says `und` (`:195`
  red). The Cyrillic source is one sentence on each side of the pair (`:181` against `:70`), which is
  what the fixture's two vectors need (`:61`); `inferLanguage` reads it `sr` — three shared letters
  and `ћ`, no Bulgarian letter (`packages/server/src/lib/document-html.ts:157-167`). The pairing is
  made after the text is changed (`:182-184`), so `bilingual-export.ts:110`'s text check holds.
- `packages/server/test/minimal-epub.ts`: the mimetype first and stored (`:71`); the container to one
  package document (`:46-49`); one file, one item and one spine entry per document, in order (`:59`,
  `:61`, `:70`); hrefs relative to the package document (`:40`, `:70`); a nav with `epub:type="toc"`
  (`:63-69`); `dcterms:modified` present (`:56`); title and language escaped (`:15-19`, `:43-44`).
  The reservation is Nit 5.
- The cleanups remove what each file writes and nothing else. `assemble-document.test.ts:65-71`
  removes `<DATA_DIR>/output/<bookId>` and `<DATA_DIR>/tmp/<bookId>` for the UUIDs it created
  (`:73-78`) and the case's own temp directory; `prepare-bilingual.test.ts:72-77` does the same for
  its per-case UUID (`:67`). `packages/server/src/lib/paths.ts:44-50` names only those two
  directories per book.
- Why they are needed is as `assemble-document.test.ts:54-56` says: `paths.ts:6` captures
  `env.DATA_DIR` at load; `schema.ts:5` imports `paths.ts`; `packages/server/test/setup.ts:4`
  imports the schema, and `packages/server/vitest.config.ts:7` runs that file before each test file.
  The default is `./data` (`packages/server/src/env.ts:18`), ignored by git (`.gitignore:12`).
- Hoisting: the factories at `assemble-document.test.ts:33-39` and `prepare-bilingual.test.ts:26-29`
  use a dynamic `import` inside `vi.mock`, the form the `db.ts` mock beside each already uses; the
  path resolves from the test file (`packages/server/src/workers/` to `packages/server/test/`).
  `minimal-epub.ts` imports Node built-ins only, so nothing it loads is mocked.

**D. The regex** (`packages/server/src/lib/sr-g2p.test.ts:143`)

- Annotated, chained and `SR_REPO, SR_REVISION = …` all match: nothing but a line break or `=` may
  stand between the name and the `=`. `\b` keeps `SR_REPOSITORY` out.
- No false positive against the narrator: its three occurrences are
  `scripts/synthesize_sr_tts.py:36` (the import the positive half at `:141` asks for), `:67` and
  `:69`, and none begins a line.
- The earlier pattern let `SR_REPO: str = …` through, as
  `docs/serbian-narrator-plan.md:2883-2886` says.

**E. Conventions**

- No `!` added: `outvoted[0]?.script` sits behind a length check (`ocr-tesseract.ts:367-369`). No
  `any`. The unions at `assemble-document.ts:78` and `:217`. The `never` default at
  `ocr-tesseract.ts:402` is untouched. Every table lookup in `tesseract-languages.ts` is an own-key
  one.
- No "we" in any added line of the six documents. The word survives in the repository's docs only at
  `README.md:182`, outside the diff, and inside a quotation at
  `docs/serbian-croatian-languages-plan.md:107`.

**F. The documents**

- `AGENTS.md:388`, from "Serbian is the exception": a pack per script
  (`tesseract-languages.ts:45-47`); every candidate asked, the most-read script winning, the tally
  logged (`ocr-tesseract.ts:253-267`, `:369`); one pack standing in by name; both tried on the last
  page with the larger share of confident words winning and both shares logged; neither failing
  naming both (`:380-402`, `tesseract-languages.ts:96-116`). All true, with the one overclaim in
  Minor 2. The rest of the sentence group — page 5, page 20 and the middle; the first page OSD
  answering with no language; the first installed pack; failing by name — matches `:202-214`,
  `:266-267` and `:435-444`.
- `AGENTS.md:619-623`: `exportLanguage` and `documentLanguage` are in `document-html.ts`
  (`:115-131`); `language-code.ts` answers `en` for nothing set and `und` for what it cannot read
  (`:14-20`).
- `docs/serbian-croatian-languages-plan.md:109-148`: `samplePageScript`'s `accept`
  (`ocr-tesseract.ts:245`), `mostReadScript` (`:276`), `sampleBookScript` (`:288`), both engines
  through it (`:420`, `ocr-llm.ts:427`); `buildP2afLayer`'s `options.language` (`p2af.ts:47`, `:54`)
  and its unit case (`packages/server/src/lib/p2af.test.ts:68`); the worker case's title
  (`prepare-bilingual.test.ts:176`); `assembleReadaloud` (`assemble-document.ts:207`). The old
  stand-in did list one item and write the chapters at the workspace root (lines 397-424 of the code
  diff). The "Found while closing N4" paragraph is true by the chain under C. Not true: Minor 3 and
  Minor 4. Ambiguous: Nit 2.
- `docs/serbian-narrator-plan.md:2883-2886`: true, with "any assignment" read as "any assignment
  that begins a line with the name" (Nit 3).
- `docs/serbian-croatian-narrator-spec.md:11-16`: the LLM-OCR path does sample the script
  (`ocr-llm.ts:425-427`) against the spec's "left as it is" (`:192`), and the no-language fallback
  answers `mk` (`document-html.ts:166`) where the spec's paragraph says only Serbian (`:187-188`).
  Six disagreements are listed.
- `README.md:232` and `docs/tts-licensing.md`: nothing false introduced; the licensing file no
  longer contains "we".

## Could not verify

- Every command: `pnpm lint`, `pnpm typecheck`, the three touched test files and the whole suite.
  Whether all of it is green, whether `tsc` accepts the narrowing at `ocr-tesseract.ts:296`, and
  whether vitest prints the two RED messages the plan quotes
  (`docs/serbian-croatian-languages-plan.md:121-122`, `:134`) — they read as plausible, no more.
- OSD on real Serbian scans: how often a candidate page answers nothing, what a three-way split
  looks like in practice, and whether `confidence >= 1` (`ocr-tesseract.ts:192`) keeps a misread
  script out.
- The wording of `unzip -Zv` on macOS and on CI's ubuntu runner — the two forms Nit 1 turns on.
- linkedom's serialization of the items `attachReaderLayer` appends;
  `assemble-document.test.ts:150` asserts double quotes.
- That `Lana` is a Croatian voice `say -v '?'` lists (`README.md:232`).
- What `DATA_DIR` is set to in the owner's `.env`, which decides the directory the two test files
  clean under.
- Vitest's hoisting of the two `vi.mock` factories, taken from its documented behaviour and the
  neighbouring `db.ts` mocks rather than observed.

## Notes

Outside the diff, and not counted:

- `README.md:182` still says "the few we recommend come first".
- `docs/serbian-narrator-plan.md:4820` still carries the brief's one-sentence form ("through the
  same OSD sample"). The languages plan's A1 bullet supersedes it; the narrator plan does not say so
  there.
- `AGENTS.md:388` says OSD is "trusted only above confidence 1"; the code trusts exactly 1 too
  (`ocr-tesseract.ts:192`). Older than this range.
- The text EPUB and PDF of a lane whose tag cannot be read infer from the letters, so any
  Latin-script text reads `en` (`document-html.ts:168`), where the synced EPUB of the same lane
  says `und` (Nit 4).
- The two test files can leave `<DATA_DIR>/output/` and `<DATA_DIR>/tmp/` behind as empty parents
  when they did not exist (`assemble-document.ts:308-309`); git ignores them.

---

## Addendum — the controller's dispositions (2026-12-26)

Every finding was closed; none was dismissed. The controller's record of the whole feature, with
these closures in their place, is `docs/review-2026-12-25-serbian-croatian.md`.

| Finding | Closed by |
| --- | --- |
| Minor 1 — the tally gave every lost page the first one's script | `4c3be3b`: each lost page is named with its own script, and the comment is as wide as the branch |
| Minor 2 — an even split was decided for the front-matter page | `4c3be3b`, by the preferred fix: a tie goes to the script first read on the later page (`mostReadScript`), and the tally says when a tie decided. RED: `expected { script: 'Latin', page: 5 … } to match object { script: 'Cyrillic', page: 20 … }` |
| Minor 3 — "every case in this file" | `4c3be3b` (the header), and the languages plan's own record of the third review |
| Minor 4 — the quoted log line | the languages plan: `reading it as Serbian`, and "whenever a page read in another script" |
| Nit 1 — the pattern rejected a bare "stored" | `d1ffe5b`: the pattern ends at `stored\b` and asks for the word only |
| Nit 2 — the count | the languages plan: "six sampler cases and two more through `sampleBookScript`" |
| Nit 3 — the pin | `44eefcb`: a comparison that starts a line is no definition; an import under either name, on any line but a comment, goes red |
| Nit 4 — the worker's comment | `d1ffe5b`: softened; the difference is recorded under "Left as it is, with the reason" in the whole-feature record |
| Nit 5 — the stand-in's comment | `d1ffe5b`: well-formed where a worker reads it |
| Nit 6 — the lane case | `d1ffe5b`: the original is English; with the worker made to read the original's text the case fails, `expected 'en' to be 'sr'` |

Of the notes outside the diff: `AGENTS.md`'s "trusted only above confidence 1" became "from
confidence 1 up", since the code trusts exactly 1; the narrator plan's copy of the brief's sentence
now says that it is superseded; the two test files' empty parent directories are gitignored and
were left; `README.md`'s "we recommend" is upstream's sentence, left and recorded.

`44eefcb` alone in an export (2026-12-26): `pnpm lint` 69 warnings, 0 errors; `pnpm typecheck`
exit 0; desktop 50 passed; web 198 passed; server 149 files passed + 1 skipped, 1346 passed + 5
skipped.
