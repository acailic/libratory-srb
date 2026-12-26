# Serbian and Croatian as languages of the app

**Goal:** A book can be Serbian or Croatian everywhere the app already knows a language — the
book's language dropdown, OCR, numbered-chapter detection, document exports and voice previews.
The narrators themselves are a separate plan (`docs/serbian-narrator-plan.md`).

**Architecture:** Five small, independent changes, each in the module that already owns the
concern. No new module, no schema change, no migration.

| # | Change | Files |
| --- | --- | --- |
| 1 | The web voice table names `sr` and `hr`, which is what puts Serbian back in the book-language dropdown | `packages/web/src/lib/voices.ts` |
| 2 | A preview sentence in Serbian and in Croatian, so Lana previews in Croatian | `packages/server/src/lib/tts.ts` |
| 3 | Serbian and Croatian words for "chapter" and "part" in numbered-chapter detection | `packages/server/src/lib/marker.ts` |
| 4 | A document export says the language it is written in: a translation's own, a rewrite's the book's, else read off the text — and Cyrillic is no longer always Bulgarian | `document-html.ts`, `workers/assemble-document.ts` |
| 5 | OCR reads Serbian in the script on the page: `srp` for Cyrillic, `srp_latn` for Latin | `tesseract-languages.ts`, `ocr-tesseract.ts`, `ocr-llm.ts` |

**Tech stack:** TypeScript in a pnpm monorepo (`packages/server`: Fastify + tRPC; `packages/web`:
React 19 + Vite). Vitest in both packages. The web package imports server `lib/` files directly.

**Spec:** `docs/serbian-croatian-narrator-spec.md` (the task file, archived when the feature
landed), Part 2 (Croatian with Lana) and Part 3 (languages of
the app).

## As executed and reviewed (2026-12-24 to 2026-12-26)

This document is the brief as it was approved. The code in it is the brief's: where it and the tree
disagree, the tree is right, and this section says what moved. Every finding of every review is
closed in the code and named here with where. The whole-feature review and the fix wave that
answered it are recorded in `docs/review-2026-12-25-serbian-croatian.md`.

**The first review — 2026-12-24, after two fix passes (Needs fixes: one Important, six Minor).**

- **The original's synced EPUB claimed English** for a book whose language `languageCode` reads as
  `und`. The export's language is resolved once in the worker now — from the book's language and,
  where that is unset or unreadable, from the chapters' text, the reading the text exports make —
  and the one tag goes to the EPUB and to its reading layer (`workers/assemble-document.ts`,
  `lib/p2af.ts`; the final review's A6 finished it, below).
- The Extract modal's pack rows are direct children of the block that spaces them; no wrapper.
- `start_download`, asked for by ISO code, downloads only the packs still missing and answers the
  one shape every other call answers (`lib/mcp-server.ts`).
- `packages/server/src/scripts/capture-ocr-fixture.ts` says what `--script` does and refuses any
  value but `Cyrillic` and `Latin`.
- `languageCode` and every table lookup in `tesseract-languages.ts` are own-key lookups
  (`Object.hasOwn`).
- The Bulgarian arm of the letters guess is pinned: a Macedonian passage quoting a Bulgarian word
  stays `mk` (`document-html.test.ts`).
- A double blank line left in `readaloud-epub.ts`.

**The final review of the whole feature — 2026-12-25 (app half: Needs fixes — one Important, ten
Minor, five nits).**

- **Task 2 — A5.** `previewLanguageFor` accepts the keys of both sentence tables, so an ElevenLabs
  voice previews in Serbian and Croatian — and in Polish, Dutch, Swedish and Danish, which the same
  line had excluded. The brief's case "keeps the sentences added later out of the cache key" rested
  on a false premise: the preview file's name already carries the language (`previewFileBase`). It
  is now "previews an ElevenLabs voice in the languages whose sentences were added later, and no
  other engine there", and the lookup is an own-key one.
- **Task 4 — A6.** A book with no language set exported its text as what the letters guess said and
  its synced EPUB as `en`; the with-pages bilingual export passed the raw `books.language` where its
  sibling inferred. The worker resolves the tag once for every export — the original lane from the
  chapters' text, a variant lane from its key — and hands the same tag to the builder and the
  layer; `buildP2afLayer` and `buildVariantP2afLayer` take it, and `laneKindOf` is gone (the
  candidates query selects `kind`). The finding's other premise did not reproduce: `p2af.ts` already
  fed a rewrite the book's language, not the preset id — the case stays as a pin. The review of
  these fixes found two export paths still carrying two answers: a text EPUB and a bilingual EPUB
  without pages said what the letters guessed in the package and `und` in the reader layer beside
  it, and a reader importing the file gave the book that. `buildTextP2afLayer` takes the resolved
  tag now, and `buildBilingualExportLayer` resolves it once for the package and the layer; the
  text EPUB is pinned through the worker, the page layer's tag at the unit.
- **Task 4 — A10.** No server test turned the names "Serbian" and "Croatian" into codes;
  `document-html.test.ts` does now, with a `custom-<slug>` case that can tell the book's language
  from the lane's key, and `language-code.test.ts` is four cases that each pin something the others
  do not.
- **Task 5 — A1 (Important).** A Serbian file whose script OSD could not read fell to the
  language's first pack — Cyrillic for a Latin file — or was refused the Latin pack that was
  installed; the paid path sampled one of the model's compact JPEGs. Both engines sample the same
  way now (`samplePageScript` in `ocr-tesseract.ts`: page 5, page 20 and the middle page, rendered
  at 300 dpi), and `sampleBookScript` in the same file decides how a language is asked. A language
  read with one pack, and no language at all, is answered by the first page OSD answers. A language
  written in two scripts is asked of every candidate and goes by the script most pages read in;
  where the pages that read split evenly, the script on the later page wins, since page 5 is the
  front-matter candidate — so a Cyrillic book with a Latin abstract on page 5 reads Cyrillic, in a
  file with two candidates as in one with three, as long as one other sampled page reads Cyrillic.
  A page printed in a script the language has no pack for counts for nothing, and wherever a page
  read in another script the tally is logged, each page that lost with its own script and a tie said
  as one. When no page reads in one of the
  language's scripts the decision is `packsForUnknownScript` in `tesseract-languages.ts`: exactly
  one pack installed stands in by name and the log says so; both installed are tried against the
  last page sampled (in a long book its middle), the larger share of confident words wins and both
  shares are logged; neither fails naming both. The Tesseract engine stops the run there and the
  paid path logs and goes on without positions, as each did before. `tesseractLanguageForScript` is unchanged and its cases below still hold; only
  the fixture capture calls it with a script given explicitly. **The engine code in this task below
  is the brief's and is superseded by this.**
- **Task 5 — A2, A3, A4.** The OCR try page preselects the pack of the page's own script for a
  language written in two scripts (`preselectOcrPack` in `OcrTryPage.tsx`); `srp_latn` sits in the
  Latin list of `PACKS_BY_SCRIPT`, so a Latin page with no language set can suggest it; the Extract
  modal's note is decided by whether the language follows the script, not by how many packs have
  loaded, and says the script is read "from a few of its pages" (`languageOcrNote`).
- **Outside a task — A9.** `lib/normalizer.ts` rejoins a hyphenated line break in every script:
  `\w` is ASCII-only, so neither a Cyrillic letter nor `č ć š ž đ` matched, and pipeline step 2's
  promise in `AGENTS.md` did not hold for them. The rule takes Unicode letters and digits on both
  sides now, the hyphen attached to the letter before it and spaces or tabs allowed after it
  around one line end — a dash that ended a line stays, and a paragraph break keeps its paragraphs.
- **Outside a task — A7.** `AGENTS.md`'s paragraph 0d described an Apple-Vision reader on the paid
  OCR path; at the fork's base the code already ran Tesseract alone, and Vision runs in the fixture
  capture only. The paragraph says what the code does.
- **Outside a task — A8, A11.** The archived spec's preface counts the disagreements with the code
  and names this plan for Part 3; `language-code.ts` is in `AGENTS.md`'s listing of `lib/`; the
  README's Croatian row says "1, macOS only"; `docs/tts-licensing.md` no longer says "we".

**The review of those fixes — 2026-12-25 (Approved with comments: three Minor, five nits).**

- **M1 — the sampler's example was the wrong page, and the common case was undecided.** English is
  printed in Latin, a script Serbian reads, so "an abstract in English" was no example of a page
  that should not end the search; and because the sampler stopped at the first page reading in one
  of the language's scripts, a Cyrillic book with a Latin abstract on page 5 was read as Latin —
  whichever script came first won. For a language whose pack follows the page's script every
  candidate is asked now and the script most pages read in decides (`samplePageScript` with its
  `accept`, `mostReadScript`, and `sampleBookScript` handing it the language, in
  `ocr-tesseract.ts`; both engines go through `sampleBookScript`). A page in a script the language
  has no pack for counts for nothing, and `chooseScriptPack` logs the tally whenever a page read in
  another script (`Cyrillic script on 2 of the 3 pages that read — page 5 read Latin — reading it as
  Serbian`). RED: `{ script: 'Latin', page: 5 … }` where `{ script: 'Cyrillic', page: 20 … }` was
  expected; six sampler cases at that commit and two more through `sampleBookScript`. An even split
  first went to the earlier page; the fourth review, below, moved it to the later one.
- **M2 — three wirings had no test.** That `sampleBookScript` asks a two-script language for its
  own scripts is its own case now; that the no-pages bilingual export renders its package from the
  builder's one tag and attaches the builder's layer is pinned through the worker
  (`prepare-bilingual.test.ts`, "gives a bilingual EPUB without pages one tag", the Vivliostyle
  build replaced by `test/minimal-epub.ts`). The with-pages wiring is left unpinned with reason: it
  needs pages, a prepared pairing and timed recordings together, and its mechanism —
  `buildP2afLayer`'s `options.language` — is pinned at the unit.
- **M3 — a rewrite lane of a book with no language claimed English.** The lane answered from the
  book's language alone, and with none set the builder said `en` over Serbian. Where the book says
  nothing the lane's own text answers now, as the original's does (`assembleReadaloud`). RED through
  the worker: `expected 'en' to be 'sr'`.
- **N1** — `ocr-llm.test.ts`'s header called the Serbian cases the first in the file to run the real
  pdftoppm; the cases there that run the engine already do, and tesseract is what they add. **N2** —
  the trial page's comment
  called it the book's middle; it is the last page asked, which is a long book's middle. **N3** — the
  narrator's revision pin (`docs/serbian-narrator-plan.md`, Task 6). **N4** — the Vivliostyle
  stand-in in `assemble-document.test.ts` listed one manifest item for every chapter and kept the
  chapters outside the package directory, where no reader looks; `test/minimal-epub.ts` builds one
  file, one item and one spine entry per chapter under `OEBPS/`, and a case pins that shape through
  a real export (with the chapters moved out of the package it goes red). **N5** — this section said
  the first page OSD answers for Serbian; the A1 bullet above says what does.
- **Found while closing N4, not by the review.** `assemble-document.test.ts` stubbed `env.DATA_DIR`
  and expected its exports under the case's directory; `lib/paths.ts` reads `DATA_DIR` once when it
  loads — before a test file's stub exists, since the schema loads it — so every run left its
  exports under the checkout's `packages/server/data/output/`. Both worker test files remove what
  they write there now.

**The fourth review — 2026-12-25, of the third's closure (Approved with comments: four Minor, six
nits; its report is `docs/reviews/2026-12-25-serbian-croatian-followups-review.md`).**

- **An even split was decided for page 5**, the front-matter candidate: Latin on page 5 against
  Cyrillic on page 20 read Latin — the very case M1 was raised for — in every file with two
  candidates and in every three-candidate file where one page gave OSD nothing. The script first
  read on the later page wins a tie now (`mostReadScript`), so such a file reads its body. RED:
  `expected { script: 'Latin', page: 5 … } to match object { script: 'Cyrillic', page: 20 … }`.
- **The tally gave every lost page the first one's script.** Each is named with its own now — `page
  5 read Latin, page 20 read Han` — and where the language's own scripts tied the line says so:
  `— the later page deciding —`. The comment calling it a book that "reads in both" was narrower
  than the branch, which runs whenever a page lost.
- **"Every case in this file" was not true** of `ocr-llm.test.ts`: only the cases that run the
  engine render a page. The header and this section's N1 say so.
- **The log line quoted above named a pack the code never prints** ("Serbian Cyrillic"); it prints
  the manifest's name, `Serbian`. Corrected, and "when the pages read in both" became "whenever a
  page read in another script".
- **Nits.** The shape case's pattern asked for a closing bracket macOS's `unzip` prints and another
  build may not; it asks for the word now. "Six sampler cases, two of them through" read as six in
  all; there were eight, and the three tie cases of `4c3be3b` make eleven. The narrator's revision
  pin took a line-initial comparison for a definition
  and could not see an import under the name (`docs/serbian-narrator-plan.md`, Task 6). The
  worker's comment said the text exports read an unset language the same way; that holds where the
  book's language is unset, and a language set to a name no tag can read is the one difference —
  recorded, not changed. The stand-in's chapters are the HTML the worker hands Vivliostyle, so its
  comment claims a well-formed package, not well-formed chapters. The rewrite-lane case gives the
  original an English text, so its answer of `sr` can have come from the lane's text alone (with the
  worker made to read the original's text it fails: `expected 'en' to be 'sr'`).

**The fifth review — 2026-12-26, of the fourth's closure (Approved with comments: two Minor, six
nits; its report is `docs/reviews/2026-12-26-serbian-croatian-closure-review.md`).**

- **Two statements the closure itself had made stale.** A test comment said every file of 39 pages
  or more gives two candidates; from 41 the middle page is a candidate again, so only 39 and 40
  do. The counts of sampler cases in the third and fourth blocks above were those of their own
  commits, and said so too briefly.
- **Nits, all closed but the one marked recorded.** One case of `ocr-llm.test.ts` calls the engine
  and is refused before any page is rendered, so the header says "gets as far as a page". The tie
  between the two later pages is asked on a 50-page file now, where the later page is also the one
  asked last — the earlier rule answered that the other way. Two test titles were wider than their
  cases. The stand-in's two callers still called it well-formed; they say "a small EPUB". A Latin
  page 5 changes nothing as long as one other sampled page reads Cyrillic — where the other two
  give OSD nothing it is the only page that read and decides, which the A1 bullet and `AGENTS.md`
  say. **Recorded, not closed:** the narrator's revision pin leaves three edges — a parenthesised
  tuple assignment, a plain re-import of the name without `as`, and a continuation line that begins
  with the name and carries a keyword argument, which would read as a definition; none is in the
  narrator, and the pin is a guard against the likely restatement, not a parser.

## Global Constraints (bind every task)

- Branch `feat/serbian-croatian-narrator`. **Do not commit, stash, reset, checkout, rebase or
  clean** — the work stays in the working tree; the controller records snapshots between tasks.
- Server tests need the fork's own database. Always:
  `DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm --filter @libratory/server test`
  For a focused run, from `packages/server`:
  `DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run <test files>`
  Without the variable the global setup falls back to port 5433, which is another checkout's
  database.
- Web tests: `pnpm --filter @libratory/web test` (or `pnpm --filter @libratory/web exec vitest run <files>`).
- Never run `docker compose` anywhere in this checkout. Never start anything on ports 3033, 3034 or
  5433 — another checkout's app is running there.
- Before reporting: `pnpm lint`, `pnpm typecheck` and the task's test files are green, and the
  report carries their real output.
- Type rules from `AGENTS.md`: a union stays a union; no `!` on an indexed access (guard or
  default instead); `unknown` over `any`.
- Touch only the files a task names. If a change seems to need another, stop and report it.
- Run tests from the repository root unless a task says otherwise.

---

### Task 1: The web voice table names Serbian and Croatian

`BOOK_LANGUAGE_OPTIONS` (`packages/web/src/lib/languages.ts`) is built from
`TRANSLATION_LANGUAGES` by `languageCodeFromName`, and drops every name that returns `null`.
"Serbian" is in the translation list and has no code, so it is silently dropped from the
book-language dropdown — while the text detector (`lib/detect-language.ts`) already writes `sr`
onto a Serbian book. "Croatian" resolves through the `Intl.DisplayNames` fallback list; giving
both a label makes them first-class.

**Files:** `packages/web/src/lib/voices.ts` (test: `packages/web/src/lib/voices.test.ts`)

1. Add the test. In `packages/web/src/lib/voices.test.ts`, change the import line and add a
   `describe` at the end of the file:

   ```ts
   import { BOOK_LANGUAGE_OPTIONS } from "./languages.ts";
   import {
     getVoiceLabel,
     languageCodeFromName,
     languageLabel,
     staticVoices,
     voiceMissingEngine,
     type Voice,
   } from "./voices.ts";
   ```

   ```ts
   describe("language codes", () => {
     it("names Serbian and Croatian, so a book can be set to either", () => {
       expect(languageCodeFromName("Serbian")).toBe("sr");
       expect(languageCodeFromName("Croatian")).toBe("hr");
       expect(languageLabel("sr")).toBe("Serbian");
       expect(languageLabel("hr")).toBe("Croatian");
     });

     it("offers both in the book-language dropdown", () => {
       expect(BOOK_LANGUAGE_OPTIONS).toEqual(
         expect.arrayContaining([
           { code: "sr", label: "Serbian" },
           { code: "hr", label: "Croatian" },
         ]),
       );
     });
   });
   ```

2. Run it and watch it fail:

   ```bash
   pnpm --filter @libratory/web exec vitest run src/lib/voices.test.ts
   ```

   Expected: 1 failure — `expected null to be "sr"` (and the dropdown case for `sr`).

3. In `packages/web/src/lib/voices.ts`, add two entries at the end of `LANGUAGE_LABELS`. The last
   lines of that table become:

   ```ts
     ru: "Russian",
     sr: "Serbian",
     hr: "Croatian",
   };
   ```

   `languageCodeFromName` finds a name through this table first, so no change to its code list is
   needed.

4. Run the test again:

   ```bash
   pnpm --filter @libratory/web exec vitest run src/lib/voices.test.ts
   ```

   Expected: all passing, including the two new cases.

5. Run the web package's tests, then lint and typecheck from the root:

   ```bash
   pnpm --filter @libratory/web test
   pnpm lint
   pnpm typecheck
   ```

   Expected: web test files all passing; `lint` ends `Found 69 warnings and 0 errors` (the count
   may differ by a few — it must say `0 errors`); `typecheck` exits 0.

---

### Task 2: A preview sentence in Serbian and in Croatian

`getPreviewTextForVoice` (`packages/server/src/lib/tts.ts`) picks a `say:` voice's sentence from the
voice's locale. Lana's is `hr_HR`, and `previewTextFor("hr")` finds nothing, so she is previewed in
English. The sentences go into `ADDED_PREVIEW_TEXT_BY_LANGUAGE`, which is outside the preview cache
key on purpose (see the comment above it): adding a language must not throw away every cached
preview, a cloud voice's included.

**Files:** `packages/server/src/lib/tts.ts` (tests: `tts.test.ts`, `tts-say-dispatch.test.ts`, same
directory)

1. Add the tests first.

   In `packages/server/src/lib/tts.test.ts`, inside `describe("getPreviewTextForVoice")`, after the
   Pocket TTS case:

   ```ts
     it("gives Serbian and Croatian their own sentence when one is asked for", async () => {
       expect(await getPreviewTextForVoice("kokoro:af_heart", "sr")).toMatch(/тихом пролећном јутру/);
       expect(await getPreviewTextForVoice("kokoro:af_heart", "hr")).toMatch(/tihom proljetnom jutru/i);
     });
   ```

   In the same file, inside `describe("previewLanguageFor")`, add:

   ```ts
     it("keeps the sentences added later out of the cache key, so no cached preview is thrown away", () => {
       expect(previewLanguageFor("elevenlabs:JBFqnCBsd6RMkjVDRZzb", "sr")).toBeNull();
       expect(previewLanguageFor("elevenlabs:JBFqnCBsd6RMkjVDRZzb", "hr")).toBeNull();
     });
   ```

   In `packages/server/src/lib/tts-say-dispatch.test.ts`, the mocked `say -v '?'` output is what
   `resolveSayVoice` reads. Give it a second voice, on the line macOS really prints for Lana —
   the `cb(null, …)` line becomes:

   ```ts
       cb(null, "Daria (Enhanced)    bg_BG    # Hello! My name is Daria.\nLana (Croatian (Croatia))    hr_HR    # Bok, zovem se Lana.\n");
   ```

   extend the import of `./tts.ts` to `{ getPreviewTextForVoice, synthesize }`, and add a test to
   `describe("tts macOS say dispatcher")`:

   ```ts
     it("previews a system voice in its own language", async () => {
       expect(await getPreviewTextForVoice("say:lana-croatian-croatia")).toMatch(/tihom proljetnom jutru/i);
       expect(await getPreviewTextForVoice("say:daria-enhanced")).toMatch(/пролетна|утрин/i);
     });
   ```

   (`sayVoiceSlug` turns "Lana (Croatian (Croatia))" into `lana-croatian-croatia`; that is her real
   voice id on macOS.)

   Before relying on it, read `resolveSayVoice` and `matchSayVoice` in
   `packages/server/src/lib/say-voices.ts` (lines 27–50) and confirm that `say:lana-croatian-croatia`
   resolves through the mocked `execFile` exactly as `say:daria-enhanced` does in the file's first
   test. If resolution needs something the mock does not provide, report it instead of changing the
   test's meaning.

2. Run both files and watch the new cases fail:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tts.test.ts src/lib/tts-say-dispatch.test.ts
   ```

   Expected: two failures — the `sr`/`hr` case and the Lana case, each because the text returned is
   the English sentence.

3. In `packages/server/src/lib/tts.ts`, add two entries at the end of
   `ADDED_PREVIEW_TEXT_BY_LANGUAGE` (the table whose comment begins "Languages added after the cache
   key existed"):

   ```ts
     sr: "У тихом пролећном јутру свет је изгледао мек и јасан, а глас приповедача је требало да носи мир, ритам и поуздање кроз сваку страницу.",
     hr: "U tihom proljetnom jutru svijet je izgledao mek i jasan, a glas pripovjedača trebalo je nositi mir, ritam i pouzdanje kroz svaku stranicu.",
   ```

   Do not touch `PREVIEW_TEXT_BY_LANGUAGE`.

4. Run again:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tts.test.ts src/lib/tts-say-dispatch.test.ts
   ```

   Expected: all passing in both files.

5. From the root:

   ```bash
   DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm --filter @libratory/server test
   pnpm lint
   pnpm typecheck
   ```

   Expected: server test files all passing except the one file that skips without its private
   fixture (`ocr-llm-bg-scan.test.ts`); lint `0 errors`; typecheck exit 0.

---

### Task 3: Serbian and Croatian words in numbered-chapter detection

`pickNumberedChapterIndices` (`packages/server/src/lib/marker.ts`) recognises a numbered chapter by
`CHAPTER_NUMBER_PATTERN`, which knows English, Bulgarian and Russian words. A Serbian book says
`Поглавље 3` or `Poglavlje 3`, a Croatian one `Glava 3`; their parts are `део`/`Deo`/`Dio`.

**Files:** `packages/server/src/lib/marker.ts` (test: `marker.test.ts`, same directory)

1. Add the test. In `packages/server/src/lib/marker.test.ts`, inside
   `describe("pickNumberedChapterIndices")`, after the "supports roman numerals and Bulgarian глава
   headings" case:

   ```ts
     it("recognises Serbian and Croatian numbered headings", () => {
       const serbian = [
         heading("Поглавље 1 Почетак", 5),
         heading("Поглавље 2 Средина", 15),
         heading("Поглавље 3 Крај", 25),
       ];
       expect(pickNumberedChapterIndices(serbian)).toEqual([0, 1, 2]);

       const croatian = [
         heading("Glava I Početak", 5),
         heading("Glava II Sredina", 15),
         heading("Glava III Kraj", 25),
       ];
       expect(pickNumberedChapterIndices(croatian)).toEqual([0, 1, 2]);
     });

     it("keeps the chapter run when Croatian parts interleave, in either script's word", () => {
       const blocks = [
         heading("Dio 1 Temelji", 5),
         heading("Poglavlje 1 Jedan", 6),
         heading("Poglavlje 2 Dva", 16),
         heading("Део 2 Даље", 26),
         heading("Poglavlje 3 Tri", 27),
         heading("Poglavlje 4 Četiri", 37),
       ];

       expect(pickNumberedChapterIndices(blocks)).toEqual([1, 2, 4, 5]);
     });
   ```

   The second case mixes a Latin and a Cyrillic part word on purpose. `poglavlje` is the dominant
   tier either way (four against one and one), so the expected indices do not depend on the two part
   spellings being counted as one kind.

2. Run it and watch it fail:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/marker.test.ts
   ```

   Expected: two failures, each `expected [] to equal […]` — fewer than three recognised headings.

3. In `packages/server/src/lib/marker.ts`, replace `CHAPTER_NUMBER_PATTERN`:

   ```ts
   const CHAPTER_NUMBER_PATTERN = /^(chapter|part|глава|раздел|част|поглавље|glava|poglavlje|део|deo|dio)\s+(\d{1,3}|[IVXLCDM]{1,7})\b/i;
   ```

   `\b` after the number is an ASCII boundary and needs no `u` flag; the Cyrillic words sit before
   the `\s+`.

4. Run again:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/marker.test.ts
   ```

   Expected: all passing.

5. From the root: `pnpm lint` and `pnpm typecheck`, both clean.

---

### Task 4: A document export says which language it is written in

`inferDocumentLanguage` (`packages/server/src/lib/document-html.ts`) guesses from script alone:
Cyrillic means `bg`, Latin means `en`. A Serbian book therefore exports as `lang="bg"`, and the
language set on the book is never consulted — in either renderer. Latin-script Serbian and
Croatian both export as `en`.

Four changes:

- `inferLanguage` tells Serbian from Bulgarian by the letters each keeps to itself (`ј љ њ ђ ћ џ`
  against `ъ щ ю я`).
- A new `documentLanguage(set, chapters)` — the set language when there is one, otherwise the
  guess — and both renderers take it as a second argument.
- A new `exportLanguage(exported, bookLanguage)` says which language an export is written in. A
  translation's key is its language's *name* ("German"); a rewrite's key is a preset id ("eli5")
  and is not a language at all — a rewrite is written in the book's language, as the original is.
  A stored book language is a code now and was a name in older rows. `languageCode`
  (`lib/readaloud-epub.ts`) already turns a name or a code into a tag, and answers `"und"` for
  anything it does not know; this composes it. A lane's key is never written into `lang` as it
  stands.
- The `assembleDocument` worker resolves that once per export and hands the tag to both renderers.

**Files:** `packages/server/src/lib/document-html.ts`,
`packages/server/src/workers/assemble-document.ts` (test: `document-html.test.ts`, same `lib`
directory)

1. Add the tests. In `packages/server/src/lib/document-html.test.ts`, the import is

   ```ts
   import { documentLanguage, exportLanguage, inferLanguage, renderChapterDocuments, renderDocumentHtml, titleRepeatsAsFirstLine } from "./document-html.ts";
   ```

   Inside `describe("renderDocumentHtml")`, after "sets the document language from the rendered
   text":

   ```ts
     it("takes the language the book is set to over what the text looks like", () => {
       const latinSerbian = renderDocumentHtml({
         bookTitle: "Knjiga",
         chapters: [chapter({ text: "Ovo je dovoljno dugačak srpski odlomak napisan latinicom, sa još nekoliko reči." })],
         language: "sr",
       });
       expect(latinSerbian).toMatch(/<html lang="sr">/);

       const croatian = renderChapterDocuments(
         [chapter({ text: "Ovo je dovoljno dugačak hrvatski odlomak napisan latinicom, sa još nekoliko riječi." })],
         "hr",
       );
       expect(croatian.language).toBe("hr");

       const [first] = croatian.documents;
       expect(first?.html).toMatch(/<html lang="hr">/);
     });

     it("tells Serbian from Bulgarian by the letters only one of them uses", () => {
       const serbian = renderDocumentHtml({
         bookTitle: "Книга",
         chapters: [chapter({
           text: "Ово је довољно дугачак српски одломак написан ћирилицом, са још неколико речи да препознавање има довољно текста.",
         })],
       });
       expect(serbian).toMatch(/<html lang="sr">/);

       // A Bulgarian page may quote a Serbian name; one letter must not tip it
       const bulgarian = renderDocumentHtml({
         bookTitle: "Книга",
         chapters: [chapter({
           text: "Това е достатъчно дълъг български абзац за разпознаване на езика, в който се споменава сръбският писател Иво Андрић.",
         })],
       });
       expect(bulgarian).toMatch(/<html lang="bg">/);
     });

     it("labels an export with the language it is written in, never with the lane's key", () => {
       // Latin text in both cases, so the guess from the script would be wrong ("en")
       const rewritten = renderDocumentHtml({
         bookTitle: "Knjiga",
         chapters: [chapter({ text: "Ovo je prepričano latinicom, sa još nekoliko reči da prepoznavanje ima dovoljno teksta." })],
         language: exportLanguage({ kind: "transform", key: "eli5" }, "sr"),
       });
       expect(rewritten).toMatch(/<html lang="sr">/);
       expect(rewritten).not.toMatch(/eli5/);

       const translated = renderChapterDocuments(
         [chapter({ text: "Ovo je dovoljno dugačak odlomak napisan latinicom, sa još nekoliko riječi da prepoznavanje ima dovoljno teksta." })],
         exportLanguage({ kind: "translation", key: "German" }, "sr"),
       );
       expect(translated.language).toBe("de");
     });
   ```

   At the end of the file:

   ```ts
   describe("documentLanguage", () => {
     const serbian = [{
       index: 0,
       title: "Поглавље",
       text: "Ово је довољно дугачак српски одломак написан ћирилицом, са још неколико речи да препознавање има довољно текста.",
       originalTitle: "Поглавље",
       originalText: "",
     }];

     it("takes the language the book is set to over what the text looks like", () => {
       expect(documentLanguage("de", serbian)).toBe("de");
     });

     it("reads it off the text when nothing, or an empty string, is set", () => {
       expect(documentLanguage(null, serbian)).toBe("sr");
       expect(documentLanguage(undefined, serbian)).toBe("sr");
       expect(documentLanguage("", serbian)).toBe("sr");
     });
   });

   describe("exportLanguage", () => {
     it("names a translation's language from a key that is the language's name, or already a code", () => {
       expect(exportLanguage({ kind: "translation", key: "German" }, "bg")).toBe("de");
       expect(exportLanguage({ kind: "translation", key: "Chinese (Simplified)" }, "bg")).toBe("zh-Hans");
       expect(exportLanguage({ kind: "translation", key: "hr" }, "sr")).toBe("hr");
     });

     it("takes the book's language for a rewrite, whose key is a preset and not a language", () => {
       expect(exportLanguage({ kind: "transform", key: "eli5" }, "sr")).toBe("sr");
       expect(exportLanguage({ kind: "transform", key: "custom-za-decu" }, null)).toBeNull();
     });

     it("takes the book's language for the original, as a code or as a name", () => {
       expect(exportLanguage(null, "hr")).toBe("hr");
       expect(exportLanguage(null, "Bulgarian")).toBe("bg");
       expect(exportLanguage(null, null)).toBeNull();
       expect(exportLanguage(null, "")).toBeNull();
     });

     it("says nothing rather than guess when the set language is not one it knows", () => {
       expect(exportLanguage({ kind: "translation", key: "no such language" }, "sr")).toBeNull();
       expect(exportLanguage(null, "no such language")).toBeNull();
     });
   });

   describe("inferLanguage", () => {
     it("counts the letters each of Serbian and Bulgarian keeps to itself", () => {
       const serbian = "Ово је довољно дугачак српски одломак написан ћирилицом, са још неколико речи да препознавање има довољно текста.";
       const bulgarian = "Това е достатъчно дълъг български абзац за разпознаване на езика, в който се споменава сръбският писател Иво Андрић.";
       expect(inferLanguage(serbian)).toBe("sr");
       expect(inferLanguage(bulgarian)).toBe("bg");
       expect(inferLanguage("This is a long enough English paragraph for detection to work.")).toBe("en");
       expect(inferLanguage("12345")).toBe("und");
     });
   });
   ```

2. Run it and watch it fail:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/document-html.test.ts
   ```

   Expected on the untouched code: `documentLanguage` and `exportLanguage` are not functions (their
   cases fail), `lang="sr"` is not rendered for the Serbian cases, and the "labels an export" case
   fails. TypeScript errors in the test file do not stop vitest from running it.

3. In `packages/server/src/lib/document-html.ts`:

   Import the name-to-tag converter at the top of the file, with the other imports (there are none
   today; this is the first):

   ```ts
   import { languageCode } from "./readaloud-epub.ts";
   ```

   Give the options type a language and hand it to the renderer:

   ```ts
   type RenderDocumentHtmlOptions = {
     bookTitle: string;
     chapters: DocumentChapter[];
     language?: string | null;
   };
   ```

   ```ts
   export function renderDocumentHtml({ bookTitle, chapters, language = null }: RenderDocumentHtmlOptions): string {
     const tocEntries = chapters.map((ch) => `<li><a href="#ch-${ch.index}">${escapeHtml(chapterTitle(ch))}</a></li>`);
     const sections = chapters.map((ch) => chapterSection(ch, `ch-${ch.index}`));

     return page({
       language: documentLanguage(language, chapters),
       title: bookTitle,
   ```

   (only the `language:` argument of the `page` call changes there; the rest of the function stays
   as it is.)

   Replace `renderChapterDocuments`:

   ```ts
   // Vivliostyle turns one entry into one spine item, so an EPUB arrives as one file per chapter.
   export function renderChapterDocuments(chapters: DocumentChapter[], language: string | null = null): { language: string; documents: ChapterDocument[] } {
     const writtenIn = documentLanguage(language, chapters);
     return {
       language: writtenIn,
       documents: chapters.map((ch, position) => ({
         filename: `chapter-${String(position + 1).padStart(4, "0")}.html`,
         title: chapterTitle(ch),
         html: page({ language: writtenIn, title: chapterTitle(ch), css: REFLOW_CSS, body: chapterSection(ch) }),
       })),
     };
   }
   ```

   Add two functions above `inferDocumentLanguage`:

   ```ts
   // The language set on the export wins; an empty one counts as unset. Without one it is read off
   // the text.
   export function documentLanguage(set: string | null | undefined, chapters: DocumentChapter[]): string {
     return set ? set : inferDocumentLanguage(chapters);
   }

   // What an export is written in, as a language tag — or null when that is unknown, which leaves
   // it to the text. A translation's key is its language's name; a rewrite's key is a preset id and
   // the rewrite is written in the book's language, as the original is. The book's language is a
   // code now and was a name in older rows: languageCode reads both, and "und" is its word for
   // unknown.
   export function exportLanguage(
     exported: { kind: string | undefined; key: string } | null | undefined,
     bookLanguage: string | null,
   ): string | null {
     const writtenIn = exported?.kind === "translation" ? exported.key : bookLanguage;
     const code = writtenIn ? languageCode(writtenIn) : null;
     return code && code !== "und" ? code : null;
   }
   ```

   And replace `inferLanguage`:

   ```ts
   // Script counting tells the writing systems apart. Serbian and Bulgarian share one, so the
   // letters each keeps to itself tell them apart; Macedonian shares most of its letters with
   // Serbian and is not told from it. "und" rather than a guess for anything else.
   const SERBIAN_ONLY_LETTERS = /[јљњђћџЈЉЊЂЋЏ]/g;
   const BULGARIAN_ONLY_LETTERS = /[ъщюяЪЩЮЯ]/g;

   export function inferLanguage(sample: string): string {
     const cyrillic = sample.match(/[Ѐ-ӿ]/g)?.length ?? 0;
     const latin = sample.match(/[A-Za-z]/g)?.length ?? 0;
     if (cyrillic > latin * 2 && cyrillic > 20) {
       const serbian = sample.match(SERBIAN_ONLY_LETTERS)?.length ?? 0;
       const bulgarian = sample.match(BULGARIAN_ONLY_LETTERS)?.length ?? 0;
       return serbian > bulgarian ? "sr" : "bg";
     }
     if (latin > cyrillic * 2 && latin > 20) return "en";
     return "und";
   }
   ```

   The old comment above `inferLanguage` ("Script counting only: enough to tell the two languages
   this app is used with apart…") is replaced by the one above; drop the old one.

4. Run the test file again:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/document-html.test.ts
   ```

   Expected: all passing — the new cases and the file's older ones (English `lang="en"`, Bulgarian
   `lang="bg"`).

5. Wire the worker. In `packages/server/src/workers/assemble-document.ts`:

   - extend the import from `../lib/document-html.ts` to `exportLanguage` and `documentLanguage`
     beside the two renderers;
   - the worker's `language` is the exported lane's key (a translation's language name, or a
     rewrite's preset id). To tell the two apart, the query that loads the lane's chapters — the
     `if (language) { const rows = await db.select({ … }) … }` block — also selects the lane's
     kind: add `kind: chapterVariants.kind,` as the first entry of that `select`, and declare beside
     `let docChapters …` (same type as the schema column's, not widened to `string`):

     ```ts
         let laneKind: "translation" | "transform" | undefined;
     ```

     set right after that query:

     ```ts
         laneKind = rows[0]?.kind;
     ```

   - in the Vivliostyle branch (the `if (format === "epub") { … } else { … }` block inside the
     `try`), make it:

     ```ts
         try {
           // A translation is written in its own language; a rewrite, like the original, in the
           // book's. With neither known, the text itself says.
           const writtenIn = documentLanguage(exportLanguage(language ? { kind: laneKind, key: language } : null, book.language), docChapters);
           if (format === "epub") {
             const { documents: chapterDocs } = renderChapterDocuments(docChapters, writtenIn);
             await buildChapterEpub(workDir, { title: book.title, language: writtenIn, documents: chapterDocs }, outputPath);
           } else {
             const htmlPath = path.join(workDir, "document.html");
             await writeFile(htmlPath, renderDocumentHtml({ bookTitle: book.title, chapters: docChapters, language: writtenIn }), "utf-8");
             await buildDocument(htmlPath, outputPath);
           }
     ```

     The rest of that block (the reader-layer lines under `if (!language) { … }`, the `finally`)
     stays exactly as it is.

   - in the bilingual-export branch (the `else` that calls `buildBilingualExportLayer`), pass the
     book's language to the original side's renderer:

     ```ts
           const { language, documents: rendered } = renderChapterDocuments(exported.map((chapter) => ({ ...chapter, originalTitle: chapter.title, originalText: chapter.text })), exportLanguage(null, book.language));
     ```

   There is no test for this worker in the repository (it renders through Vivliostyle), so this
   wiring is covered by the type checker, by the `exportLanguage` cases above, and by the
   end-to-end check in this plan's last section. Do not add a worker test that mocks the renderer
   to assert an argument.

6. From the root:

   ```bash
   pnpm typecheck
   pnpm lint
   DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm --filter @libratory/server exec vitest run src/lib/document-html.test.ts src/workers/prepare-bilingual.test.ts
   ```

   Expected: typecheck exit 0; lint `0 errors`; both test files passing (`prepare-bilingual.test.ts`
   is the other caller of `inferLanguage`).

---

### Task 5: OCR reads Serbian in the script on the page

Serbian is written in two scripts. With the book's language set to `sr`, `tesseractLanguage`
answers one pack — `srp`, Cyrillic — so a Latin-script page would be read with the wrong alphabet.
The page's own script has to choose, exactly as it already does for a book with no language.

**Files:** `packages/server/src/lib/tesseract-languages.ts`, `ocr-tesseract.ts`, `ocr-llm.ts`
(tests: `tesseract-languages.test.ts`, `ocr-tesseract.test.ts`, same directory)

1. Add the tests first.

   `packages/server/src/lib/tesseract-languages.test.ts` — replace the import line, add `"sr"` to
   the mirrored `BOOK_LANGUAGE_CODES` list (it mirrors the dropdown, which offers Serbian after
   Task 1), and add two cases to `describe("tesseractLanguage")`:

   ```ts
   import { isoForPack, languageFollowsScript, tesseractLanguage, tesseractLanguageForScript } from "./tesseract-languages.ts";
   ```

   ```ts
   const BOOK_LANGUAGE_CODES = [
     "ar", "bg", "hr", "cs", "da", "nl", "en", "fi", "fr", "de", "el", "he", "hi", "hu", "id",
     "it", "ja", "ko", "no", "pl", "pt", "ro", "ru", "sk", "es", "sr", "sv", "tr", "uk", "vi",
   ];
   ```

   ```ts
     it("reads Serbian in the script the page is written in", () => {
       expect(languageFollowsScript("sr")).toBe(true);
       expect(languageFollowsScript("bg")).toBe(false);
       expect(languageFollowsScript(null)).toBe(false);

       expect(tesseractLanguageForScript("sr", "Cyrillic")).toEqual({ pack: "srp", name: "Serbian" });
       expect(tesseractLanguageForScript("sr", "Latin")).toEqual({ pack: "srp_latn", name: "Serbian, Latin" });
       expect(tesseractLanguageForScript("sr", null)).toEqual({ pack: "srp", name: "Serbian" });

       expect(() => tesseractLanguageForScript("bg", "Cyrillic")).toThrow(/"bg"/);
     });

     it("files both Serbian packs under Serbian, so choosing either saves the book's language", () => {
       expect(isoForPack("srp")).toBe("sr");
       expect(isoForPack("srp_latn")).toBe("sr");
     });
   ```

   `packages/server/src/lib/ocr-tesseract.test.ts` — add to `describe("runTesseractOcr")`, after
   "names the missing pack rather than reading the page in the wrong language":

   ```ts
     it("reads a Serbian book in the script on the page, and names the pack that script needs", async () => {
       const { outPdfPath, workDir } = await scratch();

       // The fixture is a Latin-script page, so Serbian asks for the Latin pack — which the mocked
       // installed list above does not have.
       await expect(
         runTesseractOcr({ pdfPath: FIXTURE, outPdfPath, language: "sr", workDir, log: async () => {} }),
       ).rejects.toThrow(/Serbian, Latin language pack \(srp_latn\.traineddata\)/);
     }, 60_000);
   ```

   This is a real run of Tesseract's orientation-and-script detection on one rendered page, like
   the file's other cases. It needs the `osd` pack on the machine, which the app itself stages.

2. Run both and watch the new cases fail:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tesseract-languages.test.ts src/lib/ocr-tesseract.test.ts
   ```

   Expected: `tesseract-languages.test.ts` fails because the three new functions are not exported;
   `ocr-tesseract.test.ts` fails its new case with `Serbian language pack (srp.traineddata)` — today
   `sr` always asks for the Cyrillic pack.

3. In `packages/server/src/lib/tesseract-languages.ts`, add after `tesseractLanguage`:

   ```ts
   // Serbian is written in two scripts and the page says which. Every other language has one pack.
   const PACK_BY_LANGUAGE_AND_SCRIPT: Record<string, Record<string, string>> = {
     sr: { Cyrillic: "srp", Latin: "srp_latn" },
   };

   export function languageFollowsScript(language: string | null): boolean {
     return language !== null && language in PACK_BY_LANGUAGE_AND_SCRIPT;
   }

   // The language's first pack stands in when the page's script is unknown or is neither of its two.
   export function tesseractLanguageForScript(language: string, script: string | null): TesseractLanguage {
     const packs = PACK_BY_LANGUAGE_AND_SCRIPT[language];
     if (!packs) throw new Error(`"${language}" is read with one pack whatever the script`);
     const pack = (script !== null ? packs[script] : undefined) ?? Object.values(packs)[0];
     if (pack === undefined) throw new Error(`No Tesseract pack mapped for "${language}"`);
     return { pack, name: packName(pack) };
   }
   ```

   and give `ISO_BY_PACK` the Latin pack too:

   ```ts
   const ISO_BY_PACK: Record<string, string> = {
     ...Object.fromEntries(Object.entries(PACK_BY_ISO).map(([iso, p]) => [p, iso])),
     // The Latin pack belongs to the same language: picking it on the OCR page saves that language
     srp_latn: "sr",
   };
   ```

   (replacing the one-line `const ISO_BY_PACK = Object.fromEntries(…)`).

4. In `packages/server/src/lib/ocr-tesseract.ts`:

   - extend the import from `./tesseract-languages.ts` with `languageFollowsScript` and
     `tesseractLanguageForScript`;
   - in `chooseLanguage`, replace the first line and insert a branch after the script is detected
     (between the `await rm(sampleDir, …)` line and `const candidates = packsForScript(script);`):

     ```ts
       if (language && !languageFollowsScript(language)) return requireInstalled(installed, tesseractLanguage(language));
     ```

     ```ts
       if (language) {
         // Serbian: the page's script picks between its two packs
         const choice = tesseractLanguageForScript(language, script);
         if (script) await log(`${script} script on the page — reading it as ${choice.name}`);
         return requireInstalled(installed, choice);
       }
     ```

   - the comment above `chooseLanguage` ends "…a script with no installed pack stops here."; add one
     sentence to it: `Serbian is the one language whose pack follows that script even when it is set.`
   - in `runTesseractOcr`, the early check becomes:

     ```ts
       // A language that follows the page's script is checked once the script is known, in chooseLanguage
       if (language && !languageFollowsScript(language)) requireInstalled(installed, tesseractLanguage(language));
     ```

5. In `packages/server/src/lib/ocr-llm.ts`, `chooseReferencePack` picks the pack the paid reading's
   words are placed with. Its caller `makeReference` reads the page's script only when no language
   is set (`const script = language ? null : await detectScript(firstImage);`), so both change:

   - extend the import from `./tesseract-languages.ts` with `languageFollowsScript` and
     `tesseractLanguageForScript`;
   - inside `if (language) { try { … } }` of `chooseReferencePack`, the choice becomes:

     ```ts
         const { pack, name } = languageFollowsScript(language)
           ? tesseractLanguageForScript(language, script)
           : tesseractLanguage(language);
     ```

   - in `makeReference`, a language that follows the page's script needs that script detected too:

     ```ts
       // A script-following language needs the page's script too, or it can never pick between its packs
       const script = language && !languageFollowsScript(language) ? null : await detectScript(firstImage);
     ```

     This costs one orientation-and-script read of the first page, the same the no-language path
     already pays. When it cannot read the script, the language's first pack stands in and a missing
     pack is still refused by name rather than read in the wrong alphabet.
   - add to the comment above `chooseReferencePack`: `Serbian follows the page's script here too.`

   This is one call into functions covered by the cases added in step 1; the runner itself takes its
   reference reader as an injected dependency and has no test that reaches this function. Do not add
   one that mocks it.

6. Run the two test files again:

   ```bash
   cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tesseract-languages.test.ts src/lib/ocr-tesseract.test.ts
   ```

   Expected: all passing. The new OCR case now fails with `Serbian, Latin language pack
   (srp_latn.traineddata)` and nothing is written to `outPdfPath`.

   If it names `srp.traineddata` instead, the machine's Tesseract has no `osd` pack and could not
   read the script — report that rather than loosening the expectation.

7. From the root:

   ```bash
   pnpm lint
   pnpm typecheck
   DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm --filter @libratory/server test
   ```

   Expected: lint `0 errors`; typecheck exit 0; server test files all passing but the one that
   skips without its private fixture.

---

## Final verification (controller, after Task 5)

```bash
pnpm lint
pnpm typecheck
DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm test
```

Then, on the fork's own stack (ports 3133/3134, started by the controller):

1. A book whose language is Serbian appears as such under "About this book" (the dropdown shows
   `Serbian`), including one the text detector labelled on its own.
2. Preview Lana (`say:lana-croatian-croatia`) from the voice picker: a new file for her appears
   under `data/previews/` and its sentence is Croatian. A cached English file for her from before
   this change would have to be deleted by hand first (none existed when this plan was written).
3. Export a Serbian book to EPUB and read the OPF's `dc:language` and a chapter file's `<html
   lang>`: `sr` with the book's language set to Serbian, `sr` for Cyrillic text with nothing set,
   `sr` for a Latin-script book set to Serbian. Export once from a translation lane and once from
   a rewrite lane: the translation carries that language's tag, the rewrite the book's — never a
   language name or a preset id.
4. OCR a one-page Latin-script PDF with the book's language set to Serbian and only `srp` installed:
   the run stops naming `srp_latn.traineddata` and does not read the page as Cyrillic.
