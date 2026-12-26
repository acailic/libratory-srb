# Serbian narrators (StyleTTS2-76M) implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **No task commits anything** — every task ends with green checks and its changes left in the working tree; the controller records snapshots between tasks.

**Goal:** A book in Serbian can be narrated offline by Dragana and the eight other preset voices of `adlinga/styletts2-76m-serbian` (engine prefix `sr-styletts2:`), with every word timed for read-along, on Metal, CUDA or the CPU, with an unspeakable sentence failing the chapter by name and a rewritten chunk logged.

**Architecture:** The model's release code is vendored into `scripts/sr_styletts2/` at the pinned revision, with a protective layer (`text_guard.py`) in front of the phonemiser, a durations-to-positions module (`timings.py`), and a narrator script (`scripts/synthesize_sr_tts.py`) modelled on `synthesize_mms_tts.py` that speaks through the shared chunk contract. Word timings reuse `scripts/phoneme_words.py`, aligned on a transliterated copy of the chunk so Cyrillic text places. The server dispatches through `synthesizeChunkedBackend` in `lib/tts.ts` with its own 180/40 chunk limits; the web picker gains a "Serbian narrators" provider and a download notice for the `serbian` model bundle.

**Tech stack:** TypeScript in a pnpm monorepo (`packages/server`: Fastify + tRPC; `packages/web`: React 19 + Vite). Vitest in both packages; the web package imports server `lib/` files directly. Python: the main `.venv` (torch 2.13.0, transformers 4.57.6) — no new environment; `num2words` and `espeakng-loader` are declared in `pyproject.toml` and already in `uv.lock`. Pure Python modules are tested with the system `python3`; anything needing the espeak library or the model runs the `.venv` interpreter through vitest, as `attention-words.test.ts` does.

**Spec:** `docs/serbian-croatian-narrator-spec.md` (the task file, archived when the feature
landed), Part 1 only. Parts 2 and 3 (the `sr`/`hr` language codes, the preview sentences, chapter words, export language, OCR by script) are another plan, `docs/serbian-croatian-languages-plan.md`, whose Tasks 1–2 are already on this branch — where this plan depends on them they are in place.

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

And, added for this plan:

- Never start anything on ports 3133 or 3134 either — that is this fork's own stack, which the controller runs.
- The audition material under `data/auditions/sr-hr-2026-12-24/` (harness, passages, a checkout of
  the model's release) is evidence, not code to paste: read it, never execute or import from it,
  and never copy from it into product code except where a task names the exact file to copy.
- The model's weights reach a machine only through `scripts/models.py --download serbian` or the
  narrator's own `weight_dir()` — never by copying the audition's copy.
- Python dependencies are declared in `pyproject.toml` and locked with the pinned uv (`.uv/uv`,
  version in `scripts/pins.json`); never edit `uv.lock` by hand.
- Every change to a vendored file is marked with a `# Vendored change:` comment; every other
  vendored file stays byte-identical to upstream.
- Piper's `sr_RS-serbski_institut-medium` is Sorbian, not Serbian. Never plan or wire it.

---

## The pieces and how they connect

Task order differs from the spec's task list in one respect, and the dependency forces it: the
vendored `serbian_tts.py` imports `timings.py` (the piece records), and the vendored
`prepare_serbian_tts_g2p.py` is what the g2p tests test — so the pure modules (`text_guard.py`,
`timings.py`) and the vendoring land **before** the narrator, not after it. Nothing in any task
imports a module a later task creates.

```
chunk text (server, SR_CHUNKS 180/40)
  └─ scripts/synthesize_sr_tts.py            JSON events, .partial, resume, seed per chunk
       ├─ sr_styletts2.text_guard.speakable  protect every chunk → phonemise → Unspeakable; nothing to say → silence
       ├─ sr_styletts2.serbian_tts           phonemize (pieces) → render (audio + Piece records)
       │    ├─ prepare_serbian_tts_g2p       latinize → numbers → espeak-ng sr (short symlink)
       │    ├─ Modules/istftnet, acoustic    the decoder, unchanged from upstream
       │    └─ normalize_serbian_numbers     num2words, unchanged from upstream
       ├─ sr_styletts2.timings               Piece records → (phoneme, start sample, end sample)
       └─ scripts/phoneme_words.chunk_words  word timings, aligned on key_text() transliteration
            └─ original tokens put back into word["text"] before the timings are written
```

Files this plan creates or modifies:

- Python, new: `scripts/sr_styletts2/__init__.py`, `scripts/sr_styletts2/Modules/__init__.py`,
  `scripts/sr_styletts2/text_guard.py`, `scripts/sr_styletts2/timings.py`,
  `scripts/synthesize_sr_tts.py`, `scripts/sr_styletts2/README.md`,
  `scripts/sr_styletts2/measure_placement.py` (development only — product code never imports it).
- Python, vendored byte-identical from the release: `acoustic.py`, `Modules/istftnet.py`,
  `Modules/utils.py`, `normalize_serbian_numbers.py`, `config.json`, `plbert.json`,
  `vocabulary.json`, `LICENSE`, `LICENSE-StyleTTS2`, `NOTICE`.
- Python, vendored with marked changes: `prepare_serbian_tts_g2p.py`, `serbian_tts.py`.
- Python, modified: `pyproject.toml` (+ the `uv.lock` relock), `scripts/models.py`.
- Server: `lib/voice-catalog.ts`, `lib/tts.ts`, `lib/mcp-server.ts`.
- Web: `lib/voices.ts`, `components/voice-picker/VoiceLibraryModal.tsx`.
- Docs: `README.md`, `docs/tts-licensing.md`, `docs/mcp.md`, `AGENTS.md`.

**No change is needed** in the `Dockerfile`, `scripts/setup.sh`, `scripts/docker-entrypoint.sh` or
`packages/desktop`, confirmed by reading them: the image and the venvs are built from
`pyproject.toml`/`uv.lock` (Task 1 covers them), `setup.sh` and `docker-entrypoint.sh` and
`setup.cjs` all call `scripts/models.py --essential` only, and the optional bundles are fetched at
the doorway that needs them. One accepted consequence: `setup.sh`'s `WITH_ALL_MODELS=1` runs
`models.py --download-all`, which iterates every bundle in `BUNDLES` — so `WITH_ALL_MODELS=1` now
also fetches the 305 MB Serbian bundle up front. That is the same bargain the MMS Bulgarian voice
already accepts, and `BUNDLES` iteration is deliberate (the comment in `models.py` explains why a
bash list would silently skip it).

Facts this plan relies on. Model facts, measured in the audition (2026-12-24): 76M parameters,
24 kHz mono, nine preset voices, Cyrillic and Latin give identical phonemes; 254-phoneme context
(`plbert.json` `max_position_embeddings` − 2); 600 samples per frame with no drift;
`SerbianG2P.phonemize_transcript(text, {})` raises `ValueError` for phones outside its inventory
(`Gödel`, `François`, Russian letters, `°C`); no speed parameter; espeak's fixed-size data-path
buffer, cured by a short symlink. The upstream revision is
`5b451e8a938f94b4c38b6158fc72be74c67a0a09` (`.revision` file in the audition's model checkout).
Speed was not taken from the audition — its harness ran its own venv (torch 2.16.0, transformers
5.16.1, numpy 2.5.5), not the environment this plan ships in. Measured in the shipping
environment — the main `.venv`, torch 2.13.0, transformers 4.57.6, numpy 1.26.4, on MPS (a
one-off run at the pinned revision, 2026-12-24): load 7.84 s; one 8.95 s passage took 1.30 s on
the first call (6.9× realtime, MPS warm-up included) and 0.44 s warm (20.3×); the Cyrillic and
the Latin spelling gave audio of identical length and peak. The CPU is supported and unmeasured —
the plan publishes no CPU figure; Task 6's first-run step prints the versions and the figures
again, and Task 9's table names them.

**The 20.3× did not survive measurement.** It was one short passage, warm. Task 9's runs
(2026-12-25, alone on the GPU, an Apple M5) speak every chunk of eight passages through the
narrator's whole chain and land at 10.2–12.8× over the two long passages and 8.8–14.3× across all
eight. The factor follows how full the chunks are, not how long a passage is — a chunk costs
0.6–0.8 s whatever it holds — and it moves by a point or two with the machine's load. Those are the
figures the README carries (about 10–13×).

The resolved decisions below are already taken — plan them, do not reopen them: pause 250 ms
between chunks; seed `SEED + chunk index` (1-based, as the loop numbers chunks) so a resumed run
reads the same; chunks of 180/40 for this engine only (`SR_CHUNKS`); the short symlink always
exists under its own name `/tmp/libratory-espeak-sr-<uid>`; `q w x y` left as written; `q w x y` and every other
letter no table claims left as written; the protective layer runs on **every** chunk, and what the
phonemiser refuses is spelled out in words or dropped and named — never kept for it to decide
(corrected 2026-12-25 after measuring what it does; Task 2 says what and why); `°C`/`°F` spelled
out; a `notice` event on a rewritten chunk; a chunk with nothing to say is a 500 ms pause; peak
normalisation per chunk kept — loudness may vary between chunks, something to listen for on the
first whole book; a cached English preview of a Serbian/Croatian macOS voice stays until deleted
by hand from `data/previews/`.

---

### Task 1: Dependencies declared, lock re-verified

`scripts/sr_styletts2/` imports `num2words` (through `normalize_serbian_numbers.py`) and
`espeakng-loader` (through `prepare_serbian_tts_g2p.py`) directly. Today both arrive only as
transitive dependencies of Kokoro's English phonemiser (`kokoro → misaki[en]`, `uv.lock` lines
872–883). They are already locked at exactly the versions the narrator needs — `num2words` 0.5.14
and `espeakng-loader` 0.2.4 — so declaring them adds no package, and the relock must prove it.

**Files:**
- Modify: `pyproject.toml`
- Modify (by the relock only, never by hand): `uv.lock`
- Test: none new — the proof is the lock diff and the interpreter check

**Interfaces:**
- Produces: a `.venv` whose interpreter answers `import num2words` and `import espeakng_loader`
  under declared (not incidental) dependencies; every later task imports them.

- [ ] **Step 1: Confirm the environment already carries both, at the pinned versions**

```bash
.venv/bin/python -c "import importlib.metadata as m; print(m.version('num2words'), m.version('espeakng-loader'))"
```

Expected: `0.5.14 0.2.4`. If the interpreter or the versions differ, stop and report — the relock
is then not a no-op and the plan's assumption is wrong.

- [ ] **Step 2: Declare them in `pyproject.toml`**

Append to the `dependencies` list, after the `misaki[zh]` block (the list's current last lines are
`"cn2an==0.5.24", "jieba==0.42.1", "ordered-set==4.1.0", "proces==0.1.7", "pypinyin==0.55.0",`):

```toml

  # The Serbian StyleTTS2 narrator imports these directly (scripts/sr_styletts2/); today they only
  # arrive through Kokoro's English phonemiser (kokoro → misaki[en]). Both are already in uv.lock
  # at exactly these versions, so the relock must add no package.
  "num2words==0.5.14",
  "espeakng-loader==0.2.4",
```

- [ ] **Step 3: Relock with the pinned uv, never by hand**

```bash
UV_INDEX="https://pypi.org/simple" UV_DEFAULT_INDEX="https://pypi.org/simple" .uv/uv lock
```

Expected: `Resolved N packages in …` and exit 0. (The `UV_INDEX`/`UV_DEFAULT_INDEX` pair mirrors
`scripts/setup.sh` line 135, which forces the same index for the same reason.)

- [ ] **Step 4: Prove the lock diff adds no package**

```bash
git diff -- uv.lock | grep -E '^\+\[\[package\]\]' | wc -l
git diff -- uv.lock | grep -E '^\+name = ' | wc -l
git diff -- uv.lock
```

Expected: both counts `0`; the diff touches only the `[[package]]` block for `libratory-runtime`
(its `dependencies` list and its `requires-dist` metadata gain the two entries). No new
`[[package]]` section, no version bump anywhere.

- [ ] **Step 5: Check the lock answers the project file**

```bash
UV_INDEX="https://pypi.org/simple" UV_DEFAULT_INDEX="https://pypi.org/simple" .uv/uv lock --check
```

Expected: exit 0.

- [ ] **Step 6: Repo checks**

```bash
pnpm lint
pnpm typecheck
```

Expected: lint ends with `0 errors` (the warning count may differ by a few); typecheck exits 0.
No package code changed, so these pass unchanged — run them anyway; the constraint is that every
task ends green.

---

### Task 2: The protective layer — `text_guard.py`

**Rewritten 2026-12-25, after a measurement.** The first design of this task phonemised a chunk as
written and rewrote it only when the phonemiser raised. Its code also failed its own tests twice
(`unicodedata.category` compared by its first letter, so digits and currency signs were dropped; a
test fake that contradicted its own expectation), and its review found `25°C` glued into
`25stepeni` and a drop rule that removed fractions and operators. Before correcting it, the
controller ran 153 strings through the real phonemiser — the vendored `SerbianG2P` in the main
`.venv`:

- it **refuses** `½ ¼ ⅓ ± ≈ ≠ ß þ ð`, the typographic minus and Arabic, Hebrew and Chinese letters
  (`ValueError: Unhandled eSpeak phone '(en)'`);
- it **reads** `×` as "puta", `÷` as "podeljeno", `=` as "jednako", `45°` as "stepen" and `VIII` as
  "rimsko osam";
- it **swallows** `№ ① • ∞ ¥` without a sound;
- and it **speaks garbage with no error**: an emoji by its name, a ligature by its Unicode name,
  `™` as "zig", `²` as "dva", `Ⅷ` as the digits of its code point, `ь` as "meki znak".

So the layer runs on every chunk: what a Serbian reader says in words is spelled out, what eSpeak
reads stays, and the rest is dropped and named in the notice. A chunk with nothing to say — a
`* * *` scene break — is silence, not a failed chapter; Task 6 writes it so. The first version's
letter sets had each lost a letter (`š` in the first, `s` in the rewrite) to a rule further down,
so both alphabets are pinned letter for letter.

**Corrected again 2026-12-25, after the rewrite's review.** Every finding was measured against the
real phonemiser before anything was changed, and the measurements are in the rules' comments: U+02BC
— a typographic apostrophe, `donʼt` — and the IPA stress marks were *refused*, so an apostrophe
failed the chapter; non-ASCII digits were silent, so a number vanished from the narration; a soft
hyphen at a line end split its word; superscript footnote markers were read as "na kvadrat"; `ↀ`
and its kind, kept as written, were read as their code point's digits. The review's one Important
claim about the narrator's loop did not reproduce — `chunk_words` answers one word per written
token, and the page's `kg` took the time of "kg" — and became a smaller change: the rewrite now
reports which written tokens every rewritten token came from (`rewrite_tokens`), so the narrator
aligns on the text the voice was given and folds the times back onto the page's own words (Task 6).

**Corrected a third time 2026-12-25, after the second review of the rewritten guard.** Its one
Important finding was in the real-phonemiser file: four of the six hazards asserted only that the
reading as written differed from the reading after the guard, and a `None` passes that. The
exponent that is silent, the digit that vanishes and the digraph that loses its ž are pinned on
the phones themselves now, each against a reference. The Minors went with them: two superscript
runs sharing a key hid one of their changes in the notice (both speak now, and the same change is
still said once); a signed run after three letters (`мол⁻¹`) and a run a letter follows directly
(`sin²x`) were dropped as footnote markers; a match spanning two written tokens (`25 ° C`) gave
the second no time — `emit` records every written token in its range now; the property case over
the corpus was tautological and asserts the contract's invariants instead; five comments and
docstrings no longer matched the measurements; two casts became a type guard and a typed literal;
a `\r\n` line end did not join the soft-hyphen word. This section carries the final code; the
contract in full is the module's docstrings and the two test files.

**Corrected a fourth time 2026-12-25, after the final review of the whole feature.** Its one
Important finding about the guard was that the soft-hyphen join could not fire from the server:
`lib/tts-chunks.ts` collapses every whitespace run of a paragraph to one space before the narrator
reads a chunk, so a word the typesetter split arrives as its two halves with a space where the line
end was — never with the line end the rule required — and the unit test pinned the two fragments as
the right answer. The join now crosses spaces and tabs with at most one optional line end; a blank
line is still a paragraph break and no join; the notice names the hyphen as before, and the
real-phonemiser file feeds both forms, the page's and the server's. Two Minors went with it.
`Unspeakable` carries the chunk's rewrite as `notice`, and its message says so when it is not empty,
because the narrator prints a chunk's notice only after the guard has answered and a failing chunk
never got that far. And the notice kept only the first of two different rewrites of one character
(`½` is `pola` or `i po` by context), so a fraction reports under a key made of the character and
its words — the same change twice is still said once. The review of that fix wave gave the letter
`ẞ` the same keying — it is the one letter that maps by its neighbours (`SS` in a word written in
capitals, `ss` otherwise) and reported by its character alone — and pinned the soft-hyphen rule's
edges: the hyphen at the end of the text, a digit after it, a CRLF blank line, a blank line holding
spaces. This section carries the code as it stands.

**Files:**
- Create: `scripts/sr_styletts2/__init__.py`
- Create: `scripts/sr_styletts2/text_guard.py`
- Test: `packages/server/src/lib/sr-text-guard.test.ts` (new — the system `python3`, a fake `read`)
- Test: `packages/server/src/lib/sr-text-guard-g2p.test.ts` (new — the main interpreter and the real
  phonemiser; no model weights)

**Interfaces:**
- Consumes: nothing but the standard library.
- Produces (later tasks): `speakable(text, read) -> (pieces, spoken, rewritten)`, where `read` is
  the narrator's `value -> (phoneme pieces, spoken text)` and `rewritten` is `""` or the notice;
  `([], "", rewritten)` for a chunk with no letter and no digit; `Unspeakable(RuntimeError)` whose
  attributes are `sentence`, `position`, `total`, `reason`, `more` and `notice` (the chunk's rewrite
  as the narrator would have logged it, `""` when it changed nothing — the fourth correction);
  `protect(text) -> str`;
  `split_sentences(text) -> list[str]`; `rewrite_tokens(text) -> list[(token, sources)]` — the
  tokens of `protect(text)` and, for each, the indexes of the tokens of `text` it was made from
  (Task 6 aligns on them and Task 3's `page_words` folds their times back onto the page's tokens).

- [ ] **Step 1: The tests**

`packages/server/src/lib/sr-text-guard.test.ts`:

```ts
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { scriptPath } from "./paths.ts";

// text_guard.py is standard library only, so the system python3 runs it — the phonemiser the
// guard sits in front of is faked, the way phoneme-words.test.ts fakes espeak. The real
// phonemiser answers in sr-text-guard-g2p.test.ts.
function guard(program: string, input: Record<string, unknown>): Record<string, unknown> {
  const header = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.text_guard import protect, rewrite_tokens, split_sentences, speakable
data = json.load(sys.stdin)
`;
  const run = spawnSync("python3", ["-c", header + program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout || "{}") as Record<string, unknown>;
}

function protect(text: string): unknown {
  return guard(`print(json.dumps({"out": protect(data["text"])}))`, { text }).out;
}

// The property case's record, checked by a small guard instead of a cast.
interface PropertyEntry {
  tokens: [string, number[]][];
  joined: string;
  protect: string;
}

function isPropertyRecord(value: unknown): value is Record<string, PropertyEntry> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((entry) => {
    if (typeof entry !== "object" || entry === null) return false;
    const record = entry as { tokens?: unknown; joined?: unknown; protect?: unknown };
    if (typeof record.joined !== "string" || typeof record.protect !== "string" || !Array.isArray(record.tokens)) {
      return false;
    }
    return record.tokens.every((pair) => {
      if (!Array.isArray(pair) || pair.length !== 2) return false;
      const [token, sources] = pair;
      return (
        typeof token === "string" &&
        Array.isArray(sources) &&
        sources.every((index) => typeof index === "number")
      );
    });
  });
}

// The contract's invariants over one rewritten text: every source index inside the text's own
// words, every sources list ascending without duplicates, no token empty or holding whitespace.
function invariantProblems(text: string, tokens: [string, number[]][]): string[] {
  const problems: string[] = [];
  // text.split() as Python splits it: on whitespace runs, none at the ends — JS's bare split()
  // returns the whole string, so the words come out of a trimmed whitespace split
  const trimmed = text.trim();
  const words = trimmed === "" ? 0 : trimmed.split(/\s+/).length;
  for (const [token, sources] of tokens) {
    if (token === "") problems.push("empty token");
    if (/\s/.test(token)) problems.push(`token with whitespace: ${JSON.stringify(token)}`);
    let previous = -1;
    for (const index of sources) {
      if (!Number.isInteger(index) || index < 0 || index >= words) {
        problems.push(`source ${index} outside 0..${words - 1}`);
      } else if (index <= previous) {
        problems.push(`sources not ascending: ${previous} then ${index}`);
      }
      previous = index;
    }
  }
  return problems;
}

describe("text_guard.protect", () => {
  it("knows both Serbian alphabets letter for letter", () => {
    // A letter missing from a set falls through to another rule: the first version of this layer
    // lost š that way, and its rewrite lost s
    const r = guard(
      `import sr_styletts2.text_guard as g
print(json.dumps({"latin": sorted(g.SERBIAN_LATIN), "cyrillic": sorted(g.SERBIAN_CYRILLIC)}))`,
      {},
    );
    expect(r.latin).toEqual([...("abcčćdđefghijklmnoprsštuvzž")].sort());
    expect(r.cyrillic).toEqual([...("абвгдђежзијклљмнњопрстћуфхцчџш")].sort());
  });

  it("leaves clean text of both scripts exactly as it went in", () => {
    const text = "АБВ абв Ѕѕ ABC abc Čč Ćć Dždž Đđ Šš Žž 12,5% € 3 + 4 — крв.";
    expect(protect(text)).toBe(text);
  });

  it("spells out the degree signs one space from the number, and keeps a lone °", () => {
    expect(protect("25°C")).toBe("25 stepeni Celzijusa");
    expect(protect("37 ℃")).toBe("37 stepeni Celzijusa");
    expect(protect("25 °C")).toBe("25 stepeni Celzijusa");
    expect(protect("°C")).toBe("stepeni Celzijusa"); // start of the text: no leading space
    expect(protect("25 °F")).toBe("25 stepeni Farenhajta");
    expect(protect("10℉")).toBe("10 stepeni Farenhajta");
    expect(protect("45°")).toBe("45°"); // a lone ° stays: eSpeak reads it "stepen"
  });

  it("makes the typographic minus the word between digits and the hyphen anywhere else", () => {
    expect(protect("5−3")).toBe("5 minus 3");
    expect(protect("5 − 3")).toBe("5 minus 3");
    expect(protect("−5")).toBe("-5");
    expect(protect("−5 − 3")).toBe("-5 minus 3"); // both uses in one chunk
  });

  it("turns vulgar fractions into words, with i after a whole number", () => {
    expect(protect("½ kg брашна")).toBe("pola kg брашна");
    expect(protect("1½ kg")).toBe("1 i po kg");
    expect(protect("1 ½ kg")).toBe("1 i po kg");
    expect(protect("2 ¼ шоље")).toBe("2 i jedna četvrtina шоље");
    expect(protect("¾")).toBe("tri četvrtine");
    expect(protect("⅔")).toBe("dve trećine");
    expect(protect("⅓ литра")).toBe("jedna trećina литра");
    expect(protect("⅛⅜⅝⅞")).toBe("jedna osmina tri osmine pet osmina sedam osmina");
    expect(protect("⅕⅖⅗⅘")).toBe("jedna petina dve petine tri petine četiri petine");
    expect(protect("⅙⅚")).toBe("jedna šestina pet šestina");
    expect(protect("⅐⅑⅒")).toBe("jedna sedmina jedna devetina jedna desetina");
    expect(protect("1↉ kg")).toBe("1 kg"); // ↉ has no Serbian words: dropped
  });

  it("reads a superscript exponent as its words and a subscript as its digit", () => {
    expect(protect("25 km²")).toBe("25 km na kvadrat");
    expect(protect("5 m³")).toBe("5 m na kub");
    expect(protect("H₂O")).toBe("H2O");
    expect(protect("x⁴")).toBe("x na 4"); // an exponent on a name reads as one too
    expect(protect("10¹")).toBe("10 na 1"); // glued to a number it is an exponent, not a changed number
  });

  it("drops a superscript footnote marker after three letters, and page furniture anywhere else", () => {
    expect(protect("књизи¹")).toBe("књизи"); // eSpeak would read "knjizi jedan"
    expect(protect("књизи² и ³")).toBe("књизи и");
    expect(protect("м²")).toBe("м na kvadrat"); // one or two letters: a quantity, not a footnote
    expect(protect("см²")).toBe("см na kvadrat");
    expect(protect("10²")).toBe("10 na kvadrat");
    expect(protect("10⁴")).toBe("10 na 4");
    expect(protect("x¹²")).toBe("x na 12");
    expect(protect("(x+1)²")).toBe("(x+1) na kvadrat"); // after a closing bracket
    expect(protect("²")).toBe("");
    expect(protect("10⁻³")).toBe("10 na minus 3"); // ⁻ directly before the digits is the sign
    expect(protect("Cl⁻")).toBe("Cl minus"); // without digits it is a sign word
    expect(protect("Na⁺")).toBe("Na plus");
    expect(protect("мол⁻¹")).toBe("мол na minus 1"); // a signed run is never a footnote marker
    expect(protect("min⁻¹")).toBe("min na minus 1"); // mol⁻¹ and min⁻¹ keep their "per"
    expect(protect("sin²x")).toBe("sin na kvadrat x"); // a run before a letter is a square, not a footnote
    expect(protect("cos²α")).toBe("cos na kvadrat α"); // α stays: the phonemiser reads it "alfa"
    expect(protect("књизи²")).toBe("књизи"); // nothing lettered follows: still a footnote marker
    expect(protect("књизи² је")).toBe("књизи је");
    expect(protect("2024²")).toBe("2024 na kvadrat"); // after a digit it stays an exponent
    expect(protect("H₂O")).toBe("H2O"); // subscripts unchanged
  });

  it("undresses numbers dressed as symbols, including the Roman-numeral characters", () => {
    expect(protect("①")).toBe("1");
    expect(protect("⑴")).toBe("(1)");
    expect(protect("⒈")).toBe("1.");
    expect(protect("⑳")).toBe("20");
    expect(protect("⓪")).toBe("0");
    expect(protect("Ⅷ")).toBe("VIII");
    expect(protect("ⅷ")).toBe("VIII");
    expect(protect("глава Ⅷ")).toBe("глава VIII");
  });

  it("drops a numeral character with no plain Roman-numeral form", () => {
    expect(protect("ↀ")).toBe(""); // ↀ does not decompose: the phonemiser reads it as code-point digits
    expect(protect("ↅ 5")).toBe("5");
  });

  it("joins a word the typesetter split across a line end or the space the server's chunker left", () => {
    expect(protect("ку\u00ad\nћа")).toBe("кућа");
    expect(protect("Schwei\u00ad \n  draht")).toBe("Schweidraht");
    expect(protect("ку\u00ad\n\nћа")).toBe("ку ћа"); // a blank line is a break, not a split word
    expect(protect("ку\u00ad ћа")).toBe("кућа"); // the chunker collapses a line end to one space
    expect(protect("Schwei\u00ad draht")).toBe("Schweidraht"); // the space form joins too
    expect(protect("ку\u00ad\tћа")).toBe("кућа"); // a tab the chunker would have collapsed as well
    expect(protect("ку\u00ad\r\nћа")).toBe("кућа"); // a CRLF line end is one line end
    expect(protect("Schwei\u00addraht")).toBe("Schweidraht"); // no whitespace: joined all the same
    // Edges the pattern's empty match makes worth naming: a join needs a letter after the gap
    expect(protect("ку\u00ad")).toBe("ку"); // the hyphen ends the text
    expect(protect("ку\u00ad   ")).toBe("ку"); // whitespace, then the end of the text
    expect(protect("ку\u00ad 5")).toBe("ку 5"); // a digit after it is no second half
    expect(protect("ку\u00ad\r\n\r\nћа")).toBe("ку ћа"); // a CRLF blank line
    expect(protect("ку\u00ad\n   \nћа")).toBe("ку ћа"); // a blank line holding spaces
  });

  it("turns a digit outside ASCII into its value", () => {
    expect(protect("٣ ٥ година")).toBe("3 5 година");
    expect(protect("１２")).toBe("12");
  });

  it("reads the modifier letters that are apostrophes and drops the rest", () => {
    expect(protect("donʼt")).toBe("don't"); // U+02BC: the phonemiser refuses it as written
    expect(protect("Hawaiʻi")).toBe("Hawai'i"); // the ʻokina
    expect(protect("dʹ ʺ ˊ ˆ ˇ")).toBe("d"); // read as code-point digits, or refused like ˈ ˌ ː
    expect(protect("xⁿy")).toBe("xny"); // a modifier letter with a plain letter under it stays
  });

  it("keeps case through the mappings it gained", () => {
    // An uppercase letter only its lowercase tables is capitalised like the Cyrillic branch
    // does; the key is pinned inside the case and removed again.
    const r = guard(
      `import sr_styletts2.text_guard as g
g.LATIN_BY_SPELLING["å"] = "aa"
out = g.protect("Åland")
del g.LATIN_BY_SPELLING["å"]
print(json.dumps({"out": out}))`,
      {},
    );
    expect(r.out).toBe("Aaland");
    // Both digraph blocks: U+01C4–U+01C6 and the one Serbian and Croatian typography uses,
    // U+01F1–U+01F3 — U+01F1 took the compatibility path and came out "DZ", letter names
    expect(protect("Ǳив џ")).toBe("Džив џ");
    expect(protect("dioǳ")).toBe("diodž");
    // ß never begins a word, so a capital ẞ appears only in a word written in capitals
    expect(protect("STRAẞE")).toBe("STRASSE");
    expect(protect("Straẞe")).toBe("Strasse");
  });

  it("says the signs a Serbian reader names aloud", () => {
    expect(protect("2×3")).toBe("2 puta 3");
    expect(protect("2 × 3")).toBe("2 puta 3");
    expect(protect("№5")).toBe("broj 5");
    expect(protect("±5 метара")).toBe("plus minus 5 метара");
    expect(protect("§ 4")).toBe("paragraf 4");
    expect(protect("© 2024")).toBe("autorska prava 2024");
    expect(protect("≈ 5")).toBe("približno 5");
    expect(protect("a ≠ b")).toBe("a nije jednako b");
    expect(protect("a ≤ b")).toBe("a manje ili jednako b");
    expect(protect("a ≥ b")).toBe("a veće ili jednako b");
    expect(protect("5⁼3")).toBe("5 jednako 3"); // ⁼, like ⁺ and ⁻
  });

  it("maps Cyrillic letters outside the alphabet by sound, keeping case, and drops the signs", () => {
    expect(protect("Щука Ёлка")).toBe("Штука Јолка");
    expect(protect("Краљиць")).toBe("Краљиц"); // ь joins ъ as nothing
    expect(protect("трудъ")).toBe("труд");
  });

  it("gives Latin letters their nearest Serbian spelling, then their bare base letter", () => {
    expect(protect("Øßæðþłǈŋħ")).toBe("OssaedtlLjnh");
    expect(protect("Wolfgang Gödel i François")).toBe("Wolfgang Godel i Francois");
    expect(protect("Österreich")).toBe("Osterreich");
    expect(protect("ǿ")).toBe("o"); // as many passes as it takes: ø then the spelling table
    expect(protect("ǽ")).toBe("ae");
    expect(protect("ﬁlm")).toBe("film");
    expect(protect("oﬃce")).toBe("office");
    expect(protect("Ω")).toBe("Ω"); // outside every table after the strip: the phonemiser decides
    expect(protect("中文")).toBe("中文");
    expect(protect("Wolfgang Quxley")).toBe("Wolfgang Quxley"); // q w x y stay
  });

  it("keeps what the number normaliser reads, and drops the rest", () => {
    expect(protect("Возња — крв.")).toBe("Возња — крв."); // punctuation, — included
    expect(protect("Возња🚗")).toBe("Возња"); // emoji
    expect(protect("™®♥★✓•▪")).toBe(""); // symbols with no Serbian word
    expect(protect("a\ue000b")).toBe("ab"); // private use
    expect(protect("l̩")).toBe("l"); // a combining mark
    expect(protect("ку\u00adћа")).toBe("кућа"); // the soft hyphen, a format character
    expect(protect("а\u200bб")).toBe("аб"); // zero-width space
    expect(protect("\ufeffа")).toBe("а"); // byte-order mark
    expect(protect("а\u202eб")).toBe("аб"); // bidi control
    expect(protect("∞√→")).toBe(""); // maths symbols that are not a word here
  });

  it("collapses whitespace runs into one space with none at either end", () => {
    expect(protect("a\nb")).toBe("a b"); // control whitespace is still whitespace
    expect(protect("a\r\nb")).toBe("a b");
    expect(protect("  Здраво   свете  ")).toBe("Здраво свете");
    expect(protect("")).toBe("");
    expect(protect("  \t\n")).toBe("");
  });
});

describe("text_guard.rewrite_tokens", () => {
  const tokens = (text: string): unknown =>
    guard(`print(json.dumps({"out": rewrite_tokens(data["text"])}))`, { text }).out;

  it("says where every token of the protected text came from", () => {
    expect(tokens("Било је 25°C у подне.")).toEqual([
      ["Било", [0]],
      ["је", [1]],
      ["25", [2]],
      ["stepeni", [2]],
      ["Celzijusa", [2]],
      ["у", [3]],
      ["подне.", [4]],
    ]);
    expect(tokens("Imao je 1½ kg šećera.")).toEqual([
      ["Imao", [0]],
      ["je", [1]],
      ["1", [2]],
      ["i", [2]],
      ["po", [2]],
      ["kg", [3]],
      ["šećera.", [4]],
    ]);
    expect(tokens("😀 ауто")).toEqual([["ауто", [1]]]); // a dropped token is in no list
    // A match spanning two written tokens gives both to every piece, so page_words' joined-halves
    // rule gives each written token the whole of it
    expect(tokens("25 ° C")).toEqual([
      ["25", [0]],
      ["stepeni", [1, 2]],
      ["Celzijusa", [1, 2]],
    ]);
    expect(tokens("25°C")).toEqual([["25", [0]], ["stepeni", [0]], ["Celzijusa", [0]]]); // glued: one owner
    expect(tokens("ку\u00ad\nћа")).toEqual([["кућа", [0, 1]]]); // C5 joins the two halves
    // The form the server delivers — the chunker collapsed the line end to one space — joins too:
    // one rewritten token from two written ones
    expect(tokens("ку\u00ad ћа")).toEqual([["кућа", [0, 1]]]);
    expect(tokens("Књига  је\nна столу.")).toEqual([
      ["Књига", [0]],
      ["је", [1]],
      ["на", [2]],
      ["столу.", [3]],
    ]);
    expect(tokens("°C")).toEqual([["stepeni", [0]], ["Celzijusa", [0]]]);
    expect(tokens("😀😀")).toEqual([]); // everything dropped
    // * is punctuation the pass-through keeps: the chunk's silence is speakable's letter and
    // digit check, not the rewrite's
    expect(tokens("* * *")).toEqual([["*", [0]], ["*", [1]], ["*", [2]]]);
  });

  it("gives no tokens for empty and whitespace-only text", () => {
    expect(tokens("")).toEqual([]);
    expect(tokens("  \t\n")).toEqual([]);
  });

  it("protect is exactly the join of the tokens, and every token honours the contract, over the file's other inputs", () => {
    const texts = [
      "АБВ абв Ѕѕ ABC abc Čč Ćć Dždž Đđ Šš Žž 12,5% € 3 + 4 — крв.",
      "−5 − 3",
      "5−3",
      "25°C",
      "1½ kg",
      "1 ½ kg",
      "¾",
      "ↅ 5",
      "глава Ⅷ",
      "⒈",
      "м²",
      "књизи² и ³",
      "10⁻³",
      "Cl⁻",
      "Na⁺",
      "H₂O",
      "donʼt",
      "Hawaiʻi",
      "dʹ ʺ ˊ ˆ ˇ",
      "xⁿy",
      "Ǳив џ",
      "STRAẞE",
      "Straẞe",
      "ку\u00adћа",
      "ку\u00ad\nћа",
      "ку\u00ad\n\nћа",
      "ку\u00ad ћа",
      "Schwei\u00ad \n  draht",
      "Schwei\u00ad draht",
      "٣ ٥ година",
      "１２",
      "Øßæðþłǈŋħ",
      "Ω",
      "中文",
      "😀 ауто",
      "* * *",
      "™®♥★✓•▪",
      "a\ue000b",
      "l̩",
      "а\u200bб",
      "\ufeffа",
      "а\u202eб",
      "∞√→",
      "a\nb",
      "  Здраво   свете  ",
      "[Прво.] Друго.",
      "„Не знам.“ Он",
      "Прво. ½ л. Ставка ⒈ Друго.",
    ];
    const r = guard(
      `out = {}
for text in data["texts"]:
    tokens = rewrite_tokens(text)
    out[text] = {"tokens": tokens, "joined": " ".join(t for t, _ in tokens), "protect": protect(text)}
print(json.dumps(out))`,
      { texts },
    );
    if (!isPropertyRecord(r)) throw new Error("the guard's record does not have the expected shape");
    for (const [text, entry] of Object.entries(r)) {
      expect(entry.joined, text).toBe(entry.protect);
      expect(invariantProblems(text, entry.tokens), text).toEqual([]);
    }
  });

  it("the invariant helper reports a hand-made broken structure", () => {
    expect(invariantProblems("Здраво свете", [["Здраво", [0]], ["свете", [1]]])).toEqual([]);
    expect(invariantProblems("Здраво свете", [["Здраво", [2]]])).toEqual([
      "source 2 outside 0..1",
    ]);
    expect(invariantProblems("Здраво свете", [["Здраво", [1, 0]]])).toEqual([
      "sources not ascending: 1 then 0",
    ]);
    expect(invariantProblems("Здраво свете", [["", [0]]])).toEqual(["empty token"]);
    expect(invariantProblems("Здраво свете", [["Здраво свете", [0]]])).toEqual([
      'token with whitespace: "Здраво свете"',
    ]);
  });
});

describe("text_guard.speakable", () => {
  it("hands the phonemiser the rewritten text even when it would accept the original", () => {
    const r = guard(`
seen = []
def fixed(value):
    seen.append(value)
    return ["p1", "p2"], value
pieces, spoken, rewritten = speakable(data["text"], fixed)
print(json.dumps({"got": seen, "pieces": pieces, "spoken": spoken, "rewritten": rewritten}))
`, { text: "Høns. Calu." });
    expect(r.got).toEqual(["Hons. Calu."]); // as-written is never preferred: the rewrite runs first
    expect(r.pieces).toEqual(["p1", "p2"]);
    expect(r.spoken).toBe("Hons. Calu.");
    expect(r.rewritten).toBe("ø→o");
  });

  it("returns a clean chunk with an empty notice", () => {
    const text = "АБВ абв Ѕѕ 12,5% € 3 + 4 — крв.";
    const r = guard(`
def fixed(value):
    return ["p"], value
pieces, spoken, rewritten = speakable(data["text"], fixed)
print(json.dumps({"rewritten": rewritten, "spoken": spoken}))
`, { text });
    expect(r.rewritten).toBe("");
    expect(r.spoken).toBe(text);
  });

  it("says nothing for a chunk without a letter or a digit, and never reaches the phonemiser", () => {
    const r = guard(`
def never(value):
    raise AssertionError("read must not be called")
a = speakable("* * *", never)
b = speakable("😀😀", never)
print(json.dumps({"star": a, "emoji": b}))
`, {});
    expect(r.star).toEqual([[], "", ""]); // a scene break is silence, not a failed chapter
    expect(r.emoji).toEqual([[], "", "😀 dropped"]);
  });

  it("reports what changed, in the notice's order", () => {
    const notice = (text: string) =>
      guard(`
def fixed(value):
    return ["p"], value
pieces, spoken, rewritten = speakable(data["text"], fixed)
print(json.dumps({"rewritten": rewritten}))
`, { text }).rewritten;
    expect(notice("−5 °C.")).toBe("°C/°F spelled out, − → -");
    expect(notice("25°C, ½ kg")).toBe("°C/°F spelled out, ½→pola");
    expect(notice("😀 ауто")).toBe("😀 dropped");
    expect(notice("ﬁlm је добар.")).toBe("ﬁ→fi");
    expect(notice("2×3")).toBe("×→puta");
    expect(notice("25 km²")).toBe("²→na kvadrat");
    expect(notice("књизи¹")).toBe("¹ dropped");
    expect(notice("књизи² и ³")).toBe("² dropped, ³ dropped");
    expect(notice("10⁴")).toBe("⁴→na 4");
    expect(notice("10⁻³")).toBe("⁻→na minus, ³→3");
    expect(notice("мол⁻¹")).toBe("⁻→na minus, ¹→1");
    expect(notice("sin²x")).toBe("²→na kvadrat");
    expect(notice("cos²α")).toBe("²→na kvadrat");
    // Two runs share a key and both speak, merged by code point, equal keys in occurrence order
    expect(notice("књизи² је м²")).toBe("² dropped, ²→na kvadrat");
    expect(notice("м² је књизи²")).toBe("²→na kvadrat, ² dropped");
    expect(notice("Cl⁻ и 10⁻³")).toBe("⁻→minus, ⁻→na minus, ³→3");
    expect(notice("10⁻³ и Cl⁻")).toBe("⁻→na minus, ³→3, ⁻→minus");
    // The same change twice is said once, as every other change is
    expect(notice("м² и км²")).toBe("²→na kvadrat");
    expect(notice("¹ и ¹")).toBe("¹ dropped");
    expect(notice("(²")).toBe("² dropped");
    expect(notice("ку\u00adћа")).toBe("SOFT HYPHEN dropped"); // a character that does not print is named
    expect(notice("ку\u00ad\nћа")).toBe("SOFT HYPHEN dropped"); // the join is named too
    expect(notice("ку\u00ad\r\nћа")).toBe("SOFT HYPHEN dropped"); // the CRLF join names the hyphen, like the LF one
    expect(notice("ку\u00ad ћа")).toBe("SOFT HYPHEN dropped"); // the space join names it as well
    expect(notice("5⁼3")).toBe("⁼→jednako");
    expect(notice("1½ kg")).toBe("½→i po");
    expect(notice("2 ¼ шоље")).toBe("¼→i jedna četvrtina");
    // The same character with different words is two changes, in occurrence order
    expect(notice("½ л и 1½ л")).toBe("½→pola, ½→i po");
    expect(notice("1½ л и ½ л")).toBe("½→i po, ½→pola");
    expect(notice("½ л и ½ л")).toBe("½→pola"); // the same change twice is still said once
    expect(notice("ⅷ")).toBe("ⅷ→VIII");
    expect(notice("⑴")).toBe("⑴→(1)");
    expect(notice("ↀ")).toBe("ↀ dropped");
    expect(notice("٣ ٥")).toBe("٣→3, ٥→5");
    expect(notice("donʼt")).toBe("ʼ→'");
    expect(notice("dʹ ʺ ˊ ˆ ˇ")).toBe("ʹ dropped, ʺ dropped, ˆ dropped, ˇ dropped, ˊ dropped");
    expect(notice("Ǳив")).toBe("Ǳ→Dž");
    expect(notice("STRAẞE")).toBe("ẞ→SS");
    // The one letter that maps by its neighbours: both of its forms are said, in occurrence order
    expect(notice("STRAẞE i Straẞe")).toBe("ẞ→SS, ẞ→ss");
    expect(notice("Straẞe i STRAẞE")).toBe("ẞ→ss, ẞ→SS");
    expect(notice("STRAẞE i STRAẞE")).toBe("ẞ→SS"); // the same change twice is still said once
    expect(notice("10¹")).toBe("¹→na 1");
    expect(notice("5−3")).toBe("− → minus");
    expect(notice("−5 − 3")).toBe("− → - and minus"); // both uses, the hyphen first
    expect(notice("Нешта чисто.")).toBe("");
  });

  it("fails naming the first sentence that still cannot be spoken, as written", () => {
    const r = guard(`
def never(value):
    raise ValueError("Unhandled eSpeak phone 'ç'")
try:
    speakable(data["text"], never)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"named": type(exc).__name__, "message": str(exc), "sentence": exc.sentence,
                      "position": exc.position, "total": exc.total, "reason": exc.reason, "more": exc.more,
                      "notice": exc.notice}))
`, { text: "Høns. Çalu. Zèbre." });
    expect(r.named).toBe("Unspeakable");
    // The chunk's rewrite is named in the message too: "Høns" reached the voice as "Hons"
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 3: “Høns.” (ValueError: Unhandled eSpeak phone 'ç'); 2 more sentences in this chunk fail too; the chunk was rewritten: Ç→C, è→e, ø→o",
    );
    expect(r.sentence).toBe("Høns."); // as written — the reader has to find it in the book
    expect(r.position).toBe(1);
    expect(r.total).toBe(3);
    expect(r.reason).toBe("ValueError: Unhandled eSpeak phone 'ç'");
    expect(r.more).toBe(2);
    expect(r.notice).toBe("Ç→C, è→e, ø→o");
  });

  it("counts the other failures: two failing of three name the first with more 1", () => {
    const r = guard(`
def partly(value):
    if "C" in value or "Z" in value:
        raise ValueError("Unhandled eSpeak phone 'ç'")
    return ["p"], value
try:
    speakable(data["text"], partly)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc), "position": exc.position, "more": exc.more}))
`, { text: "Høns. Çalu. Zèbre." });
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 2 of 3: “Çalu.” (ValueError: Unhandled eSpeak phone 'ç'); 1 more sentence in this chunk fails too; the chunk was rewritten: Ç→C, è→e, ø→o",
    );
    expect(r.position).toBe(2);
    expect(r.more).toBe(1);
  });

  it("names the whole chunk when no single sentence reproduces the failure", () => {
    // The fake reads each sentence and refuses only the chunk as a whole: no sentence has more
    // than ten characters, the chunk has twelve
    const r = guard(`
def paradox(value):
    if len(value) > 10:
        raise RuntimeError("espeak refused the whole chunk")
    return ["p"], value
try:
    speakable(data["text"], paradox)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc)}))
`, { text: "Prva. Druga." });
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 1: “Prva. Druga.” (RuntimeError: espeak refused the whole chunk)",
    );
  });

  it("carries the chunk's rewrite notice, and the message says so", () => {
    const r = guard(`
def refuses_pola_or_drugo(value):
    if "pola" in value or "Друго" in value:
        raise ValueError("Unhandled eSpeak phone 'ç'")
    return ["p"], value
try:
    speakable(data["text"], refuses_pola_or_drugo)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc), "notice": exc.notice}))
`, { text: "Прво. ½ л. Друго." });
    expect(r.notice).toBe("½→pola");
    // The rewrite clause comes last, after the count of the other failures
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 2: “Прво. pola л.” (ValueError: Unhandled eSpeak phone 'ç'); 1 more sentence in this chunk fails too; the chunk was rewritten: ½→pola",
    );
  });

  it("carries an empty notice when the rewrite changed nothing", () => {
    const r = guard(`
def paradox(value):
    if len(value) > 10:
        raise RuntimeError("espeak refused the whole chunk")
    return ["p"], value
try:
    speakable(data["text"], paradox)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"message": str(exc), "notice": exc.notice}))
`, { text: "Prva. Druga." });
    expect(r.notice).toBe("");
    expect(r.message).toBe(
      "the Serbian voice cannot speak sentence 1 of 1: “Prva. Druga.” (RuntimeError: espeak refused the whole chunk)",
    );
  });

  it("names a sentence as written only where the rewrite left every sentence alone", () => {
    // read refuses any value containing the substring (as it stands in the chunk); equal counts
    // with rewritten sentences must not name the page's sentence
    const failure = (text: string, refused: string) =>
      guard(`
def selectively(value):
    if ${JSON.stringify(refused)} in value:
        raise ValueError("Unhandled eSpeak phone 'ç'")
    return ["p"], value
try:
    speakable(data["text"], selectively)
    print(json.dumps({}))
except RuntimeError as exc:
    print(json.dumps({"sentence": exc.sentence, "position": exc.position, "total": exc.total, "more": exc.more}))
`, { text });
    const r = failure("Прво. ½ л. Ставка ⒈ Друго.", "pola");
    expect(r.sentence).toBe("Прво. pola л."); // the guarded sentence: "Прво." holds neither ½ nor л
    expect([r.position, r.total, r.more]).toEqual([1, 3, 0]);
    expect(failure("Прво. ½ л. Ставка ⒈ Друго.", "Друго").sentence).toBe("Друго."); // guarded too
    expect(failure("Прво. Друго. Треће.", "Друго").sentence).toBe("Друго."); // unchanged: as written
  });
});

describe("text_guard.split_sentences", () => {
  it("cuts after the terminator; the space after it belongs to the next sentence", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("Прва. Друга! Трећа? Четврта")).toEqual(["Прва.", " Друга!", " Трећа?", " Четврта"]);
    expect(split("Prva rečenica. Druga rečenica!")).toEqual(["Prva rečenica.", " Druga rečenica!"]);
  });

  it("runs a full stop on after a number or an abbreviation, and never splits 3.14", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("1876. године. Затим")).toEqual(["1876. године.", " Затим"]);
    expect(split("нпр. ово. Оно.")).toEqual(["нпр. ово.", " Оно."]);
    expect(split("3.14")).toEqual(["3.14"]);
    expect(split("стр. 10–12")).toEqual(["стр. 10–12"]);
    // A sentence may open with a digit, as an abbreviation may be followed by one; without a list of
    // abbreviations the two cannot be told apart, so the cut is not made and the count stays low
    expect(split("Он дође. 3 дана касније.")).toEqual(["Он дође. 3 дана касније."]);
  });

  it("keeps closing quotes and brackets with the terminator", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("„Не знам.“ Он")).toEqual(["„Не знам.“", " Он"]);
    expect(split("Не знам… Он")).toEqual(["Не знам…", " Он"]);
    expect(split("[Прво.] Друго.")).toEqual(["[Прво.]", " Друго."]); // a square bracket closes too
    expect(split("[Прво.} Друго.")).toEqual(["[Прво.}", " Друго."]); // a curly one as well
    // A terminator glued to what follows separates nothing
    expect(split("Не знам…Он иде.")).toEqual(["Не знам…Он иде."]);
  });

  it("gives [text] without a terminator or on punctuation only, and [] on whitespace only", () => {
    const split = (text: string) =>
      guard(`print(json.dumps({"out": split_sentences(data["text"])}))`, { text }).out;
    expect(split("Здраво свете")).toEqual(["Здраво свете"]);
    expect(split("   ")).toEqual([]);
    expect(split("—")).toEqual(["—"]);
    expect(split("...")).toEqual(["..."]);
  });
});
```

`packages/server/src/lib/sr-text-guard-g2p.test.ts`:

```ts
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { scriptPath } from "./paths.ts";

const python = `${env.CONDA_ENV_PATH}/python`;

// The vendored G2P needs espeakng-loader and num2words — the main environment's interpreter, the
// way sr-g2p.test.ts runs it. CI's test job points CONDA_ENV_PATH at a stub venv that has neither,
// so the cases skip there instead of failing at collection. No model weights are needed:
// SerbianG2P alone.
const g2pReady = spawnSync(python, ["-c", "import espeakng_loader, num2words"], { encoding: "utf-8" }).status === 0;
if (!g2pReady) {
  console.log("skipping the Serbian text-guard cases against the real phonemiser: the main Python environment (espeakng-loader, num2words) is not built");
}

interface HazardOutcome {
  refused: boolean;
  spokenAsWritten: string | null;
  phonesAsWritten: string | null;
  spoken: string | null;
  pieces: boolean;
  error: string | null;
}

// One interface for the whole program's output — the pieces are the phonemiser's phones string
// where read answered and [] where speakable returned silence.
interface GuardRun {
  refuses: Record<string, boolean>;
  pieces: Record<string, boolean>;
  spoken: Record<string, string>;
  notice: Record<string, string>;
  star: [string[], string, string, boolean];
  bothScripts: [[string, string, string], [string, string, string]];
  hazards: Record<string, HazardOutcome>;
  reference: Record<string, string>;
}

// One SerbianG2P for the whole file: the guard's read is exactly what the narrator's wraps —
// phonemes and the text the voice will speak, both from the vendored phonemiser.
function guard(input: { refusing: string[]; spokenCases: string[]; hazards: string[] }): GuardRun {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.prepare_serbian_tts_g2p import SerbianG2P
from sr_styletts2.text_guard import speakable
from sr_styletts2.timings import to_ipa
g2p = SerbianG2P()
calls = []
def read(value):
    calls.append(value)
    return g2p.phonemize_transcript(value, {}), g2p.spoken_text(value)

def refuses(value):
    try:
        read(value)
        return False
    except Exception:
        return True

data = json.load(sys.stdin)
out = {}
out["refuses"] = {text: refuses(text) for text in data["refusing"]}
out["pieces"] = {}
out["spoken"] = {}
out["notice"] = {}
for text in data["refusing"] + data["spokenCases"]:
    pieces, said, notice = speakable(text, read)
    out["pieces"][text] = bool(pieces)
    out["spoken"][text] = said
    out["notice"][text] = notice
before = len(calls)
out["star"] = list(speakable("* * *", read)) + [len(calls) == before]
# Both scripts through speakable — a corruption of clean text in the rewrite fails here.
out["bothScripts"] = [
    list(speakable("Књига је на столу.", read)),
    list(speakable("Knjiga je na stolu.", read)),
]
# The measured hazards: what the phonemiser does with the text as written — the text it speaks
# and its phones — and what the guard makes of it. The reference phones are the clean readings
# the as-written ones are judged against ("10" alone, the word alone, Div, Dživ, kuća, ku ća).
out["reference"] = {
    text: to_ipa(g2p.phonemize_transcript(text, {}))
    for text in ["10", "године", "Div", "Dživ", "kuća", "ku ća"]
}
out["hazards"] = {}
for text in data["hazards"]:
    entry = {"refused": refuses(text), "spokenAsWritten": None, "phonesAsWritten": None,
             "spoken": None, "pieces": False, "error": None}
    try:
        entry["spokenAsWritten"] = g2p.spoken_text(text)
        entry["phonesAsWritten"] = to_ipa(g2p.phonemize_transcript(text, {}))
    except Exception:
        pass
    try:
        pieces, said, notice = speakable(text, read)
        entry["spoken"] = said
        entry["pieces"] = bool(pieces)
    except Exception as exc:
        entry["error"] = f"{type(exc).__name__}: {exc}"
    out["hazards"][text] = entry
print(json.dumps(out))
`;
  const run = spawnSync(python, ["-c", program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as GuardRun;
}

describe.skipIf(!g2pReady)("text_guard against the real phonemiser", () => {
  // The describe body runs at collection even when the suite is skipped, so the python call is
  // guarded too — an empty record stands in where the environment is absent and no it() runs.
  const refusing = ["−5 °C.", "½ kg брашна", "¼ шоље", "⅓ литра", "±5 метара", "≈ 5", "a ≠ b", "ß", "5−3"];
  const spokenCases = ["25°C", "2×3", "10÷2", "1½ kg", "№5", "глава Ⅷ", "ﬁlm је добар.", "😀 ауто", "Краљиць"];
  const hazards = ["donʼt", "10⁻³", "٣ године", "Ǳив", "Na⁺", "ку\u00ad\nћа", "ку\u00ad ћа"];
  const r: GuardRun = g2pReady
    ? guard({ refusing, spokenCases, hazards })
    : {
        refuses: {},
        pieces: {},
        spoken: {},
        notice: {},
        star: [[], "", "", true],
        bothScripts: [["", "", ""], ["", "", ""]],
        hazards: {},
        reference: {},
      };

  it("is refused by the phonemiser as written, and speaks after the guard", () => {
    for (const text of refusing) {
      expect(r.refuses[text], text).toBe(true);
      expect(r.pieces[text], text).toBe(true);
    }
  });

  it("names what the guard changed, for each refused string", () => {
    expect(r.notice).toEqual({
      "−5 °C.": "°C/°F spelled out, − → -",
      "½ kg брашна": "½→pola",
      "¼ шоље": "¼→jedna četvrtina",
      "⅓ литра": "⅓→jedna trećina",
      "±5 метара": "±→plus minus",
      "≈ 5": "≈→približno",
      "a ≠ b": "≠→nije jednako",
      "ß": "ß→ss",
      "5−3": "− → minus",
      "25°C": "°C/°F spelled out",
      "2×3": "×→puta",
      "10÷2": "÷→podeljeno",
      "1½ kg": "½→i po",
      "№5": "№→broj",
      "глава Ⅷ": "Ⅷ→VIII",
      "ﬁlm је добар.": "ﬁ→fi",
      "😀 ауто": "😀 dropped",
      "Краљиць": "ь dropped",
    });
  });

  it("speaks the rewritten text the way a Serbian reader would", () => {
    expect(r.spoken).toEqual({
      "−5 °C.": "minus pet stepeni Celzijusa.",
      "½ kg брашна": "pola kg brašna",
      "¼ шоље": "jedna četvrtina šolje",
      "⅓ литра": "jedna trećina litra",
      "±5 метара": "plus minus pet metara",
      "≈ 5": "približno pet",
      "a ≠ b": "a nije jednako b",
      "ß": "ss",
      "5−3": "pet minus tri",
      "25°C": "dvadeset pet stepeni Celzijusa",
      "2×3": "dva puta tri",
      "10÷2": "deset podeljeno dva",
      "1½ kg": "jedan i po kg",
      "№5": "broj pet",
      "глава Ⅷ": "glava VIII",
      "ﬁlm је добар.": "film je dobar.",
      "😀 ауто": "auto",
      "Краљиць": "Kraljic", // no ь, no "meki znak"
    });
  });

  it("never reaches the phonemiser for a chunk without a letter or a digit", () => {
    expect(r.star).toEqual([[], "", "", true]);
  });

  it("still gives both Serbian scripts identical phonemes for a clean sentence", () => {
    const [cyrl, latn] = r.bothScripts;
    expect(cyrl[0], "the pieces").toEqual(latn[0]);
    expect(cyrl[0].length, "the pieces are not empty").toBeGreaterThan(0);
    expect(cyrl[2], "the Cyrillic notice").toBe("");
    expect(latn[2], "the Latin notice").toBe("");
  });

  it("fixes the measured hazards: refused, silent or letter-named as written, spoken after the guard", () => {
    const h = r.hazards;
    expect(h["donʼt"]?.refused, "the typographic apostrophe is refused as written").toBe(true);
    expect(h["donʼt"]?.spoken, "an apostrophe after the guard").toBe("don't");
    // The exponent is silent as written: the same spoken text and the same phones as "10" alone
    expect(h["10⁻³"]?.spokenAsWritten, "the exponent as written reads the number alone").toBe("deset⁻³");
    expect(h["10⁻³"]?.phonesAsWritten, "the exponent adds no phone as written").toBe(r.reference?.["10"]);
    expect(r.reference?.["10"], "the number alone, in phones").toBe("dˈɛsɛt");
    expect(h["10⁻³"]?.spoken, "a signed exponent after the guard").toBe("deset na minus tri");
    // The Arabic digit is silent as written: the same spoken text and the same phones as the word alone
    expect(h["٣ године"]?.spokenAsWritten, "the digit is silent as written").toBe("٣ godine");
    expect(h["٣ године"]?.phonesAsWritten, "the digit adds no phone as written").toBe(r.reference?.["године"]);
    expect(r.reference?.["године"], "године alone, in phones").toBe("ɡˈodɪnɛ");
    expect(h["٣ године"]?.spoken, "an Arabic digit after the guard").toBe("tri godine");
    // The digraph loses its ž as written: read "Div", not the letter names its form DZ gives
    expect(h["Ǳив"]?.spokenAsWritten, "the digraph as written is read Div").toBe("Ǳiv");
    expect(h["Ǳив"]?.phonesAsWritten, "the digraph loses its ž as written").toBe(r.reference?.["Div"]);
    expect(r.reference?.["Div"], "Div, in phones").toBe("dˈiv");
    expect(h["Ǳив"]?.phonesAsWritten, "and is not the letter names").not.toBe(r.reference?.["Dživ"]);
    expect(h["Ǳив"]?.spoken, "the Serbian digraph after the guard").toBe("Dživ");
    expect(h["Na⁺"]?.refused, "eSpeak reads the sign as written").toBe(false);
    expect(h["Na⁺"]?.spokenAsWritten, "the sign is read as written").toBe("Na⁺");
    expect(h["Na⁺"]?.spoken, "a sign word after the guard").toBe("Na plus");
    // The split word in both forms the page and the server produce: as written the soft hyphen is
    // a word of its own with the phones of "ku ća", and the guard joins either into the one word
    for (const form of ["ку\u00ad\nћа", "ку\u00ad ћа"]) {
      const split = h[form];
      expect(split?.spokenAsWritten, `${form}: two words as written`).toBe("ku\u00ad ća");
      expect(split?.phonesAsWritten, `${form}: two words as written, in phones`).toBe(r.reference?.["ku ća"]);
      expect(split?.phonesAsWritten, `${form}: and not the one word`).not.toBe(r.reference?.["kuća"]);
      expect(split?.spoken, `${form}: a split word after the guard`).toBe("kuća");
    }
    expect(r.reference?.["ku ća"], "ku ća, in phones").toBe("kˈu ʨˈa");
  });
});
```

- [ ] **Step 2: The package and the module**

`scripts/sr_styletts2/__init__.py`:

```python
"""The Serbian StyleTTS2 narrators: the model's release code vendored at a pinned revision, plus
Libratory's protective layer (text_guard) and duration-to-position module (timings). The narrator
that runs it is scripts/synthesize_sr_tts.py; see README.md for what was vendored and what changed."""
```

`scripts/sr_styletts2/text_guard.py`:

```python
"""The protective layer in front of the phonemiser — and the honest failure when it is not enough.

eSpeak's Serbian voice both reads what it should refuse (an emoji is named aloud, a ligature is
spelled as its Unicode name, a superscript becomes "two") and refuses what a reader could say
(`½`, `±`, `ß`, the typographic apostrophe ʼ — `ValueError: Unhandled eSpeak phone …`), and on
some things it is simply silent (٣, a lone №). So the rewrite runs on **every** chunk, not only
when a call raises: °C/°F are spelled out, fractions, exponents and the signs a Serbian reader
names aloud become their words, a typographic minus becomes the word or the hyphen, numbers
dressed as symbols and digits outside ASCII take their plain form, a word the typesetter split
at a line end with a soft hyphen is joined — a line end, or the single space the server's chunker
left in its place — a superscript run is read as the footnote marker,
the exponent or the furniture it is, letters outside the two Serbian alphabets map by sound or
spelling (or lose their marks), the two modifier letters that are apostrophes become ', and the
rest of the modifier letters are dropped — the voice reads them as their code point's digits or
refuses them. What is neither a letter the tables claim nor something the
voice already reads — emoji, pictographs, marks, format characters — is dropped. What changed is
reported as a notice; when a sentence still cannot be spoken, Unspeakable fails the chapter
naming it — as written where the rewrite left every sentence alone. Nothing is skipped silently.

rewrite_tokens says where every token of the protected text came from: the narrator aligns word
timings on those tokens — what the voice was given, word for word with the spoken text — and
folds their times back onto the page's own (`page_words` in timings.py), so a word the rules
inserted belongs to the token that carries it and a token the rules dropped whole counts for
nothing.

Standard library only, so it is testable with any python3. `read` is the narrator's callable:
value -> (phoneme pieces, the text the voice will speak).
"""

import re
import unicodedata

SERBIAN_CYRILLIC = set("абвгдђежзијклљмнњопрстћуфхцчџш")
# š must be here: a Serbian letter that stays as written, not one the mark-strip may shorten.
SERBIAN_LATIN = set("abcčćdđefghijklmnoprsštuvzž")
# Cyrillic letters outside the Serbian alphabet, by the sound a Serbian reader gives them — the
# soft sign ь joins the hard one ъ as nothing. An uppercase letter keeps its case on the first
# letter of its replacement.
CYRILLIC_BY_SOUND = {
    "й": "ј", "ы": "и", "э": "е", "ё": "јо", "ю": "ју", "я": "ја", "щ": "шт", "ъ": "", "ь": "",
    "є": "је", "і": "и", "ї": "ји", "ґ": "г", "ў": "у", "ѓ": "ђ", "ќ": "ћ", "ѣ": "е", "ѳ": "ф", "ѵ": "и",
}
# The two modifier letters that are apostrophes: U+02BC is what many fonts produce for '
# (donʼt) — the phonemiser refuses it as written — and U+02BB is the ʻokina (Hawaiʻi), which
# it does not refuse but reads as its code point's digits (donʻt → "d o n slovo dva be be t",
# measured), so both are mapped to '.
_MODIFIER_APOSTROPHE = {"ʼ": "'", "ʻ": "'"}
# Latin letters a Serbian page can pick up from a name or a quotation, by their nearest Serbian
# spelling. Both cases are spelled out, so case survives the mapping.
LATIN_BY_SPELLING = {
    "ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "ß": "ss", "æ": "ae", "Æ": "Ae",
    "œ": "oe", "Œ": "Oe", "ð": "d", "Ð": "D", "þ": "t", "Þ": "T", "ı": "i", "ŋ": "n", "Ŋ": "N",
    "ħ": "h", "Ħ": "H", "ǆ": "dž", "Ǆ": "Dž", "ǅ": "Dž", "ǉ": "lj", "Ǉ": "Lj", "ǈ": "Lj",
    "ǌ": "nj", "Ǌ": "Nj", "ǋ": "Nj",
    # Both digraph blocks — U+01C4–U+01C6 and the one Serbian and Croatian typography actually
    # uses, U+01F1–U+01F3. As written, unnormalised, the digraph loses its ž: eSpeak reads both
    # Ǳив and ǲив as "Div". NFKC takes U+01F1 to "DZ", which it reads as the letter names
    # "de ze", and U+01F2 to "Dz", which it reads ʥ — the table sends both to "Dž".
    "ǳ": "dž", "Ǳ": "Dž",
    # ẞ is not here: it doubles by its neighbours — SS in a word written in capitals, ss
    # otherwise — decided in _guarded where the text is at hand.
}
# °C / °F — and the single-codepoint signs — are spelled out; a lone ° stays, eSpeak reads it
# "stepen".
_DEGREES = re.compile(r"°\s*([CFcf])(?![A-Za-z0-9])|℃|℉")
_DEGREE_WORDS = {"c": "stepeni Celzijusa", "f": "stepeni Farenhajta"}
# What may stand between the halves of a word the typesetter split: spaces or tabs with at most
# one line end among them (a CRLF pair included), all optional — the server's chunker
# (lib/tts-chunks.ts) collapses every whitespace run of a paragraph to one space before the
# narrator reads a chunk, so the split word usually arrives as `ку\u00ad ћа`, a space where the
# line end was. A blank line is still no join: a paragraph break is not a split word.
_LINE_END = re.compile(r"[ \t]*(?:\r?\n[ \t]*)?")
# Vulgar fractions eSpeak refuses, by the words a Serbian reader says. ↉ has none: dropped.
_FRACTION_WORDS = {
    "½": "pola", "¼": "jedna četvrtina", "¾": "tri četvrtine", "⅓": "jedna trećina",
    "⅔": "dve trećine", "⅛": "jedna osmina", "⅜": "tri osmine", "⅝": "pet osmina",
    "⅞": "sedam osmina", "⅕": "jedna petina", "⅖": "dve petine", "⅗": "tri petine",
    "⅘": "četiri petine", "⅙": "jedna šestina", "⅚": "pet šestina", "⅐": "jedna sedmina",
    "⅑": "jedna devetina", "⅒": "jedna desetina",
}
_DROPPED_FRACTION = "↉"
_SUPERSCRIPT_WORDS = {"²": "na kvadrat", "³": "na kub"}
# The superscript digits' plain values. A run of them is a footnote marker after three or more
# letters (lib/normalizer.ts strips no superscript, so књига² reached the voice as "knjiga dva"
# and књига¹ as "knjiga jedan" — both measured; књизи² behaves the same), an exponent in a
# quantity — after a digit, after one or two letters (м², см², km²), after a closing bracket,
# directly before a letter, or when signed — and page furniture anywhere else, dropped.
_SUPERSCRIPT_VALUE = {ch: str(value) for value, ch in enumerate("⁰¹²³⁴⁵⁶⁷⁸⁹")}
_SUBSCRIPT_DIGITS = set("₀₁₂₃₄₅₆₇₈₉")
# Signs a Serbian reader names aloud — eSpeak refuses some (±, ≈, ≠, and a lone ⁻) and goes
# silent on №; ⁺ and ⁼ it reads correctly, but the old guard dropped all three.
_SIGN_WORDS = {
    "№": "broj", "§": "paragraf", "©": "autorska prava", "×": "puta", "÷": "podeljeno",
    "±": "plus minus", "≈": "približno", "≠": "nije jednako", "≤": "manje ili jednako",
    "≥": "veće ili jednako", "⁻": "minus", "⁺": "plus", "⁼": "jednako",
}
_SENTENCE_TERMINATOR = re.compile(r"[.!?…]+[\"'”’«»›“)}\]]*")
# The bullet is punctuation by category (Po), but the contract drops it: it is page furniture no
# reader says, like the symbols around it in the drop rule.
_DROPPED_PUNCTUATION = set("•")


class Unspeakable(RuntimeError):
    """A sentence the protective layer could not make speakable — the chapter's error names it.

    `notice` is the chunk's own rewrite description ("" when the rewrite changed nothing), so a
    reader holding the book can follow why the named sentence looks the way it does: the message
    says so when it is not empty — "…; the chunk was rewritten: ½→pola".
    """

    def __init__(self, sentence, position, total, reason, more=0, notice=""):
        self.sentence = sentence
        self.position = position
        self.total = total
        self.reason = reason
        self.more = more
        self.notice = notice
        message = f"the Serbian voice cannot speak sentence {position} of {total}: “{sentence}” ({reason})"
        if more:
            noun = "sentence" if more == 1 else "sentences"
            verb = "fails" if more == 1 else "fail"
            message += f"; {more} more {noun} in this chunk {verb} too"
        if notice:
            message += f"; the chunk was rewritten: {notice}"
        super().__init__(message)


def _needs_space(ch):
    """A neighbour the words must not glue to: anything but whitespace and punctuation."""
    return ch is not None and not ch.isspace() and not unicodedata.category(ch).startswith("P")


def _spaced(words, text, start, end):
    """The words standing one space from an original neighbour that is not space or punctuation."""
    prefix = " " if start > 0 and _needs_space(text[start - 1]) else ""
    suffix = " " if end < len(text) and _needs_space(text[end]) else ""
    return f"{prefix}{words}{suffix}"


def _neighbour(text, index, step):
    """The nearest non-space original character before (step -1) or after (step 1) index."""
    index += step
    while 0 <= index < len(text):
        ch = text[index]
        if not ch.isspace():
            return ch
        index += step
    return None


def _plain_number(ch):
    """The plain form of a number dressed as a symbol: circled ①→1, parenthesised ⑴→(1),
    full-stop ⒈→1., and the Roman-numeral characters as their capital letters (Ⅷ→VIII) — but a
    numeral character whose form is not Roman numerals only (ↀ does not decompose) has none:
    None, so it falls through to the drop rule instead of reaching the phonemiser as itself,
    which reads such characters as their code point's digits. None for every other symbol —
    ½ is a fraction the fraction table claims first, Ⓐ is dropped."""
    category = unicodedata.category(ch)
    if category == "Nl":
        plain = unicodedata.normalize("NFKC", ch).upper()
        return plain if plain and all(c in "IVXLCDM" for c in plain) else None
    if category == "No":
        plain = unicodedata.normalize("NFKC", ch)
        if plain and all(c in "0123456789()." for c in plain):
            return plain
    return None


def _resolve_letter(ch):
    """A letter's replacement: the apostrophes, then the tables; else its compatibility form
    without its marks, every resulting letter resolved again until it stops changing; None keeps
    the letter as written and leaves it to the phonemiser (Ω, 中文) — except a modifier letter
    (Lm), which the walk drops and names in the notice (ˊ dropped, ˆ dropped); only the two
    apostrophes among the modifier letters are mapped, first of all."""
    if ch in _MODIFIER_APOSTROPHE:
        return _MODIFIER_APOSTROPHE[ch]
    if ch in CYRILLIC_BY_SOUND:
        return CYRILLIC_BY_SOUND[ch]
    if ch in LATIN_BY_SPELLING:
        return LATIN_BY_SPELLING[ch]
    lower = ch.lower()
    if lower in CYRILLIC_BY_SOUND:
        mapped = CYRILLIC_BY_SOUND[lower]
        return mapped.capitalize() if ch.isupper() else mapped
    if lower in LATIN_BY_SPELLING:
        mapped = LATIN_BY_SPELLING[lower]
        # An uppercase letter whose lowercase is tabled but which is not itself a key keeps its
        # case, like the Cyrillic branch above.
        return mapped.capitalize() if ch.isupper() or ch.istitle() else mapped
    stripped = "".join(
        c for c in unicodedata.normalize("NFD", unicodedata.normalize("NFKC", ch))
        if unicodedata.category(c) != "Mn"
    )
    if stripped == ch:
        return None
    parts = []
    for c in stripped:
        if unicodedata.category(c)[0] == "L":
            mapped = _resolve_letter(c)
            parts.append(c if mapped is None else mapped)
        else:
            parts.append(c)
    return "".join(parts)


def _does_not_print(ch):
    """True for the characters a notice cannot show: controls, format, private use, unassigned,
    surrogates — and the marks, which print only on a base they have not got in a notice."""
    category = unicodedata.category(ch)
    return category[0] == "C" or category in ("Mn", "Mc", "Me")


def _notice_item(ch, replacement):
    """`X→Y`, or `X dropped` — with a character that does not print named instead of printed."""
    if replacement:
        return f"{ch}→{replacement}"
    if _does_not_print(ch):
        name = unicodedata.name(ch, f"U+{ord(ch):04X}")
        return f"{name} dropped"
    return f"{ch} dropped"


def _guarded(text):
    """(the protected tokens with the written tokens each was made from, the notice's report).

    The contract's rules, in this order. Every rule emits through the local `emit`, which
    records beside the text the written tokens (`text.split()` numbering) the emitted characters
    came from — so a word the rules insert belongs to the token that carries its mark.
    """
    text = unicodedata.normalize("NFC", text)
    # text.split()'s token index per character position, None on whitespace — precomputed once.
    owner_of = []
    token = -1
    at_space = True
    for ch in text:
        if ch.isspace():
            owner_of.append(None)
            at_space = True
        else:
            if at_space:
                token += 1
                at_space = False
            owner_of.append(token)
    out = []  # the pieces of the protected text
    owners = []  # per piece: the written tokens its characters came from, None when it has none

    def emit(value, start, end):
        """Append value; its owners are every distinct written token with a character in the
        range — the degree rule spans two tokens in "25 ° C", and both then own its words."""
        out.append(value)
        found = sorted({o for o in owner_of[start:end] if o is not None})
        owners.append(found if found else None)

    # The notice's items in occurrence order, each with its sort key — the code point of the
    # character or run that caused it. `reported` keeps every other change reporting once, the
    # first occurrence winning; a superscript run reports every time, so two runs sharing a key
    # both speak (књизи² је м² names the dropped marker and the square).
    occurrences = []
    reported = set()

    def report(key, item):
        if key not in reported:
            reported.add(key)
            occurrences.append((ord(key[0]), item))

    spelled = False  # a °C/°F sign was spelled out — reported first, by name
    minus_uses = set()  # how − was rewritten — "-" and/or "minus"; both are kept and reported
    i = 0
    while i < len(text):
        ch = text[i]
        degree = _DEGREES.match(text, i) if ch in "°℃℉" else None
        if degree:
            letter = degree.group(1) or ("f" if degree.group(0) == "℉" else "c")
            words = _DEGREE_WORDS[letter.lower()]
            emit(_spaced(words, text, degree.start(), degree.end()), degree.start(), degree.end())
            spelled = True
            i = degree.end()
            continue
        if ch == "\u00ad":
            # A soft hyphen a letter precedes and whitespace (with at most one line end) follows is
            # where the typesetter split a word — cleanText (lib/extracted-text.ts) rejoins the
            # soft and ASCII hyphens for extracted prose, but a chapter's custom text and the
            # raw-text fallback reach the narrator without it, and the chunker has by then
            # collapsed the line end to one space, so the halves would reach the voice as two
            # words ("ku ća", measured). The hyphen and that whitespace go together and emit
            # nothing; a blank line after it is a paragraph break, not a split word.
            tail = _LINE_END.match(text, i + 1)
            if (
                i > 0
                and text[i - 1].isalpha()
                and tail.end() < len(text)
                and text[tail.end()].isalpha()
            ):
                report(ch, _notice_item(ch, ""))
                i = tail.end()
                continue
            report(ch, _notice_item(ch, ""))
            i += 1
            continue
        if ch == "−":
            before = _neighbour(text, i, -1)
            after = _neighbour(text, i, 1)
            if before is not None and before.isdecimal() and after is not None and after.isdecimal():
                emit(_spaced("minus", text, i, i + 1), i, i + 1)
                minus_uses.add("minus")
            else:
                emit("-", i, i + 1)
                minus_uses.add("-")
            i += 1
            continue
        if ch in _FRACTION_WORDS or ch == _DROPPED_FRACTION:
            if ch == _DROPPED_FRACTION:
                report(ch, _notice_item(ch, ""))
            else:
                whole = _neighbour(text, i, -1)
                words = _FRACTION_WORDS[ch]
                if whole is not None and whole.isdecimal():
                    # Half a unit after a whole number is "po", not "pola"; "i" connects them.
                    words = "i po" if ch == "½" else f"i {words}"
                emit(_spaced(words, text, i, i + 1), i, i + 1)
                # The key carries the words, not just the character: "½ л и 1½ л" is two changes
                # (½→pola, ½→i po), while the same change twice is still said once. Sorting stays
                # by the character — the key's first code point is the fraction's own.
                report(ch + words, _notice_item(ch, words))
            i += 1
            continue
        if ch in _SUPERSCRIPT_VALUE or (
            ch == "⁻" and i + 1 < len(text) and text[i + 1] in _SUPERSCRIPT_VALUE
        ):
            # A run of superscript digits, signed by ⁻ when one stands directly before it. It is
            # an exponent in a quantity — after a digit (2024² is read as one too, a reading the
            # rule cannot check against a footnote on the number), after one or two letters
            # (м², см², km²), after a closing bracket, directly before a letter (sin²x), or when
            # signed. After three or more letters with nothing lettered after it, a footnote
            # marker; anywhere else page furniture. All measured (see _SUPERSCRIPT_VALUE above).
            start = i
            first = i + 1 if ch == "⁻" else i
            end = first
            while end < len(text) and text[end] in _SUPERSCRIPT_VALUE:
                end += 1
            letters = 0
            j = start - 1
            while j >= 0 and unicodedata.category(text[j])[0] == "L":
                letters += 1
                j -= 1
            before = text[start - 1] if start > 0 else None
            after = text[end] if end < len(text) else None
            # A signed run is never a footnote marker, and neither is a run a letter follows
            # directly — sin²x is a square ("мол na minus 1", "sin na kvadrat x", measured).
            if (
                ch == "⁻"
                or after is not None and after.isalpha()
                or before is not None and (
                    before.isdecimal()
                    or (before.isalpha() and letters < 3)
                    or before in ")]}"
                )
            ):
                digits = text[first:end]
                values = "".join(_SUPERSCRIPT_VALUE[d] for d in digits)
                if ch == "⁻":
                    # One item for the run, the sign's words first: "⁻→na minus, ³→3".
                    words = f"na minus {values}"
                    occurrences.append((ord(ch), ", ".join(
                        [_notice_item(ch, "na minus")]
                        + [_notice_item(d, _SUPERSCRIPT_VALUE[d]) for d in digits]
                    )))
                else:
                    words = _SUPERSCRIPT_WORDS.get(digits, f"na {values}")
                    occurrences.append(
                        (ord(digits[0]), ", ".join(_notice_item(d, words) for d in digits)))
                # _spaced would glue the words to a closing bracket; the exponent is its own
                # quantity — "(x+1) na kvadrat", not "(x+1)na kvadrat".
                prefix = " " if start > 0 and not text[start - 1].isspace() else ""
                suffix = " " if end < len(text) and _needs_space(text[end]) else ""
                emit(f"{prefix}{words}{suffix}", start, end)
                i = end
                continue
            # A footnote marker or page furniture: dropped and named, one item for the run.
            occurrences.append((ord(text[start]), ", ".join(
                _notice_item(c, "") for c in text[start:end])))
            i = end
            continue
        if ch in _SUBSCRIPT_DIGITS:
            plain = unicodedata.normalize("NFKC", ch)
            emit(plain, i, i + 1)
            report(ch, _notice_item(ch, plain))
            i += 1
            continue
        plain = _plain_number(ch)
        if plain is not None:
            emit(plain, i, i + 1)
            report(ch, _notice_item(ch, plain))
            i += 1
            continue
        if unicodedata.category(ch) == "Nd" and ch not in "0123456789":
            # A digit outside ASCII: the phonemiser is silent on every one of them (٣, ٥, ५, ５,
            # ๑ all measured — the number just vanishes), so it becomes its value.
            plain = str(unicodedata.decimal(ch))
            emit(plain, i, i + 1)
            report(ch, _notice_item(ch, plain))
            i += 1
            continue
        if ch in _SIGN_WORDS:
            emit(_spaced(_SIGN_WORDS[ch], text, i, i + 1), i, i + 1)
            report(ch, _notice_item(ch, _SIGN_WORDS[ch]))
            i += 1
            continue
        if ch.lower() in SERBIAN_CYRILLIC or ch.lower() in SERBIAN_LATIN:
            emit(ch, i, i + 1)  # Serbian letters of both scripts stay (ѕ reaches _resolve_letter
            i += 1              # and stays there too — the phonemiser voices it as its own dz phone)
            continue
        if unicodedata.category(ch)[0] == "L":
            if ch == "ẞ":
                # ß never begins a word, so a capital ẞ appears only in a word written in
                # capitals, where the letter doubles: SS between capitals, ss otherwise.
                mapped = "SS" if i > 0 and text[i - 1].isupper() else "ss"
            else:
                mapped = _resolve_letter(ch)
            if mapped is None:
                if unicodedata.category(ch) == "Lm":
                    # A modifier letter no table claims: the phonemiser reads it as its code
                    # point's digits (ʹ ʺ ˆ measured) or refuses it outright (ʼ did, and the
                    # IPA marks ˈ ˌ ː) — dropped, like the marks it sits beside.
                    report(ch, _notice_item(ch, ""))
                else:
                    emit(ch, i, i + 1)  # a letter no table claims after the strip: phonemiser decides
            else:
                emit(mapped, i, i + 1)
                # The key carries the mapping, not just the letter: ẞ is one character with two
                # answers, and a notice keyed by the character alone kept only the first of them.
                # Every other letter maps one way, so its key is what it was. The sort stays by
                # the character — the key's first code point is the letter's own.
                report(ch + mapped, _notice_item(ch, mapped))
            i += 1
            continue
        category = unicodedata.category(ch)
        if ch in _DROPPED_PUNCTUATION:
            report(ch, _notice_item(ch, ""))
            i += 1
            continue
        if category[0] in ("P", "Z") or category in ("Sc", "Nd") or ch in ("+", "=", "°") or ch.isspace():
            emit(ch, i, i + 1)  # the model's number normaliser and eSpeak's prosody read these
            i += 1
            continue
        report(ch, _notice_item(ch, ""))  # dropped: named in the notice, gone from the text
        i += 1
    # Walk the pieces and their owners together: whitespace runs collapse to one space with none
    # at either end — the same result the regex gave — and the characters cut into tokens at the
    # spaces, each token's sources the sorted indexes of the written tokens it was made from.
    tokens = []
    chars = None
    sources = None
    for value, piece_owners in zip(out, owners):
        for c in value:
            if c.isspace():
                if chars is not None:
                    tokens.append(("".join(chars), sorted(set(sources))))
                    chars = sources = None
            else:
                if chars is None:
                    chars, sources = [], []
                chars.append(c)
                if piece_owners is not None:
                    sources.extend(piece_owners)
    if chars is not None:
        tokens.append(("".join(chars), sorted(set(sources))))
    return tokens, (spelled, occurrences, minus_uses)


def _notice(spelled, occurrences, minus_uses):
    """The notice speakable reports: the degree words first, every other change once by code
    point — equal keys in occurrence order, so two superscript runs sharing one both speak when
    they changed differently (књизи² је м²) and the same change is still said once (м² и км²) —
    and the minus by name last, "" when protect changed no character. Both uses of − are kept,
    the hyphen first ("− → - and minus"); a superscript run reports as one item, so a signed
    exponent names its sign before its digits."""
    items = []
    if spelled:
        items.append("°C/°F spelled out")
    for _, item in sorted(occurrences, key=lambda pair: pair[0]):
        if item not in items:
            items.append(item)
    if minus_uses:
        items.append("− → " + " and ".join(use for use in ("-", "minus") if use in minus_uses))
    return ", ".join(items)


def protect(text):
    """The text rewritten into what the voice reads correctly — unchanged when it already could.

    NFC first, then the contract's rules: degrees, the typographic minus, fractions, superscripts
    and subscripts, numbers dressed as symbols, signs that are a word, letters, a word the
    typesetter split across a line end — or the space the chunker left — with a soft hyphen is
    joined, the characters the number normaliser reads — and everything else dropped. Whitespace
    runs become one space, with none at either end.
    """
    return " ".join(token for token, _ in _guarded(text)[0])


def rewrite_tokens(text):
    """The tokens of protect(text), each with the indexes — as text.split() numbers them — of
    the written tokens whose characters it was made from, including characters the rules
    inserted on their behalf ("stepeni Celzijusa" belongs to the token carrying °C, "i po" to
    the one carrying ½). A token made from two written tokens lists both; a written token
    dropped whole (an emoji, a lone soft sign) appears in no list. The narrator aligns word
    timings on these tokens — what the voice was given, word for word with the spoken text —
    and folds their times back onto the page's own.
    """
    return _guarded(text)[0]


def split_sentences(text):
    """The text's sentences, so a failure can name one; [] for text without words.

    A terminator (`.!?…`, with any closing quotes or brackets after it) ends a sentence only
    where a space follows it or the text ends, and where the first character after it is neither a
    lower-case letter nor a digit: a full stop after an abbreviation or a number runs on, 3.14
    never splits, and a count that comes out low names a passage the reader can still find — a
    count that comes out high names a fragment. The space after a terminator belongs to the
    sentence that follows it.
    """
    sentences = []
    start = 0
    for match in _SENTENCE_TERMINATOR.finditer(text):
        rest = text[match.end():]
        if rest and (not rest[0].isspace() or rest.lstrip()[:1].islower() or rest.lstrip()[:1].isdigit()):
            continue
        if match.end() > start:
            sentences.append(text[start:match.end()])
            start = match.end()
    if start < len(text):
        sentences.append(text[start:])
    sentences = [sentence for sentence in sentences if sentence.strip()]
    if sentences:
        return sentences
    return [text] if text.strip() else []


def speakable(text, read):
    """(phoneme pieces, text the voice will speak, description of the rewrite) for one chunk.

    The chunk is rewritten by protect on every call — eSpeak reads what it should refuse, so
    waiting for a failure would never rewrite. A chunk with neither letter nor digit is silence:
    read is not called and the pieces are empty. If read raises for the whole chunk, the guarded
    text is split into sentences and each is read on its own; the first one that still fails is
    named — as written where the rewrite left every sentence alone (equal counts alone lie:
    "Прво. ½ л." splits three and three, but the guarded first sentence holds "pola") — else as
    the guard made it. Unspeakable is what the chapter fails with.
    """
    tokens, (spelled, occurrences, minus_uses) = _guarded(text)
    guarded = " ".join(token for token, _ in tokens)
    rewritten = _notice(spelled, occurrences, minus_uses)
    if not any(ch.isdigit() or unicodedata.category(ch)[0] == "L" for ch in guarded):
        return [], "", rewritten
    try:
        pieces, spoken = read(guarded)
        return pieces, spoken, rewritten
    except Exception as whole:
        sentences = split_sentences(guarded)
        written = split_sentences(text)
        failures = []
        for position, sentence in enumerate(sentences, start=1):
            try:
                read(sentence)
            except Exception as exc:
                failures.append((position, f"{type(exc).__name__}: {exc}"))
        if failures:
            position, reason = failures[0]
            sentence = sentences[position - 1]
            if len(written) == len(sentences) and all(
                protect(written_one) == " ".join(sentences[index].split())
                for index, written_one in enumerate(written)
            ):
                # The rewrite left every sentence as it stands: name the one as written, so the
                # reader finds it in the book. Equal counts alone are not enough — "Прво. ½ л."
                # splits three and three, but the guarded first sentence holds "pola", which
                # "Прво." does not.
                sentence = written[position - 1]
            raise Unspeakable(sentence.strip(), position, len(sentences), reason, more=len(failures) - 1, notice=rewritten) from whole
        # The whole chunk failed but no sentence does on its own — name the chunk itself.
        raise Unspeakable((text if text.strip() else guarded).strip(), 1, 1, f"{type(whole).__name__}: {whole}", notice=rewritten) from whole
```

- [ ] **Step 3: Run them, then the repo's checks**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-text-guard.test.ts src/lib/sr-text-guard-g2p.test.ts
pnpm lint
pnpm typecheck
```

Expected: every case passing and none skipped on a machine with the main Python environment; lint
`0 errors`; typecheck exit 0.

---

### Task 3: Durations to positions — `timings.py`

**Corrected after review, 2026-12-25.** `timed_pieces` refuses a piece whose tokens and durations
differ in length, or that has no frames or no samples: `zip` stopped at the shorter list and every
phoneme after it took its neighbour's time while every word still matched by sound. The tests now
pin that, the transliteration in `key_text` (the stub used to return its argument, so the case
could not fail) and the whole-chunk measurement. The code below is the corrected one.

**Extended in the narrator's fix wave, 2026-12-25.** The narrator aligns its words on the chunk's
*rewritten* tokens — the text the voice was given — and `page_words(tokens, rewritten, words)`
folds their times back onto the page's own tokens: a written token that two rewritten tokens came
from takes the time from the first's start to the last's end, a token the rewrite dropped takes
none, and the second half of a word the rewrite joined takes the whole word's. The code below
carries it.

**The final review of the whole feature touched one comment here, 2026-12-25.** The same-span
branch of `page_words` is reached by the second of two written tokens that one rewritten word
was made from, and there are two ways that happens: the halves of a word the typesetter split
(which the server's chunker delivers with a space where the line end was — Task 2's fourth
correction), or the two tokens of a degree sign. The comment says so, and the case that models
`["ку\u00ad", "ћа"]` names the form the server delivers. The code below carries it.

StyleTTS2 predicts one duration (in frames) per phoneme token and builds the audio from them —
600 samples per frame, no drift over a sentence. `timings.py` turns what the renderer answers
about each piece into the `(phoneme, start sample, end sample)` triples
`scripts/phoneme_words.py` aligns words against. Standard library only.

**Files:**
- Create: `scripts/sr_styletts2/timings.py`
- Test: `packages/server/src/lib/sr-timings.test.ts` (new)

**Interfaces:**
- Consumes: nothing but the standard library.
- Produces (later tasks): `Piece = namedtuple("Piece", "tokens durations samples start")` — what
  `serbian_tts.render` builds; `timed_pieces(pieces) -> [(phoneme, start_sample, end_sample)]` —
  what the narrator feeds `chunk_words`; `to_ipa(phonemes)`; `key_text(tokens, latinize)`;
  `SAMPLES_PER_FRAME = 600`; `page_words(tokens, rewritten, words)` — the fold onto the page's
  own tokens, added in the narrator's fix wave.

- [ ] **Step 1: Write the failing test**

Create `packages/server/src/lib/sr-timings.test.ts`:

```ts
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { scriptPath } from "./paths.ts";

// timings.py is standard library only, so the system python3 runs it. key_text gets a stub
// transliteration here (one that changes its argument, or the case could not fail) — the real
// latinize() needs espeakng_loader and is asserted in sr-g2p.test.ts, which runs the main
// environment's interpreter.
function timings(): Record<string, unknown> {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.timings import Piece, page_words, timed_pieces, to_ipa, key_text
def word(start, end):
    return {"text": "x", "after": " ", "startMs": start, "endMs": end}


def page_words_fails():
    try:
        page_words(["a", "b"], [("a", [0]), ("b", [1])], [word(0, 1)])
    except Exception as exc:
        return f"{type(exc).__name__}: {exc}"
    return "no error"


first = Piece(tokens=["<bos>", "k", "ɲ", "<eos>"], durations=[2, 3, 4, 5], samples=14 * 600, start=0)
second = Piece(tokens=["<bos>", "i", "ɡ", "<eos>"], durations=[2, 2, 2, 2], samples=8 * 600, start=14 * 600 + 4800)
drift = Piece(tokens=["<bos>", "a", "<eos>"], durations=[2, 3, 5], samples=10 * 300, start=0)
sloppy = Piece(tokens=["<bos>", "a", "<eos>"], durations=[4, 4, 4], samples=12 * 601, start=14 * 600 + 4800)
over = Piece(tokens=["<bos>", "a", "<eos>"], durations=[4, 4, 4], samples=12 * 601 + 1, start=0)
ragged = Piece(tokens=["<bos>", "a", "b", "c", "<eos>"], durations=[2, 3, 4, 5], samples=14 * 600, start=14 * 600 + 4800)
silent = Piece(tokens=["<bos>", "a", "<eos>"], durations=[0, 0, 0], samples=0, start=0)
print(json.dumps({
    "timed": timed_pieces([first, second]),
    "mixed": timed_pieces([first, sloppy]),
    "key": key_text(["Prva", "druga"], str.lower),
    "ipa": to_ipa("\\ue000j\\ue001"),
    "empty": timed_pieces([drift]),
    "over": timed_pieces([over]),
    "ragged": timed_pieces([first, ragged]),
    "silent": timed_pieces([first, silent]),
    "nothing": timed_pieces([]),
    "page": page_words(
        ["Imao", "je", "1½", "kg", "šećera."],
        [("Imao", [0]), ("je", [1]), ("1", [2]), ("i", [2]), ("po", [2]), ("kg", [3]), ("šećera.", [4])],
        [word(0, 100), word(200, 250), word(350, 400), word(450, 500), word(550, 750), word(850, 950), word(1050, 1200)],
    ),
    "dropped": page_words(
        ["Реч", "ь", "и", "ß."],
        [("Реч", [0]), ("и", [2]), ("ss.", [3])],
        [word(0, 500), word(600, 700), word(800, 1500)],
    ),
    "joined": page_words(["ку\u00ad", "ћа"], [("кућа", [0, 1])], [word(0, 900)]),
    "unplaced": page_words(["a", "—", "b"], [("a", [0]), ("na", [1]), ("b", [2])], [word(0, 300), word(300, 300), word(400, 900)]),
    "mismatch": str(page_words_fails()),
}))
`;
  const run = spawnSync("python3", ["-c", program], { encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

describe("timings.timed_pieces", () => {
  const r = timings();

  it("places every phoneme token at its frames' samples, over the pause between pieces", () => {
    // per_frame = (8400 + 4800) / (14 + 8) = 600 exactly. <bos>/<eos> take frames but no entry.
    expect(r.timed).toEqual([
      ["k", 1200, 3000],
      ["ɲ", 3000, 5400],
      ["i", 14400, 15600],
      ["ɡ", 15600, 16800],
    ]);
  });

  it("decodes the model's private-use phone codes to IPA", () => {
    expect(r.ipa).toBe("aːjoʊ");
  });

  it("measures the frame across the whole chunk, and accepts one a sample off", () => {
    // (8400 + 7212) samples over 26 frames is 600.46: measured per piece, k would start at 1200
    expect(r.mixed).toEqual([
      ["k", 1201, 3002],
      ["ɲ", 3002, 5404],
      ["a", 15602, 18004],
    ]);
  });

  it("gives no timings when the durations do not describe the audio", () => {
    expect(r.empty).toEqual([]);
    expect(r.over).toEqual([]);
    expect(r.nothing).toEqual([]);
  });

  it("gives no timings when a piece's tokens and durations disagree, or it has no frames", () => {
    // zip would stop at the shorter list and every phoneme after it would take its neighbour's time
    expect(r.ragged).toEqual([]);
    expect(r.silent).toEqual([]);
  });

  it("transliterates each written token into the alignment key", () => {
    expect(r.key).toBe("prva druga");
  });
});

describe("timings.page_words", () => {
  const r = timings();

  it("gives each written token the time of every rewritten word made from it", () => {
    // "1½" was read as "jedan i po": its word runs from the first to the last of the three
    expect(r.page).toEqual([
      { text: "Imao", after: " ", startMs: 0, endMs: 100 },
      { text: "je", after: " ", startMs: 200, endMs: 250 },
      { text: "1½", after: " ", startMs: 350, endMs: 750 },
      { text: "kg", after: " ", startMs: 850, endMs: 950 },
      { text: "šećera.", after: "", startMs: 1050, endMs: 1200 },
    ]);
  });

  it("lets a token the rewrite dropped whole sit at the end of the one before, taking no time", () => {
    // ь reached no word — and counts against nothing, because the aligner never saw it
    expect(r.dropped).toEqual([
      { text: "Реч", after: " ", startMs: 0, endMs: 500 },
      { text: "ь", after: " ", startMs: 500, endMs: 500 },
      { text: "и", after: " ", startMs: 600, endMs: 700 },
      { text: "ß.", after: "", startMs: 800, endMs: 1500 },
    ]);
  });

  it("gives both halves of a word the rewrite joined the one word's time", () => {
    // The rewrite's join is no longer a line-end curiosity: the chunker collapses the line end to
    // one space, so "ку\u00ad ћа" — the form the server delivers — is one rewritten word made
    // from the page's two tokens, and each takes the whole of it
    expect(r.joined).toEqual([
      { text: "ку\u00ad", after: " ", startMs: 0, endMs: 900 },
      { text: "ћа", after: "", startMs: 0, endMs: 900 },
    ]);
  });

  it("keeps an unplaced rewritten word where the aligner put it", () => {
    expect(r.unplaced).toEqual([
      { text: "a", after: " ", startMs: 0, endMs: 300 },
      { text: "—", after: " ", startMs: 300, endMs: 300 },
      { text: "b", after: "", startMs: 400, endMs: 900 },
    ]);
  });

  it("refuses rewritten tokens and aligned words that do not line up", () => {
    expect(r.mismatch).toBe("ValueError: 2 rewritten tokens for 1 aligned words");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-timings.test.ts
```

Expected: fails with `ModuleNotFoundError` (the harness throws on non-zero exit) — `timings.py`
does not exist yet.

- [ ] **Step 3: Write `timings.py`**

Create `scripts/sr_styletts2/timings.py` with exactly:

```python
"""Sample positions for the model's per-phoneme durations — the bridge from acoustics to words.

StyleTTS2 predicts one duration (in frames) per phoneme token and builds the audio from them, so
the frames are the clock: 600 samples per frame, measured with no drift over a sentence in the
audition. timed_pieces turns what the renderer answered about each piece — its tokens, durations
and sample count — into the (phoneme, start sample, end sample) triples scripts/phoneme_words.py
aligns words against, and page_words carries the aligned words' times back onto the tokens the
page shows. Standard library only, so it is testable with any python3.
"""

from collections import namedtuple

SAMPLES_PER_FRAME = 600

# The phonemiser encodes three phones espeak spells as digraphs (aː, oʊ, l̩) into private-use code
# points the tokenizer was trained on (prepare_serbian_tts_g2p.py MULTI_PHONE_CODES). The word
# aligner keeps only alphabetic characters, and a private-use code point is none — so the codes are
# decoded back to their IPA, on the audio's tokens and on each word's own phonemes alike.
PUA_TO_IPA = {"\ue000": "aː", "\ue001": "oʊ", "\ue002": "l̩"}

# What the renderer answers about one piece: the phoneme tokens the audio was built from (<bos>
# first, <eos> last), one duration in frames per token, the samples the piece produced, and where
# the piece sits in the chunk's audio — the model's own 4800-sample pause between pieces is counted
# in `start`.
Piece = namedtuple("Piece", "tokens durations samples start")


def to_ipa(phonemes):
    return "".join(PUA_TO_IPA.get(c, c) for c in phonemes)


def key_text(tokens, latinize):
    """The chunk's written words, transliterated the way the phonemiser sees them.

    written_word_spans pairs written and spoken tokens by their letters, and Cyrillic Књига never
    equals Latin Knjiga: without this, every word of a Cyrillic chunk falls into one stretch with
    its time shared out evenly — and still passes the thresholds. The original tokens go back into
    the words before the timings are written; this is only the alignment key.
    """
    return " ".join(latinize(token) for token in tokens)


def page_words(tokens, rewritten, words):
    """The chunk's own tokens, each carrying the time of the rewritten words made from it.

    chunk_words (phoneme_words.py) answers one word per token of the *rewritten* text — what the
    voice was given, word for word with the text it speaks — and `rewritten`
    (text_guard.rewrite_tokens) says which written tokens each of them came from. A written
    token's time runs from the start of its first word to the end of its last: "25°C" covers the
    four words the voice says for it. A token the rewrite dropped whole sits at the end of the word
    before it, taking no time, and never counts against the aligner's thresholds, which saw only
    the rewritten tokens. tokens is the chunk's own `split()`, in order.
    """
    if len(rewritten) != len(words):
        raise ValueError(f"{len(rewritten)} rewritten tokens for {len(words)} aligned words")
    spans = {}
    for word, (_token, sources) in zip(words, rewritten):
        for source in sources:
            start, end = spans.get(source, (word["startMs"], word["endMs"]))
            spans[source] = min(start, word["startMs"]), max(end, word["endMs"])
    page = []
    previous_end = 0
    for index, token in enumerate(tokens):
        span = spans.get(index)
        if span is None:
            start = end = previous_end
        elif index > 0 and spans.get(index - 1) == span:
            # The second of two written tokens one rewritten word was made from — the halves of a
            # split word, or the two tokens of a degree sign: it takes the whole word's time, not
            # what is left after the first half took it
            start, end = span
        else:
            start, end = max(span[0], previous_end), max(span[1], previous_end)
        page.append({
            "text": token,
            "after": " " if index < len(tokens) - 1 else "",
            "startMs": start,
            "endMs": end,
        })
        previous_end = end
    return page


def timed_pieces(pieces):
    """(phoneme, start sample, end sample) for every phoneme token, chunk-relative.

    The per-frame sample count is measured across the whole chunk (samples over durations); it
    must stay within ±1 of SAMPLES_PER_FRAME or the durations do not describe the audio, and there
    are no timings — the chunk falls back to sentence highlighting, as an engine without word
    timings does. <bos> and <eos> take frames — the clock runs over them — but name no phoneme.
    """
    if not pieces:
        return []
    # Each piece's two lists must agree before anything is zipped: zip stops at the shorter one,
    # and a producer that dropped a token or a duration would shift every phoneme after it while
    # every word still matched by sound.
    if any(len(piece.tokens) != len(piece.durations) or not sum(piece.durations) or not piece.samples for piece in pieces):
        return []
    total_frames = sum(sum(piece.durations) for piece in pieces)
    total_samples = sum(piece.samples for piece in pieces)
    per_frame = total_samples / total_frames
    if abs(per_frame - SAMPLES_PER_FRAME) > 1:
        return []
    timed = []
    for piece in pieces:
        clock = 0
        for token, duration in zip(piece.tokens, piece.durations):
            if token not in ("<bos>", "<eos>"):
                timed.append((
                    to_ipa(token),
                    piece.start + round(clock * per_frame),
                    piece.start + round((clock + duration) * per_frame),
                ))
            clock += duration
    return timed
```

- [ ] **Step 4: Run the test again**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-timings.test.ts
```

Expected: all cases pass.

- [ ] **Step 5: Repo checks**

```bash
pnpm lint
pnpm typecheck
```

Expected: lint `0 errors`; typecheck exits 0.

---

### Task 4: The vendored package

**Corrected after review, 2026-12-25.** Every changed line of `serbian_tts.py` carries its
marker now (its two relative imports and the `weights_dir` parameter did not), the README says that
upstream's command-line `main()` cannot run here and that the engine is POSIX-only, and the test
ties the spoken text to the phonemes (it phonemises exactly like the written text, except the
affricate `ѕ`, which is spelled `dz` when written). The code below is the corrected one.

`scripts/sr_styletts2/` gains the model's release code, byte-identical where untouched, with the
two modified files carrying only marked changes. Source for every copy is the audition's checkout
of the release at the pinned revision
(`data/auditions/sr-hr-2026-12-24/models/styletts2-76m-serbian/`, `.revision` =
`5b451e8a938f94b4c38b6158fc72be74c67a0a09`) — copied verbatim, never re-typed.

The g2p tests come first in this task because they test the module the task creates.

**Files:**
- Create: `scripts/sr_styletts2/{acoustic.py, Modules/istftnet.py, Modules/utils.py, normalize_serbian_numbers.py, config.json, plbert.json, vocabulary.json, LICENSE, LICENSE-StyleTTS2, NOTICE}` (byte-identical)
- Create: `scripts/sr_styletts2/Modules/__init__.py` (empty — upstream ships `Modules` as a namespace package; a regular subpackage keeps the vendored import surface explicit)
- Create: `scripts/sr_styletts2/prepare_serbian_tts_g2p.py` (vendored, modified)
- Create: `scripts/sr_styletts2/serbian_tts.py` (vendored, modified)
- Create: `scripts/sr_styletts2/README.md`
- Test: `packages/server/src/lib/sr-g2p.test.ts` (new; extended by Task 6)

**Interfaces:**
- Consumes: `text_guard`/`timings` exist (Tasks 2–3); `num2words`/`espeakng-loader` in the env
  (Task 1).
- Produces (later tasks): `SerbianTTS(model_dir=ROOT, device="auto"|"cpu"|"mps"|"cuda"|torch.device,
  weights_dir=None)` with `.phonemize(value, *, phonemes=False) -> list[str]`,
  `.render(pieces, voice, *, with_timing=False) -> (signal, records|None)` where `records` is a
  `list[timings.Piece]`, and `.synthesize(value, voice, *, phonemes=False)` (upstream-compatible,
  `render(...)[0]`); `SerbianG2P.phonemize_transcript(text, {})`, `.spoken_text(text)`;
  module-level `VOICES` (the nine names, in the model's order), `latinize`,
  `espeak_data_parent()`.

- [ ] **Step 1: Write the failing g2p test**

Create `packages/server/src/lib/sr-g2p.test.ts`:

```ts
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { scriptPath } from "./paths.ts";

const python = `${env.CONDA_ENV_PATH}/python`;

// The vendored G2P needs espeakng-loader and num2words — the main environment's interpreter, the
// way attention-words.test.ts runs attention_words.py. CI's test job points CONDA_ENV_PATH at a
// stub venv that has neither, so the cases skip there instead of failing at collection.
const g2pReady = spawnSync(python, ["-c", "import espeakng_loader, num2words"], { encoding: "utf-8" }).status === 0;
if (!g2pReady) {
  console.log("skipping the Serbian G2P cases: the main Python environment (espeakng-loader, num2words) is not built");
}

function g2p(input: Record<string, string>): Record<string, unknown> {
  const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from sr_styletts2.prepare_serbian_tts_g2p import SerbianG2P, TOKEN_TO_ID, latinize, espeak_data_parent
from sr_styletts2.timings import key_text
g2p = SerbianG2P()
data = json.load(sys.stdin)
out = {}
out["cyrl"] = g2p.phonemize_transcript(data["cyrl"], {})
out["latn"] = g2p.phonemize_transcript(data["latn"], {})
out["dz"] = g2p.phonemize_transcript(data["dz"], {})
out["spokenNumber"] = g2p.spoken_text(data["spokenNumber"])
out["spokenPlain"] = g2p.spoken_text(data["spokenPlain"])
out["spokenDz"] = g2p.spoken_text("ѕид")
out["spokenRoundTrip"] = g2p.phonemize_transcript(g2p.spoken_text(data["spokenNumber"]), {}) == g2p.phonemize_transcript(data["spokenNumber"], {})
out["key"] = key_text(data["cyrl"].split(), latinize)
out["link"] = str(espeak_data_parent())
out["inventoryOk"] = all(c in TOKEN_TO_ID for c in out["cyrl"])
print(json.dumps(out))
`;
  const run = spawnSync(python, ["-c", program], { input: JSON.stringify(input), encoding: "utf-8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

describe.skipIf(!g2pReady)("the vendored Serbian G2P", () => {
  // The describe body runs at collection even when the suite is skipped, so the python call is
  // guarded too — an empty record stands in where the environment is absent and no it() runs.
  const r = g2pReady
    ? g2p({
        cyrl: "Књига је на столу.",
        latn: "Knjiga je na stolu.",
        dz: "ѕид",
        spokenNumber: "Године 1943. године, 12,5% више.",
        spokenPlain: "Књига је на столу.",
      })
    : ({} as Record<string, unknown>);

  it("gives both Serbian scripts identical phonemes, inside the tokenizer's inventory", () => {
    expect(r.cyrl).toBe(r.latn);
    expect(r.cyrl).not.toBe("");
    expect(r.inventoryOk).toBe(true);
  });

  it("carries the voiced affricate ѕ as its own phoneme", () => {
    expect(r.dz).toContain("ʣ");
  });

  it("answers the text the voice will speak: Latin script, numbers expanded", () => {
    expect(r.spokenNumber).not.toMatch(/[0-9]/);
    expect(r.spokenNumber).not.toMatch(/[Ѐ-ӿ]/);
    expect(r.spokenNumber).toMatch(/godine/i);
    expect(r.spokenPlain).toBe("Knjiga je na stolu.");
  });

  it("answers a spoken text that phonemises exactly like the written one", () => {
    expect(r.spokenRoundTrip).toBe(true);
    // The affricate the phonemes carry as one code is spelled "dz" in the spoken text
    expect(r.spokenDz).toBe("dzid");
  });

  it("aligns word timings on a transliterated copy of the chunk", () => {
    expect(r.key).toBe("Knjiga je na stolu.");
  });

  it("reaches espeak through the package's own short link", () => {
    expect(r.link).toBe(`/tmp/libratory-espeak-sr-${process.getuid()}`);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-g2p.test.ts
```

Expected: fails with `ModuleNotFoundError: ... 'sr_styletts2.prepare_serbian_tts_g2p'` (the
package `__init__` exists from Task 2; the g2p module does not).

- [ ] **Step 3: Copy the byte-identical files**

```bash
SRC="data/auditions/sr-hr-2026-12-24/models/styletts2-76m-serbian"
DST="scripts/sr_styletts2"
mkdir -p "$DST/Modules"
for f in acoustic.py Modules/istftnet.py Modules/utils.py normalize_serbian_numbers.py \
         config.json plbert.json vocabulary.json LICENSE LICENSE-StyleTTS2 NOTICE; do
  cp "$SRC/$f" "$DST/$f"
done
: > "$DST/Modules/__init__.py"
for f in acoustic.py Modules/istftnet.py Modules/utils.py normalize_serbian_numbers.py \
         config.json plbert.json vocabulary.json LICENSE LICENSE-StyleTTS2 NOTICE; do
  cmp "$SRC/$f" "$DST/$f" || echo "DIFFERS: $f"
done
echo "byte-identical check done"
```

Expected: no `DIFFERS:` lines.

- [ ] **Step 4: Write the modified `prepare_serbian_tts_g2p.py`**

This file is NOT byte-identical — do not `cp` it. Create
`scripts/sr_styletts2/prepare_serbian_tts_g2p.py` as the upstream file
(`data/auditions/sr-hr-2026-12-24/models/styletts2-76m-serbian/prepare_serbian_tts_g2p.py`)
with exactly these five changes, each marked. Everything else stays as upstream.

Change 1 — the module docstring becomes:

```python
"""Create a Latin transcript and character-per-phone manifest from clean.tsv.

Vendored from adlinga/styletts2-76m-serbian at 5b451e8a938f94b4c38b6158fc72be74c67a0a09
(Apache-2.0). Every local change is marked `# Vendored change:` — see README.md.
"""
```

Change 2 — the imports: add `import os` after `import ctypes`, and the normaliser import becomes
relative:

```python
import os  # Vendored change: the espeak link needs getuid
```
```python
from .normalize_serbian_numbers import normalize_numbers  # Vendored change: relative import
```

Change 3 — after the `DZ_LETTER = re.compile("([ѕЅ])")` line, add:

```python

# Vendored change: espeak-ng keeps its data path in a fixed-size buffer, and a long venv path
# (167 characters in the audition) truncates it — every phonemiser call then dies with
# "Error processing file '…/phontab'" and the process exits with no Python error. The remedy is
# the short symlink scripts/synthesize_piper_tts.py uses, under this package's own name: Piper's
# link points at the data folder itself, this one at its parent, and two narration jobs must never
# re-point one link under each other.
def espeak_data_parent() -> Path:
    real_parent = Path(espeakng_loader.get_data_path()).parent
    link = Path(f"/tmp/libratory-espeak-sr-{os.getuid()}")
    if not (link.is_symlink() and link.resolve() == real_parent.resolve()):
        # The tts pool runs two narrators at once and either can land here. The link is made
        # under a name of its own and swapped in with one rename, so neither ever removes a link
        # the other has just made.
        temp = link.with_name(f"{link.name}.{os.getpid()}")
        try:
            temp.unlink(missing_ok=True)
            temp.symlink_to(real_parent)
            os.replace(temp, link)
        except OSError as exc:
            # Another narrator may have swapped in a link of its own a moment ago. If it points
            # where this one needs, the race resolved itself; anything else is a real failure.
            if link.is_symlink() and link.resolve() == real_parent.resolve():
                pass
            else:
                raise RuntimeError(f"Could not create the short espeak link {link} -> {real_parent}: {exc}") from exc
    return link
```

Change 4 — in `SerbianG2P.__init__`, replace

```python
        data_parent = Path(espeakng_loader.get_data_path()).parent
```

with

```python
        data_parent = espeak_data_parent()  # Vendored change: short link, see espeak_data_parent
```

Change 5 — at the end of the `SerbianG2P` class (after `phonemize_transcript`, still inside the
class), add:

```python

    # Vendored change: word timings map the words the voice speaks back to the ones written on the
    # page, so the phonemiser also answers the text it will speak — Latin script with numbers
    # expanded — separately from the phonemes. This is phonemize_transcript's non-phonemising half.
    def _readable(self, part):
        latin = normalize_numbers(latinize(protect_clusters(part)))
        return re.sub(r"[+_]+", " ", latin).replace("/", " sleš ")

    def spoken_text(self, text):
        parts = DZ_LETTER.split(text)
        encoded = []
        for index, part in enumerate(parts):
            if index % 2:
                # The ѕ the phonemes carry as one affricate; the written side transliterates to "dz"
                encoded.append("dz")
            else:
                readable = self._readable(part)
                if readable and part[:1].isspace():
                    readable = " " + readable
                if readable and part[-1:].isspace():
                    readable += " "
                if not readable and part and part.isspace():
                    readable = " "
                encoded.append(readable)
        return " ".join("".join(encoded).split())
```

Upstream's module-level `main()` (the clean.tsv dataset CLI) stays, byte-identical — it is inert
behind `__name__` and keeps its imports used.

- [ ] **Step 5: Write the modified `serbian_tts.py`**

Create `scripts/sr_styletts2/serbian_tts.py` with exactly:

```python
"""Standalone Serbian StyleTTS2 inference.

Vendored from adlinga/styletts2-76m-serbian at 5b451e8a938f94b4c38b6158fc72be74c67a0a09
(Apache-2.0). Every local change is marked `# Vendored change:` — see README.md.
"""
import argparse
import json
from pathlib import Path

import soundfile as sf
import torch
from safetensors.torch import load_file
from torch import nn
from transformers import AlbertConfig, AlbertModel

from .acoustic import TextEncoder, ProsodyPredictor, synthesize_with_style  # Vendored change: relative imports
from .Modules.istftnet import Decoder  # Vendored change: relative import
from .prepare_serbian_tts_g2p import SerbianG2P  # Vendored change: relative import
from .timings import Piece  # Vendored change: what render answers about each piece

ROOT = Path(__file__).resolve().parent
VOICES = ('dragana', 'fisherman', 'businessman', 'student', 'vendor', 'librarian', 'girl', 'instructor', 'presenter')
PAUSE_SAMPLES = 24000 // 5  # Vendored change: named, so the piece records can count the inter-piece pause


class SerbianTTS:
    def __init__(self, model_dir=ROOT, device="auto", weights_dir=None):  # Vendored change: weights_dir — the weights' directory
        root = Path(model_dir)
        # Vendored change: the weights live in the hub cache (weights_dir); the code and the three
        # small configs are vendored beside this file and always come from the package itself.
        weights = Path(weights_dir) if weights_dir else root
        self.device = torch.device(("cuda" if torch.cuda.is_available() else "cpu") if device == "auto" else device)
        config = json.loads((root / "config.json").read_text(encoding="utf-8"))
        self.sample_rate = config["sample_rate"]
        self.ids = json.loads((root / "vocabulary.json").read_text(encoding="utf-8"))["token_to_id"]
        bert_config = AlbertConfig.from_json_file(str(root / "plbert.json"))
        self.max_phones = bert_config.max_position_embeddings - 2
        hidden = config["hidden_dim"]
        self.net = nn.ModuleDict({
            "bert": AlbertModel(bert_config, add_pooling_layer=False),
            "bert_encoder": nn.Linear(bert_config.hidden_size, hidden),
            "text_encoder": TextEncoder(hidden, 5, config["n_layer"], config["n_token"]),
            "predictor": ProsodyPredictor(config["style_dim"], hidden, config["n_layer"],
                                          config["max_dur"], config["dropout"]),
            "decoder": Decoder(dim_in=hidden, style_dim=config["style_dim"], dim_out=config["n_mels"],
                               **config["decoder"]),
        })
        self.net.load_state_dict(load_file(str(weights / "model.safetensors")), strict=True)
        self.net.to(self.device).eval()
        self.styles = {voice: load_file(str(weights / "voices" / f"{voice}.safetensors"))["style"].to(self.device)
                       for voice in VOICES}
        self.g2p = SerbianG2P()

    # Vendored change: the phoneme pieces the audio is built from, answerable without rendering —
    # the narrator phonemises a chunk first (where unspeakable text raises) and renders after.
    def phonemize(self, value, *, phonemes=False):
        phones = (value if phonemes else self.g2p.phonemize_transcript(value, {})).strip()
        if not phones:
            raise ValueError("Enter Serbian text or phonemes.")
        unknown = sorted(set(phones) - self.ids.keys())
        if unknown:
            raise ValueError(f"Unsupported phoneme symbols: {unknown!r}")
        pieces = []
        while len(phones) > self.max_phones:
            cut = phones.rfind(" ", 0, self.max_phones + 1)
            if cut <= 0:
                raise ValueError("Phoneme sequence exceeds the context length without a word break.")
            pieces.append(phones[:cut])
            phones = phones[cut:].lstrip()
        pieces.append(phones)
        return pieces

    @torch.inference_mode()
    def render(self, pieces, voice="dragana", *, with_timing=False):
        """(audio, piece records) for phoneme pieces.

        Each piece is one forward pass; the model's own 4800-sample pause between over-long pieces
        is inserted here, so the piece records stay true to the audio they describe. The records
        carry each piece's tokens, per-token durations and sample count — what timings.timed_pieces
        turns into word-timing positions. The peak normalisation of the concatenated audio scales
        every sample alike, so it moves no timing.
        """
        if voice not in self.styles:
            raise ValueError(f"Unknown voice {voice!r}. Choose from {', '.join(VOICES)}.")
        audio, records, start = [], [], 0
        for index, piece in enumerate(pieces):
            ids = [self.ids["<bos>"], *(self.ids[c] for c in piece), self.ids["<eos>"]]
            tokens = torch.tensor([ids], device=self.device)
            lengths = torch.tensor([len(ids)], device=self.device)
            mask = torch.zeros_like(tokens, dtype=torch.bool)
            text = self.net.text_encoder(tokens, lengths, mask)
            bert = self.net.bert(tokens, attention_mask=(~mask).int()).last_hidden_state
            prosody = self.net.bert_encoder(bert).transpose(-1, -2)
            if with_timing:
                signal, durations = synthesize_with_style(self.net, text, prosody, lengths, mask,
                                                          self.styles[voice], return_durations=True)
            else:
                signal = synthesize_with_style(self.net, text, prosody, lengths, mask, self.styles[voice])
            signal = signal.flatten().cpu()
            if not torch.isfinite(signal).all() or signal.abs().max() < 1e-5:
                raise RuntimeError("The model produced invalid or silent audio.")
            audio.append(signal)
            if with_timing:
                records.append(Piece(tokens=["<bos>", *piece, "<eos>"], durations=durations.tolist(),
                                     samples=len(signal), start=start))
            if index < len(pieces) - 1:
                audio.append(torch.zeros(PAUSE_SAMPLES))
            start += len(signal) + PAUSE_SAMPLES
        signal = torch.cat(audio)
        signal = signal / signal.abs().max().clamp_min(1)
        return (signal, records if with_timing else None)

    def synthesize(self, value, voice="dragana", *, phonemes=False):
        if voice not in self.styles:
            raise ValueError(f"Unknown voice {voice!r}. Choose from {', '.join(VOICES)}.")
        return self.render(self.phonemize(value, phonemes=phonemes), voice)[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--text")
    inputs.add_argument("--phonemes", help="Use model phoneme codes directly")
    parser.add_argument("--voice", choices=VOICES, default=VOICES[0])
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    parser.add_argument("--output", type=Path, default=Path("speech.wav"))
    args = parser.parse_args()
    if args.device == "cpu" or (args.device == "auto" and not torch.cuda.is_available()):
        torch.set_num_threads(min(4, torch.get_num_threads()))
    tts = SerbianTTS(device=args.device)
    audio = tts.synthesize(args.text if args.text is not None else args.phonemes, args.voice,
                           phonemes=args.phonemes is not None)
    sf.write(args.output, audio.numpy(), tts.sample_rate)
    print(args.output)


if __name__ == "__main__":
    main()
```

(Upstream's `main()` stays, byte-identical in behaviour: with `weights_dir=None` it reads the
weights from the package dir, which is the upstream layout.)

- [ ] **Step 6: Write the vendoring README**

Create `scripts/sr_styletts2/README.md` with exactly (the measurement table is appended by
Task 9):

```markdown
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
```

- [ ] **Step 7: Run the g2p test again**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-g2p.test.ts
```

Expected: all six cases pass.

- [ ] **Step 8: Import smoke, both interpreters**

```bash
python3 -c "import sys; sys.path.insert(0, 'scripts'); from sr_styletts2.text_guard import protect; from sr_styletts2.timings import timed_pieces; print('stdlib ok')"
.venv/bin/python -c "import sys; sys.path.insert(0, 'scripts'); from sr_styletts2.serbian_tts import SerbianTTS, VOICES; print('torch ok', VOICES[0])"
grep -c "Vendored change" scripts/sr_styletts2/prepare_serbian_tts_g2p.py scripts/sr_styletts2/serbian_tts.py
```

Expected: `stdlib ok`; `torch ok dragana`; counts `6` and `9` — `prepare_serbian_tts_g2p.py` carries one marker
mention in its docstring plus five marked changes; `serbian_tts.py` the same mention plus eight
marked lines.

- [ ] **Step 9: Repo checks**

```bash
pnpm lint
pnpm typecheck
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-text-guard.test.ts src/lib/sr-timings.test.ts src/lib/sr-g2p.test.ts
```

Expected: lint `0 errors`; typecheck exit 0; all three sr test files pass (the earlier tasks'
tests stay green).

---

### Task 5: The `serbian` model bundle

`scripts/models.py` reports what is cached and fetches on demand. The Serbian bundle names the
revision in both directions — the narrator reads one pinned commit, so a status check of the
default branch would not see it — and checks file by file, because `snapshot_download` answers
"cached" as soon as the snapshot folder exists.

**Corrected 2026-12-25, at Task 8's review.** The label is `"Serbian voice"`, as the Bulgarian
bundle's is `"Bulgarian voice"`. The notice reads "Narrating in Serbian needs the **<label>**
models", and a label ending in "narrators" made that sentence stumble and repeat the unlocks
sentence; the label names the thing and the unlocks sentence says what it holds. The test's pin
followed.

**Files:**
- Modify: `scripts/models.py`
- Test: `packages/server/src/lib/model-bundles.test.ts` (extend)

**Interfaces:**
- Consumes: nothing new (`huggingface_hub` already imported lazily).
- Produces (later tasks): a bundle `id: "serbian"` that `ModelBundleNotice id="serbian"` gates on
  and `models.py --download serbian` fetches; constants `SR_REPO`/`SR_REVISION` that Task 9's
  measurement imports.

- [ ] **Step 1: Extend the failing test**

In `packages/server/src/lib/model-bundles.test.ts`, replace the whole file with:

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { scriptPath } from "./paths.ts";

// The bundle table is Python data; the gates that read it are TypeScript strings. Renaming an id
// on one side leaves the other silently ungated, which is what splitting "bulgarian" in two could
// have done to the voice picker.
const source = readFileSync(scriptPath("models.py"), "utf8");
const bundle = (id: string) => source.match(new RegExp(`\\{[^{}]*"id": "${id}"[^{}]*\\}`, "s"));

describe("scripts/models.py bundles", () => {
  it("defines every id the app gates on", () => {
    for (const id of ["extraction", "search", "bulgarian", "serbian"]) {
      expect(bundle(id), `models.py has no "${id}" bundle`).not.toBeNull();
    }
  });

  it("appends the Serbian bundle last, so nothing ahead of it changes order", () => {
    expect(source.indexOf('"id": "serbian"')).toBeGreaterThan(source.indexOf('"id": "bulgarian"'));
    const serbian = bundle("serbian")?.[0] ?? "";
    expect(serbian).toContain('"label": "Serbian voice — Dragana and eight more narrators"');
    expect(serbian).toContain('"approxMb": 305');
    // The bundle block names the revision only through the module constants, so the hash is
    // asserted on the file, where it is assigned — and the block is asserted to read the
    // revision-bearing helpers it must call.
    expect(source).toContain('SR_REVISION = "5b451e8a938f94b4c38b6158fc72be74c67a0a09"');
    expect(serbian).toContain("_hf_revision_cached(SR_REPO, SR_REVISION, SR_FILES)");
    expect(serbian).toContain("revision=SR_REVISION");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/model-bundles.test.ts
```

Expected: `models.py has no "serbian" bundle`.

- [ ] **Step 3: Modify `scripts/models.py`**

Change 1 — `_hf_cached` gains a revision:

```python
def _hf_cached(repo_id: str, allow_patterns=None, revision=None) -> bool:
    from huggingface_hub import snapshot_download
    try:
        path = snapshot_download(repo_id, local_files_only=True, allow_patterns=allow_patterns, revision=revision)
    except Exception:
        return False
```

(the body below the `try` — the partial-blob check and the comment above them — stays as it is).

Change 2 — `_hf_fetch` gains a revision:

```python
def _hf_fetch(repo_id: str, allow_patterns=None, revision=None) -> None:
    from huggingface_hub import snapshot_download
    snapshot_download(repo_id, allow_patterns=allow_patterns, revision=revision)
```

Change 3 — after `_hf_repo_dir`, add:

```python
# The Serbian StyleTTS2 narrators: one repo, one pinned revision, ten files. The status check and
# the download both name the revision, because the narrator reads that revision and a status check
# of the default branch would not see it.
SR_REPO = "adlinga/styletts2-76m-serbian"
SR_REVISION = "5b451e8a938f94b4c38b6158fc72be74c67a0a09"
SR_PATTERNS = ["model.safetensors", "voices/*.safetensors"]
SR_VOICES = ("dragana", "fisherman", "businessman", "student", "vendor", "librarian", "girl", "instructor", "presenter")
SR_FILES = ["model.safetensors", *(f"voices/{voice}.safetensors" for voice in SR_VOICES)]


def _hf_revision_cached(repo_id: str, revision: str, filenames) -> bool:
    """Whether every named file of one revision sits in the hub cache.

    snapshot_download(local_files_only) answers as soon as the snapshot folder exists, which is
    what _hf_cached's partial-blob check guards against; try_to_load_from_cache answers per file,
    which is what a 305 MB bundle's download button needs — a half-finished fetch is not a voice.
    """
    try:
        from huggingface_hub import try_to_load_from_cache
        for filename in filenames:
            # try_to_load_from_cache answers a cached path (a str), the _CACHED_NO_EXIST sentinel
            # for a cached "not on hub", or None — only a path counts as installed.
            if not isinstance(try_to_load_from_cache(repo_id, filename, revision=revision), str):
                return False
    except Exception:
        return False
    return True
```

Change 4 — append the bundle **last** in `BUNDLES` (after the `bulgarian` entry's closing `},`):

```python
    {
        "id": "serbian",
        "label": "Serbian voice — Dragana and eight more narrators",
        "unlocks": "Dragana and eight more narrators for Serbian, Cyrillic and Latin, with every word timed",
        "approxMb": 305,
        "installed": lambda: _hf_revision_cached(SR_REPO, SR_REVISION, SR_FILES),
        "download": lambda: _hf_fetch(SR_REPO, allow_patterns=SR_PATTERNS, revision=SR_REVISION),
        "cacheDirs": lambda: [_hf_repo_dir(SR_REPO)],
    },
```

It stays a dict literal with no nested braces — `model-bundles.test.ts` reads the file with a
regex over exactly that shape. Appending last keeps `bundles[0]` the extraction bundle wherever
status is read in order.

- [ ] **Step 4: Run the test again**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/model-bundles.test.ts
```

Expected: all cases pass.

- [ ] **Step 5: Read the status for real**

```bash
.venv/bin/python scripts/models.py --status
```

Expected: JSON with four entries, `extraction` first, `serbian` last with
`"installed": false` (or `true` if this machine's cache already holds the weights — either is
correct; the flag only follows the cache).

- [ ] **Step 6: Repo checks**

```bash
pnpm lint
pnpm typecheck
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/model-bundles.test.ts
```

Expected: lint `0 errors`; typecheck exit 0; the bundle test file passes.

---

### Task 6: The narrator script

**Corrected 2026-12-25, before implementation.** Three things the reviews of Tasks 2–4 changed
in this script's contract: a chunk with nothing to say — a scene break, a line of punctuation —
comes back from `speakable` as an empty list of pieces and is written as a pause (`BREAK_MS`) with
no words, not a failed chapter — never as zero samples, because the shared sync-map builder refuses
a chunk of no length and the whole chapter would lose its read-along map; a chunk whose durations do not describe its audio is announced in a `notice`
event on stdout (the server shows stdout events, and nothing on stderr is seen unless the job
fails); and the weights are resolved one by one in `weight_dir` before the model is built, so a
missing bundle fails with its own message instead of safetensors'. The code below carries all three.

**Corrected again 2026-12-25, after implementation and its review.** The review found three
Important gaps, all in the brief's code, and the controller found one more re-reading the loop. Of
the three ways a chunk ends without word timings, one was announced, one went to stderr — which
the server shows only on a failed run — and one was silent; every one of them now prints a stdout
`notice` naming its reason and the consequence (the chunk is highlighted as a whole). The
silent-chunk case asserted only the words file, so reverting the pause to zero samples still passed
it; it now reads the WAV's length and builds the chapter's sync map from the output. And the chunk
files were written after the resume branch, so a chunk resumed from the directory died with
`UnboundLocalError` or had its words overwritten by its neighbour's — they are written only when
the chunk was rendered here. The timings were also aligned on the page's own tokens, a guess at
what the voice was given; they are now aligned on the rewritten tokens through `rewrite_tokens`
and folded back by `page_words` (Task 3). The Minors went with them: event shapes asserted, a
third case running the script twice on one chunks directory, every word's text checked, the
docstring, a message that names the consequence without claiming a cause `timed_pieces` cannot
distinguish, a multi-piece chunk through `main()`, and the temp directory removed on every path.
The code below is the corrected one.

`scripts/synthesize_sr_tts.py` speaks a chunked chapter through the vendored package, with the
same contract as `synthesize_mms_tts.py`: JSON events on stdout (`chunks`, `progress`, `done`,
plus `notice` when a chunk was rewritten and when one will be highlighted as a whole), `.partial`
renamed when whole and removed on failure, resume from existing chunk audio, `HF_HUB_OFFLINE=1`
honoured by the caller, one seed per chunk. Word timings ride on the model's durations, aligned on
the rewritten tokens and folded back onto the page's own; a rewrite is logged; an unspeakable
sentence fails the run with its name, its chunk's number and the rewrite the chunk was given in
the error, and a chunk with nothing to say — a scene break — is silence.

**The final review of the whole feature, 2026-12-25 — two Minors were in this task's code.** The
narrator defined `SR_REPO` and `SR_REVISION` of its own beside `scripts/models.py`'s, and the nine
voice names lived in three places (`models.py`, the vendored `serbian_tts.py`, the voice
catalogue) with no test tying them: bumping the narrator's hash alone would leave the bundle
status saying "installed" over a narrator that fails offline, bumping `models.py`'s alone would
make the end-to-end cases skip silently. The narrator imports both constants from `models` now
and defines neither, and the test file asserts that the narrator's `VOICES`, `models.py`'s
`SR_VOICES` and the catalogue's Serbian voices are one list, name for name. And an unspeakable
chunk named neither the chunk nor the rewrite it had been given: `speakable` raises before the
narrator prints the chunk's notice, and the sentence it names is in its guarded form, which the
reader cannot find in the book. `Unspeakable` carries the chunk's notice (Task 2) and the
narrator's failure line names the chunk — `Error: Chunk 3: the Serbian voice cannot speak
sentence 1 of 2: …; the chunk was rewritten: ½→pola` — pinned once through the script. The
code below carries all of it.

**The review of those fixes, 2026-12-25 — one nit fell in this task.** The case that pins "the
narrator defines neither constant" read `SR_REPO =` at the start of a line, so an annotated
assignment — `SR_REPO: str = "someone/else"` — passed it. It takes any assignment to either name
now: with the narrator so mutated the case goes red, and the earlier pattern stayed green. The
review of that closure found two more edges: a comparison that starts a line (`SR_REPO == other`)
was taken for a definition, and an import under the name (`from x import y as SR_REPO`) was not
looked for at all. Neither passes now — the first stays green, the second goes red.

**Files:**
- Create: `scripts/synthesize_sr_tts.py`
- Modify (test): `packages/server/src/lib/sr-g2p.test.ts` — the four weights-gated end-to-end cases and the case tying the voice names
- (the weights themselves arrive through the bundle downloaded in Step 2)

**Interfaces:**
- Consumes: everything Tasks 1–5 produced.
- Produces (Task 7): a script the server spawns with `--input`, `--output`, `--voice`,
  `--chunks-dir`; stdout events `chunks`/`progress`/`done`/`notice`; exit 1 with `Error: …` on
  stderr for every failure, including the missing-weights message.

- [ ] **Step 1: Extend the failing test**

In `packages/server/src/lib/sr-g2p.test.ts`, the header is — the `music-metadata` and `sync-map.ts`
imports and `stat` came with the fix wave's assertions, and the `voice-catalog.ts` import with
the final review's:

```ts
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseFile } from "music-metadata";
import { describe, expect, it } from "vitest";

import { env } from "../env.ts";
import { scriptPath } from "./paths.ts";
import { buildSyncMapFromChunks } from "./sync-map.ts";
import { serbianVoices } from "./voice-catalog.ts";
```

and after the `g2p` helper, before the first `describe`:

```ts
// The end-to-end case needs the weights. They come from the serbian bundle; absent, the case
// skips and says so, like ocr-llm-bg-scan.test.ts does without its private fixture.
const weightsPresent = (() => {
  const status = spawnSync(python, [scriptPath("models.py"), "--status"], { encoding: "utf-8" });
  try {
    const bundles = JSON.parse(status.stdout) as { id: string; installed: boolean }[];
    return bundles.find((b) => b.id === "serbian")?.installed === true;
  } catch {
    return false;
  }
})();
if (!weightsPresent) {
  console.log("skipping the Serbian narrator end-to-end case: the serbian bundle is not downloaded");
}
```

and, between the G2P cases and the end-to-end ones, the two cases the final review and its fix
wave's review asked for — the narrator's voices, the bundle's files and the catalogue are one
list (it imports `serbian_tts`, so it needs the main environment, and it skips without it), and
the narrator's revision is `models.py`'s, read from the source so it runs wherever the suite does:

```ts
describe.skipIf(!g2pReady)("the Serbian voice names are one list", () => {
  // The narrator's VOICES, models.py's SR_VOICES and the voice catalogue must move together:
  // importing serbian_tts imports torch, so this runs in the main environment like the G2P cases.
  const r = g2pReady
    ? (() => {
        const run = spawnSync(python, ["-c", `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from models import SR_VOICES
from sr_styletts2.serbian_tts import VOICES
print(json.dumps({"serbian_tts": list(VOICES), "models": list(SR_VOICES)}))
`], { encoding: "utf-8" });
        if (run.status !== 0) throw new Error(run.stderr);
        return JSON.parse(run.stdout) as { serbian_tts: string[]; models: string[] };
      })()
    : { serbian_tts: [], models: [] };

  it("names the same voices in the narrator, the bundle and the catalogue", () => {
    const catalogue = serbianVoices.map((v) => v.id.replace("sr-styletts2:", ""));
    expect(r.models).toEqual(r.serbian_tts); // the bundle's files and the narrator's voices are one list
    expect(r.models).toEqual(catalogue); // and both name what the voice picker offers
    expect(r.serbian_tts).toEqual(catalogue);
  });
});

describe("the Serbian narrator's revision", () => {
  it("is models.py's — the narrator imports it and defines neither constant of its own", () => {
    // A definition of the narrator's own would let the two drift: the bundle status would say
    // "installed" over a narrator that fails offline. Read from the source, so it needs no
    // Python environment and runs wherever the suite does.
    const narrator = readFileSync(scriptPath("synthesize_sr_tts.py"), "utf-8");
    expect(narrator).toMatch(/^from models import .*\bSR_REPO\b.*\bSR_REVISION\b/m);
    // Annotated (`SR_REPO: str = …`), chained (`SR_REPO = SR_REVISION = …`) and tupled all define
    // it too; a comparison that starts a line does not
    expect(narrator).not.toMatch(/^\s*SR_(REPO|REVISION)\b(?![^=\n]*[=<>!]=)[^=\n]*=/m);
    // Nor is another module's name imported under either of them — on any line but a comment, so
    // prose that mentions the name is left alone
    expect(narrator).not.toMatch(/^[^#\n]*\bas\s+SR_(REPO|REVISION)\b/m);
  });
});
```

and at the end of the file:

```ts
describe.skipIf(!weightsPresent)("the Serbian narrator end to end", () => {
  type NarratorEvent = {
    type: string;
    total?: number;
    chunk?: number;
    totalChunks?: number;
    audioSeconds?: number;
    chunks?: number;
    message?: string;
  };
  type TimedWord = { text: string; after: string; startMs: number; endMs: number };

  const rewritten = "Imao je 1½ kg šećera. Било је 25°C у подне.";
  const passage = "Године 1943. у Београду је живело око 370.000 становника.";
  // The server's own subprocess environment, the fallback flag included: it can put a line on stderr
  const narratorEnv = { ...process.env, HF_HUB_OFFLINE: "1", PYTORCH_ENABLE_MPS_FALLBACK: "1" };

  function narrate(input: string, output: string, chunksDir: string): NarratorEvent[] {
    const run = spawnSync(
      python,
      [scriptPath("synthesize_sr_tts.py"), "--input", input, "--output", output, "--voice", "dragana", "--chunks-dir", chunksDir],
      { encoding: "utf-8", env: narratorEnv },
    );
    // A successful run's stderr is empty: the two torch load warnings are silenced by message in
    // the script, and anything left on stderr would sit at the top of a real failure's message.
    expect(run.stderr, run.stdout).toBe("");
    expect(run.status, run.stdout).toBe(0);
    // Only lines that start a JSON object are events; espeak or a library may print otherwise.
    return run.stdout.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line) as NarratorEvent);
  }

  async function timedWords(chunksDir: string, index: number): Promise<TimedWord[]> {
    const file = path.join(chunksDir, `chunk-${String(index).padStart(3, "0")}.words.json`);
    return JSON.parse(await readFile(file, "utf-8")) as TimedWord[];
  }

  function span(words: TimedWord[], text: string): number {
    const word = words.find((w) => w.text === text);
    if (!word) throw new Error(`no word ${text} in ${words.map((w) => w.text).join(" ")}`);
    return word.endMs - word.startMs;
  }

  it("narrates rewritten chunks around a silent one, and carries the page's own words", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sr-narrator-"));
    try {
      const input = path.join(dir, "input.txt");
      const output = path.join(dir, "ch000.wav");
      const chunksDir = path.join(dir, "chunks");
      await writeFile(input, `${rewritten}\f* * *\f${passage}`, "utf-8");
      const events = narrate(input, output, chunksDir);

      // Every event the server reads, in the shape it reads it (tts.ts synthesizeChunkedBackend)
      expect(events[0]).toEqual({ type: "chunks", total: 3 });
      const progress = events.filter((e) => e.type === "progress");
      expect(progress.map((e) => e.chunk)).toEqual([1, 2, 3]);
      expect(progress.map((e) => e.totalChunks)).toEqual([3, 3, 3]);
      const seconds = progress.map((e) => e.audioSeconds ?? 0);
      expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
      const meta = await parseFile(output, { duration: true });
      expect(meta.format.sampleRate).toBe(24000);
      const done = events.at(-1);
      expect(done?.type).toBe("done");
      expect(done?.chunks).toBe(3);
      expect(Math.abs((done?.audioSeconds ?? 0) - (meta.format.duration ?? 0))).toBeLessThan(0.2);
      // The rewrite is announced, with what it changed
      const notices = events.filter((e) => e.type === "notice").map((e) => e.message ?? "");
      expect(notices).toHaveLength(1);
      expect(notices[0]).toContain("Chunk 1 rewritten for the Serbian voice");
      expect(notices[0]).toContain("½→i po");

      // The middle chunk has nothing to say. It is half a second of silence, not a failed chapter
      // and not an empty file: buildSyncMapFromChunks refuses a chunk of no length and would leave
      // the whole chapter without a sync map.
      const silent = await parseFile(path.join(chunksDir, "chunk-002.wav"), { duration: true });
      expect(silent.format.sampleRate).toBe(24000);
      expect(silent.format.duration).toBeCloseTo(0.5, 2);
      expect(await timedWords(chunksDir, 2)).toEqual([]);
      const map = await buildSyncMapFromChunks(chunksDir, Math.round((meta.format.duration ?? 0) * 1000));
      expect(map?.chunks.map((c) => c.text)).toEqual([rewritten, "* * *", passage]);

      // The timings carry the page's own tokens — every one, in order, rebuilding the chunk
      const first = await timedWords(chunksDir, 1);
      expect(first.map((w) => w.text + w.after).join("")).toBe(rewritten);
      expect((await timedWords(chunksDir, 3)).map((w) => w.text + w.after).join("")).toBe(passage);
      const placed = first.filter((w) => w.endMs > w.startMs);
      expect(placed.length / first.length).toBeGreaterThanOrEqual(0.85);
      // Placed is not enough: inside a replace block every written token takes an equal share of one
      // stretch (phoneme_words.py written_word_spans), which looks placed and times nothing. The
      // four words of "Књига је на столу." read at real phoneme durations are not four equal quarters.
      const durations = first.map((w) => w.endMs - w.startMs);
      expect(Math.max(...durations)).toBeGreaterThan(Math.min(...durations) * 1.5);
      // A token the rewrite expanded keeps the time of every word made from it: "25°C" is said as
      // four words and is the longest in its sentence; "1½" is three and outlasts the "kg" after it
      expect(span(first, "25°C")).toBeGreaterThan(span(first, "подне.") * 2);
      expect(span(first, "1½")).toBeGreaterThan(span(first, "kg"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);

  it("names the chunk in a failing run's stderr", async () => {
    // 中文 is left as written by the guard — the phonemiser decides, and refuses it (measured) —
    // so the chapter fails with Unspeakable, and the job's error must say which chunk it was
    const dir = await mkdtemp(path.join(os.tmpdir(), "sr-narrator-fail-"));
    try {
      const input = path.join(dir, "input.txt");
      const output = path.join(dir, "ch000.wav");
      await writeFile(input, "中文.", "utf-8");
      const run = spawnSync(
        python,
        [scriptPath("synthesize_sr_tts.py"), "--input", input, "--output", output, "--voice", "dragana"],
        { encoding: "utf-8", env: narratorEnv },
      );
      expect(run.status, run.stdout).not.toBe(0);
      expect(run.stderr, run.stdout).toContain("Error: Chunk 1: the Serbian voice cannot speak sentence 1 of 1");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);

  it("splits an over-long chunk into pieces whose records and silence line up", async () => {
    // In-process, because the assertions need the pieces the script only turns into audio: the
    // model's 4800-sample pause is inserted by render, and both the piece records' starts and the
    // silence between the pieces must agree with the audio they describe.
    const program = `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
import numpy as np
import torch
from synthesize_sr_tts import select_device, weight_dir
from sr_styletts2.serbian_tts import SerbianTTS

tts = SerbianTTS(model_dir=${JSON.stringify(scriptPath("sr_styletts2"))}, device=select_device(), weights_dir=weight_dir(True))
torch.manual_seed(0)
pieces = tts.phonemize("Књига је написана у Београду, у Новом Саду и у Нишу. " * 12)
signal, records = tts.render(pieces, "dragana", with_timing=True)
sig = signal.numpy()
silence = all(
    bool(np.all(sig[records[i].start + records[i].samples:records[i + 1].start] == 0))
    for i in range(len(records) - 1)
)
print(json.dumps({
    "pieces": len(pieces),
    "records": len(records),
    "lenOk": len(sig) == sum(r.samples for r in records) + 4800 * (len(records) - 1),
    "startsOk": all(records[i].start == records[i - 1].start + records[i - 1].samples + 4800 for i in range(1, len(records))),
    "silenceOk": silence,
}))
`;
    const run = spawnSync(python, ["-c", program], { encoding: "utf-8", env: narratorEnv });
    expect(run.status, run.stderr).toBe(0);
    const r = JSON.parse(run.stdout) as { pieces: number; records: number; lenOk: boolean; startsOk: boolean; silenceOk: boolean };
    expect(r.records).toBe(r.pieces);
    expect(r.records).toBeGreaterThanOrEqual(2);
    expect(r.lenOk).toBe(true);
    expect(r.startsOk).toBe(true);
    expect(r.silenceOk).toBe(true);
  }, 300_000);

  it("reads a chunk longer than one piece through the script, and resumes from its chunk files", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sr-narrator-long-"));
    try {
      // Longer than the model's context, so the script's own loop renders it as several pieces
      const long = "Књига је написана у Београду, у Новом Саду и у Нишу. ".repeat(9).trim();
      const input = path.join(dir, "input.txt");
      const output = path.join(dir, "ch000.wav");
      const chunksDir = path.join(dir, "chunks");
      await writeFile(input, long, "utf-8");

      const count = spawnSync(python, ["-c", `
import json, sys
sys.path.insert(0, ${JSON.stringify(scriptPath(""))})
from synthesize_sr_tts import select_device, weight_dir
from sr_styletts2.serbian_tts import SerbianTTS
tts = SerbianTTS(model_dir=${JSON.stringify(scriptPath("sr_styletts2"))}, device=select_device(), weights_dir=weight_dir(True))
print(json.dumps(len(tts.phonemize(${JSON.stringify(long)}))))
`], { encoding: "utf-8", env: narratorEnv });
      expect(count.status, count.stderr).toBe(0);
      expect(Number(count.stdout.trim())).toBeGreaterThanOrEqual(2);

      const first = narrate(input, output, chunksDir);
      expect(first[0]).toEqual({ type: "chunks", total: 1 });
      expect(first.at(-1)?.type).toBe("done");
      expect(existsSync(`${output}.partial`)).toBe(false);
      const bytes = await readFile(output);
      const words = await timedWords(chunksDir, 1);
      expect(words.map((w) => w.text + w.after).join("")).toBe(long);
      expect(words.filter((w) => w.endMs > w.startMs).length / words.length).toBeGreaterThanOrEqual(0.85);
      const chunkFile = path.join(chunksDir, "chunk-001.wav");
      const written = (await stat(chunkFile)).mtimeMs;

      // Again on the same chunk files: nothing is rendered a second time — the chunk's file keeps
      // its writing time — and the chapter comes out byte for byte
      const second = narrate(input, output, chunksDir);
      expect(second.filter((e) => e.type === "progress")).toHaveLength(1);
      expect((await stat(chunkFile)).mtimeMs).toBe(written);
      expect(await readFile(output)).toEqual(bytes);
      expect(existsSync(`${output}.partial`)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 300_000);
});
```

- [ ] **Step 2: Download the weights through the bundle**

```bash
.venv/bin/python scripts/models.py --download serbian
.venv/bin/python scripts/models.py --status | python3 -c "import json,sys; print([b['installed'] for b in json.load(sys.stdin) if b['id']=='serbian'])"
```

Expected: progress JSON while it runs (~305 MB, once), then `[True]`. If the machine cannot
download (offline), stop and report — the weights-gated case will skip, and the audition-passage
run below cannot happen either.

Then prove the audition checkout's copy — which Task 4 copied byte-for-byte on the strength of
its `.revision` file — really is the pinned revision: the hub cache's blob names are sha256
hashes, so the checkout's hash must appear as a blob name.

```bash
HASH=$(shasum -a 256 data/auditions/sr-hr-2026-12-24/models/styletts2-76m-serbian/model.safetensors | cut -d' ' -f1)
echo "checkout: $HASH"
.venv/bin/python -c "
from pathlib import Path
from huggingface_hub.constants import HF_HUB_CACHE
blobs = {p.name for p in (Path(HF_HUB_CACHE) / 'models--adlinga--styletts2-76m-serbian' / 'blobs').glob('*')}
print('checkout hash is a hub blob:', '$HASH' in blobs)
"
```

Expected: `checkout hash is a hub blob: True`. If it is `False`, stop and report — the vendored
byte-identical files then describe a revision the checkout cannot prove it holds.

- [ ] **Step 3: Run the test and watch it fail**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-g2p.test.ts
```

Expected: the end-to-end cases fail because `scripts/synthesize_sr_tts.py` does not exist — the
spawns exit non-zero and the harness raises their stderr (`can't open file …`). The g2p cases from
Task 4 still pass.

- [ ] **Step 4: Write the narrator**

Create `scripts/synthesize_sr_tts.py` with exactly:

```python
#!/usr/bin/env python3
"""Serbian narrator: StyleTTS2-76M (adlinga/styletts2-76m-serbian), nine preset voices, 24 kHz.

The same contract as the other narrator scripts (synthesize_mms_tts.py): JSON events on stdout
(chunks, progress, done — plus a notice when a chunk had to be rewritten, and when a chunk will be
highlighted as a whole because its words could not be timed), chunks separated by \f in the input
file, audio streamed into <output>.partial and renamed when whole, resume from the chunk files,
HF_HUB_OFFLINE=1 set by the caller. Word timings come from the model's own per-phoneme durations:
scripts/sr_styletts2/timings.py places them, scripts/phoneme_words.py aligns the words on a
transliterated copy of the chunk's rewritten tokens so Cyrillic text places too, and timings.py
folds their times back onto the page's own tokens. No --speed: the model has no speed parameter.
"""

import argparse
import json
import os
import sys
import warnings
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

# The model's load prints two torch warnings on stderr, every run: weight_norm's FutureWarning and
# the LSTM dropout UserWarning (the predictor stacks dropout on a one-layer LSTM). The server
# buffers stderr and turns it into the job's error only on a non-zero exit, so they would sit at
# the top of every real failure's message. Silenced by message, never a blanket ignore.
warnings.filterwarnings("ignore", message=r"`torch\.nn\.utils\.weight_norm` is deprecated")
warnings.filterwarnings("ignore", message=r"dropout option adds dropout after all but last recurrent layer")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chunk_io import load_existing_chunk, read_chunks, write_chunk_manifest, write_chunk_words  # noqa: E402
# The repo and revision are models.py's alone — the bundle status and this narrator must name the
# same snapshot, or a status of "installed" could sit over a narrator that fails offline
from models import SR_REPO, SR_REVISION  # noqa: E402
from phoneme_words import chunk_words  # noqa: E402
from sr_styletts2.prepare_serbian_tts_g2p import latinize  # noqa: E402
from sr_styletts2.serbian_tts import SerbianTTS, VOICES  # noqa: E402
from sr_styletts2.text_guard import Unspeakable, rewrite_tokens, speakable  # noqa: E402
from sr_styletts2.timings import SAMPLES_PER_FRAME, key_text, page_words, timed_pieces, to_ipa  # noqa: E402

PAUSE_MS = 250
BREAK_MS = 500  # a chunk with nothing to say — a scene break — is this much silence
SEED = 0
MISSING = "The Serbian narrators are not downloaded — open the voice picker's Serbian pane and press Download (about 305 MB, once)"


def select_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def weight_dir(local_only: bool) -> Path:
    """The cached snapshot holding model.safetensors and the voice files, at the pinned revision.

    Every voice file is resolved, not just the one being read: SerbianTTS loads all nine styles,
    and a hand-run without HF_HUB_OFFLINE would otherwise download one voice and die with a raw
    file error on the second.
    """
    from huggingface_hub import hf_hub_download

    try:
        model_path = Path(hf_hub_download(SR_REPO, "model.safetensors", revision=SR_REVISION, local_files_only=local_only))
        for name in VOICES:
            hf_hub_download(SR_REPO, f"voices/{name}.safetensors", revision=SR_REVISION, local_files_only=local_only)
    except Exception as exc:
        raise RuntimeError(MISSING) from exc
    return model_path.parent


def main() -> None:
    parser = argparse.ArgumentParser(description="Synthesize Serbian text to WAV using StyleTTS2-76M")
    parser.add_argument("--input", required=True, help="Path to chunked input text file")
    parser.add_argument("--output", required=True, help="Path to output WAV file")
    parser.add_argument("--voice", required=True, help="Voice name (one of the nine preset voices)")
    parser.add_argument("--chunks-dir", default=None, help="Optional directory to persist per-chunk WAV previews")
    args = parser.parse_args()

    if args.voice not in VOICES:
        raise RuntimeError(f"Unsupported Serbian StyleTTS2 voice: {args.voice}")

    local_only = os.environ.get("HF_HUB_OFFLINE") == "1"
    device = select_device()
    if device.type == "cpu":
        torch.set_num_threads(min(4, torch.get_num_threads()))

    package_root = Path(__file__).resolve().parent / "sr_styletts2"
    tts = SerbianTTS(model_dir=package_root, device=device, weights_dir=weight_dir(local_only))
    sample_rate = tts.sample_rate

    def phonemize_word(token: str) -> str:
        # A word that fails alone has no phonemes to place; it costs its place, not the chunk
        try:
            return to_ipa(tts.g2p.phonemize_transcript(token, {}))
        except Exception:
            return ""

    def read(value):
        return tts.phonemize(value), tts.g2p.spoken_text(value)

    chunks = read_chunks(args.input)
    if args.chunks_dir:
        write_chunk_manifest(args.chunks_dir, chunks)
    print(json.dumps({"type": "chunks", "total": len(chunks)}), flush=True)

    if not chunks:
        raise RuntimeError("No audio chunks were produced")

    silence = np.zeros(int(sample_rate * PAUSE_MS / 1000), dtype=np.float32)
    # Streamed to disk rather than held: a long chapter's float32 audio runs to a gigabyte
    partial_output = args.output + ".partial"
    total_samples = 0
    out = sf.SoundFile(partial_output, "w", samplerate=sample_rate, channels=1, format="WAV")

    for index, chunk in enumerate(chunks, start=1):
        # A chunk spoken before word timings existed is spoken again; the model re-reads it in well under a second
        waveform = load_existing_chunk(args.chunks_dir, index, needs_words=True)
        if waveform is None:
            # One seed per chunk: a resumed run reads the same chapter the first one did
            torch.manual_seed(SEED + index)
            try:
                pieces, spoken, rewritten = speakable(chunk, read)
            except Unspeakable as exc:
                # The job's error must say which chunk of the chapter failed
                raise RuntimeError(f"Chunk {index}: {exc}") from exc
            if rewritten:
                print(json.dumps({"type": "notice", "message": f"Chunk {index} rewritten for the Serbian voice: {rewritten}"}), flush=True)
            words = []
            if not pieces:
                # Nothing in this chunk is there to say — a scene break, a line of punctuation. It is
                # a pause, not a failure: a chunk with no audio would leave the whole chapter without
                # a sync map (buildSyncMapFromChunks refuses a chunk of no length).
                waveform = np.zeros(int(sample_rate * BREAK_MS / 1000), dtype=np.float32)
            else:
                signal, records = tts.render(pieces, args.voice, with_timing=True)
                if device.type == "mps":
                    # Each chunk is a new shape, and the MPS allocator otherwise caches every freed buffer
                    torch.mps.empty_cache()
                waveform = signal.numpy()
                timed = timed_pieces(records)
                reason = ""
                if not timed:
                    # A wrong constant or a drifting model would do this to every chunk of every book,
                    # so the measurement is named rather than the conclusion claimed
                    frames = sum(sum(record.durations) for record in records)
                    samples = sum(record.samples for record in records)
                    reason = f"its {frames} frames of phonemes do not fit its {samples} samples at {SAMPLES_PER_FRAME} a frame"
                else:
                    try:
                        # Aligned on the rewritten tokens — the text the voice was given, word for word
                        # with what it speaks; Cyrillic Књига never equals Latin Knjiga by letter, so on
                        # a transliterated copy. Their times are folded back onto the page's own tokens,
                        # so the sync map carries the book's words: aligned on those directly, a word
                        # the rewrite inserted ("i po" for ½) can pair with a written "i" and take its
                        # time, and a token the rewrite dropped counts as a word that was not placed.
                        rewritten = rewrite_tokens(chunk)
                        aligned = chunk_words(key_text([token for token, _ in rewritten], latinize), spoken, phonemize_word, timed, sample_rate)
                        if aligned:
                            words = page_words(chunk.split(), rewritten, aligned)
                        else:
                            reason = "too few of its words matched the audio's phonemes"
                    except Exception as exc:  # timings are a bonus; a failure costs them, not the chapter
                        reason = f"aligning its words failed ({type(exc).__name__}: {exc})"
                        words = []
                if reason:
                    # On stdout with the other events: the server shows stderr only on a failed run
                    print(json.dumps({"type": "notice", "message": f"Chunk {index} will be highlighted as a whole, without word timings: {reason}"}), flush=True)

            # Written only when the chunk was spoken here: a chunk resumed from the directory keeps
            # the words it was given then
            if args.chunks_dir:
                os.makedirs(args.chunks_dir, exist_ok=True)
                sf.write(os.path.join(args.chunks_dir, f"chunk-{index:03d}.wav"), waveform, sample_rate)
                write_chunk_words(args.chunks_dir, index, words)

        out.write(waveform)
        total_samples += len(waveform)
        if index < len(chunks):
            out.write(silence)
            total_samples += len(silence)

        total_seconds = round(total_samples / sample_rate, 1)
        print(json.dumps({"type": "progress", "chunk": index, "totalChunks": len(chunks), "audioSeconds": total_seconds}), flush=True)

    out.close()
    os.replace(partial_output, args.output)
    total_seconds = round(total_samples / sample_rate, 1)
    print(json.dumps({"type": "done", "audioSeconds": total_seconds, "chunks": len(chunks)}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)
```

- [ ] **Step 5: Run the test again**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-g2p.test.ts
```

Expected: all cases pass, including the two end-to-end ones (two model loads — tens of seconds;
the timeouts cover them).

- [ ] **Step 6: Measure the first run in the shipping environment**

The audition's realtime figures came from its own venv, not from the environment this plan ships
in. Record what the main `.venv` actually does, so Task 9's table and Task 10's prose name a
measured environment instead of a borrowed one:

```bash
HF_HUB_OFFLINE=1 .venv/bin/python - <<'PY'
import sys, time
from pathlib import Path
import numpy as np
import torch
import transformers
sys.path.insert(0, "scripts")
from synthesize_sr_tts import select_device, weight_dir
from sr_styletts2.serbian_tts import SerbianTTS

print("torch", torch.__version__, "| transformers", transformers.__version__, "| numpy", np.__version__)
device = select_device()
started = time.perf_counter()
tts = SerbianTTS(model_dir=Path("scripts/sr_styletts2"), device=device, weights_dir=weight_dir(True))
print(f"load {time.perf_counter() - started:.2f}s on {device}")
audio = 0.0
for label, text in (("first call", "Књига је написана 1943. године у Београду, граду на две реке."),
                    ("warm call", "Књига је написана 1943. године у Новом Саду, граду на Дунаву.")):
    torch.manual_seed(0)
    started = time.perf_counter()
    signal, _records = tts.render(tts.phonemize(text), "dragana", with_timing=True)
    elapsed = time.perf_counter() - started
    audio = len(signal) / tts.sample_rate
    print(f"{label}: {elapsed:.2f}s for {audio:.2f}s of audio ({audio / elapsed:.1f}x realtime)")
PY
```

Expected: `torch 2.13.0 | transformers 4.57.6 | numpy 1.26.4`, load ~7.8 s, and the controller's
reference run measured 6.9× realtime on the first call (MPS warm-up included) and 20.3× warm.
Record what this run prints; keep the versions with the numbers. If the model fails to load or
renders here, stop and report — the whole plan's premise is that it runs in this environment.

- [ ] **Step 7: Run the audition passages, both scripts**

Chunk a passage the way the server will (`tts-chunks.ts` has no imports, so node runs it
directly — Node 22.22 strips types by default), then narrate it. The scratch directories are
removed first, so a re-run after a code fix never resumes from another build's chunks:

```bash
rm -rf /tmp/sr-cyrl-chunked.txt /tmp/sr-cyrl.wav /tmp/sr-cyrl-chunks
PASSAGE=data/auditions/sr-hr-2026-12-24/passages/sr-cyrl.txt \
OUT=/tmp/sr-cyrl-chunked.txt \
node --input-type=module -e '
import { readFileSync, writeFileSync } from "node:fs";
import { chunkTextForTts } from "./packages/server/src/lib/tts-chunks.ts";
const chunks = chunkTextForTts(readFileSync(process.env.PASSAGE, "utf-8"), { maxChars: 180, minChars: 40 });
writeFileSync(process.env.OUT, chunks.join("\f"));
console.log(`${chunks.length} chunks`);
'
HF_HUB_OFFLINE=1 .venv/bin/python scripts/synthesize_sr_tts.py \
  --input /tmp/sr-cyrl-chunked.txt --output /tmp/sr-cyrl.wav --voice dragana --chunks-dir /tmp/sr-cyrl-chunks
```

Expected: `{"type": "chunks", "total": N}`, then a `progress` line per chunk, then
`{"type": "done", …}`; `/tmp/sr-cyrl.wav` exists. Then repeat with `sr-latn.txt` →
`/tmp/sr-latn-chunked.txt` / `/tmp/sr-latn.wav` / `/tmp/sr-latn-chunks`. Then show the timings
beside the audio:

```bash
python3 -c 'import json; words = json.load(open("/tmp/sr-cyrl-chunks/chunk-001.words.json")); placed = [w for w in words if w["endMs"] > w["startMs"]]; print(f"{len(placed)} of {len(words)} words placed"); print(words[:3])'
```

Expected: most words placed; the first entries carry Cyrillic `text` with ms ranges. If a chunk's
word timings are missing (`words` empty) or the placed share is far below 0.85, print the
narrator's stderr and stop — that is a real defect in the timing chain, not something to tune
around.

- [ ] **Step 8: Repo checks**

```bash
pnpm lint
pnpm typecheck
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/sr-text-guard.test.ts src/lib/sr-timings.test.ts src/lib/sr-g2p.test.ts
```

Expected: lint `0 errors`; typecheck exit 0; all three files pass.

---

### Task 7: Server wiring

`lib/voice-catalog.ts` gains the nine voices and the prefix row; `lib/tts.ts` gains the engine,
its chunk limits, the `notice` event and the preview branch; `lib/mcp-server.ts` names the
Serbian narrators in `list_voices`. The dispatch passes no `pythonBin` (the main environment) and
no `--speed`.

**Corrected 2026-12-25, after the review (Approved; six Minors, all closed).** `SR_CHUNKS` is not
exported — Task 8 cannot import the server's `tts.ts` and never needed it. Before each of the two
engine if-chains' fallthroughs there is now a `never` check, as AGENTS.md asks: a union member
added without a branch fails the build instead of running MMS or previewing in Bulgarian (the
first attempt failed typecheck itself — in `getPreviewTextForVoice` the fallthrough serves three
Bulgarian engines, MMS, BgTTS and Piper — which is the check doing its job). The
`document-narration.test.ts` line is gone: `voiceLabel` answers "Dragana" through its default
branch too, so it could not fail. The dispatch test gains an abort case and a typed spawn mock
with guarded reads in place of casts; `voice-catalog.test.ts` pins the prefix row by
`engineForVoiceId`, which only the row answers. The code blocks below show the brief as it was
dispatched; the tree is the truth for these six.

**Files:**
- Modify: `packages/server/src/lib/voice-catalog.ts`
- Modify: `packages/server/src/lib/tts.ts`
- Modify: `packages/server/src/lib/mcp-server.ts`
- Test: `packages/server/src/lib/tts-sr-dispatch.test.ts` (new)
- Test (extend): `packages/server/src/lib/tts.test.ts`, `packages/server/src/lib/voice-catalog.test.ts`,
  `packages/server/src/lib/paths.test.ts`, `packages/server/src/lib/document-narration.test.ts`,
  `packages/server/src/mcp-routes.test.ts`

**Interfaces:**
- Consumes: `scripts/synthesize_sr_tts.py` (Task 6), the `serbian` bundle id (Task 5).
- Produces (Task 8): `ENGINE_PREFIXES` row and `narratorVoices` entries the web picker reads.

- [ ] **Step 1: Write the failing dispatch test**

Create `packages/server/src/lib/tts-sr-dispatch.test.ts`:

```ts
import { EventEmitter } from "node:events";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type MockProc = EventEmitter & {
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: ReturnType<typeof vi.fn>;
};

const { mockWriteFile, mockRm, mockSpawn, procs } = vi.hoisted(() => ({
  // The two arguments are typed so the test can read the chunk text back off `mock.calls`
  mockWriteFile: vi.fn(async (_path: string, _data: string) => {}),
  // tts.ts calls rm on every non-zero close, to take the .partial file away — the failure case
  // below reaches it, so the mock has to provide it.
  mockRm: vi.fn(async () => {}),
  procs: [] as MockProc[],
  mockSpawn: vi.fn((_cmd: string, _args: string[], _options: { env: Record<string, string> }) => {
    const stdout = new EventEmitter();
    const stderr = new EventEmitter();
    const proc = new EventEmitter() as MockProc;

    proc.stdout = stdout;
    proc.stderr = stderr;
    proc.kill = vi.fn();

    procs.push(proc);
    return proc;
  }),
}));

vi.mock("node:fs/promises", () => ({
  writeFile: mockWriteFile,
  rm: mockRm,
}));

vi.mock("node:child_process", () => ({
  spawn: mockSpawn,
}));

vi.mock("node:readline", () => ({
  createInterface: ({ input }: { input: EventEmitter }) => ({
    on(event: string, callback: (line: string) => void) {
      input.on(event, callback);
      return this;
    },
    close() {},
  }),
}));

vi.mock("./kokoro.ts", () => ({
  synthesize: vi.fn(async () => {}),
  KokoroAbortedError: class KokoroAbortedError extends Error {},
}));

import { env } from "../env.ts";
import { synthesize, TtsAbortedError } from "./tts.ts";

async function flushAsyncWork() {
  await new Promise((resolve) => setImmediate(resolve));
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

// One sentence of exactly n characters, no terminator inside — the chunker's sentences are cut
// at [/.!?], so a length is only predictable with the "." at the end and nothing else
function sentenceOf(n: number): string {
  return "Књига".repeat(Math.ceil((n - 1) / 5)).slice(0, n - 1) + ".";
}

describe("tts Serbian StyleTTS2 dispatcher", () => {
  beforeEach(() => {
    mockSpawn.mockClear();
    mockWriteFile.mockClear();
    mockRm.mockClear();
    procs.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs the Serbian script on the main Python env, with no --speed and the Serbian chunk limits", async () => {
    const log = vi.fn(async () => {});
    // 240 characters in one sentence: SENTENCE_CHUNKS (240) would keep it whole, SR_CHUNKS (180) splits it
    const inputText = "Књига ".repeat(40);

    const run = synthesize({
      inputText,
      outputPath: "/tmp/out.wav",
      voice: "sr-styletts2:dragana",
      speed: 1,
      log,
    });

    await flushAsyncWork();

    expect(log).toHaveBeenCalledWith("Starting Serbian StyleTTS2 synthesis (40 words, voice: dragana, fixed speed)");
    expect(mockSpawn).toHaveBeenCalledTimes(1);
    const spawnCall = mockSpawn.mock.calls[0];
    if (!spawnCall) throw new Error("the script was not spawned");
    const [cmd, spawnArgs, options] = spawnCall;
    expect(cmd).toBe(path.join(env.CONDA_ENV_PATH, "python"));
    expect(spawnArgs[0]).toMatch(/synthesize_sr_tts\.py$/);
    expect(spawnArgs).toContain("dragana");
    expect(spawnArgs.join(" ")).not.toContain("--speed");
    expect(options.env.HF_HUB_OFFLINE).toBe("1");
    const writeCall = mockWriteFile.mock.calls[0];
    if (!writeCall) throw new Error("the chunk text was not written");
    expect(writeCall[1]).toContain("\f");

    procs[0]?.stdout.emit("line", JSON.stringify({ type: "chunks", total: 2 }));
    procs[0]?.stdout.emit("line", JSON.stringify({ type: "notice", message: "Chunk 1 rewritten for the Serbian voice: 🚗 dropped" }));
    procs[0]?.stdout.emit("line", JSON.stringify({ type: "progress", chunk: 1, totalChunks: 2, audioSeconds: 1 }));
    procs[0]?.stdout.emit("line", JSON.stringify({ type: "done", audioSeconds: 2, chunks: 2 }));
    procs[0]?.emit("close", 0);
    await run;
    expect(log).toHaveBeenCalledWith("Chunk 1 rewritten for the Serbian voice: 🚗 dropped");
    expect(log).toHaveBeenCalledWith("Synthesis complete — 2s of audio in 2 chunks");
  });

  it("fails with the script's missing-weights message on stderr", async () => {
    const run = synthesize({
      inputText: "Књига је на столу.",
      outputPath: "/tmp/out.wav",
      voice: "sr-styletts2:dragana",
      speed: 1,
    });
    await flushAsyncWork();
    procs[0]?.stderr.emit("line", "Error: The Serbian narrators are not downloaded — open the voice picker's Serbian pane and press Download (about 305 MB, once)");
    procs[0]?.emit("close", 1);
    await expect(run).rejects.toThrow(/Serbian narrators are not downloaded/);
  });

  it("stops on an abort signal and takes the partial file away", async () => {
    const controller = new AbortController();
    const run = synthesize({
      inputText: "Књига је на столу.",
      outputPath: "/tmp/out.wav",
      voice: "sr-styletts2:dragana",
      speed: 1,
      signal: controller.signal,
    });
    await flushAsyncWork();
    const proc = procs[0];
    if (!proc) throw new Error("the script was not spawned");

    controller.abort();
    expect(proc.kill).toHaveBeenCalledWith("SIGKILL");
    // The kill makes the real process close; the mock has to be told
    proc.emit("close", null);
    await expect(run).rejects.toThrowError(TtsAbortedError);
    // The script streams into <output>.partial and renames it only when the chapter is whole
    expect(mockRm).toHaveBeenCalledWith("/tmp/out.wav.partial", { force: true });
  });

  it("refuses a voice that is not one of the nine before spawning", async () => {
    await expect(synthesize({
      inputText: "Књига је на столу.",
      outputPath: "/tmp/out.wav",
      voice: "sr-styletts2:nobody",
      speed: 1,
    })).rejects.toThrow(/Unsupported voice ID/);
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  async function chunksFor(inputText: string): Promise<string[]> {
    const run = synthesize({
      inputText,
      outputPath: "/tmp/out.wav",
      voice: "sr-styletts2:dragana",
      speed: 1,
      log: vi.fn(async () => {}),
    });
    await flushAsyncWork();
    const proc = procs.at(-1);
    if (!proc) throw new Error("the script was not spawned");
    proc.stdout.emit("line", JSON.stringify({ type: "chunks", total: 1 }));
    proc.stdout.emit("line", JSON.stringify({ type: "done", audioSeconds: 1, chunks: 1 }));
    proc.emit("close", 0);
    await run;
    const writeCall = mockWriteFile.mock.calls.at(-1);
    if (!writeCall) throw new Error("the chunk text was not written");
    return String(writeCall[1]).split("\f");
  }

  it("pins this engine's own chunk limits: the 180 cap and the 40 floor", async () => {
    // The cap is only measurable through a join, and a join is attempted only while one sentence
    // is short (under the floor) — so the three cases that measure a join carry a 39-character
    // sentence; the fourth, 40 and 40, pins the floor from the other side. Under SENTENCE_CHUNKS
    // (240) the 181-character join would merge into one chunk, and a floor of PARAGRAPH_CHUNKS'
    // 1000 would merge the two 40s — both fail these pins.
    const atTheCap = await chunksFor(`${sentenceOf(39)} ${sentenceOf(140)}`); // 39 + 1 + 140 = 180
    expect(atTheCap).toHaveLength(1);
    const overTheCap = await chunksFor(`${sentenceOf(39)} ${sentenceOf(141)}`); // 181: one over
    expect(overTheCap).toHaveLength(2);
    const underTheFloor = await chunksFor(`${sentenceOf(39)} ${sentenceOf(39)}`); // both short: they join
    expect(underTheFloor).toHaveLength(1);
    const atTheFloor = await chunksFor(`${sentenceOf(40)} ${sentenceOf(40)}`); // neither is short: they stay
    expect(atTheFloor).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Watch it fail**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tts-sr-dispatch.test.ts
```

Expected: the first two cases fail — `parseTtsVoice` throws `Unsupported voice ID` today, so the
first case fails on the `Starting …` assertion (never reached) and the third case **passes**
already (the rejection message matches). If all three fail for the parse reason, that is fine —
the point is they fail before the wiring lands.

- [ ] **Step 3: Wire `voice-catalog.ts`**

Change 1 — immediately **above** the `narratorVoices` array (which spreads them, so they must be
defined first), add:

```ts
// adlinga/styletts2-76m-serbian at a pinned revision: nine preset voices in the model's own
// order. No gender is published for them, and none is guessed from a name.
export const SR_VOICES = [
  "dragana",
  "fisherman",
  "businessman",
  "student",
  "vendor",
  "librarian",
  "girl",
  "instructor",
  "presenter",
] as const;

export const serbianVoices: Voice[] = SR_VOICES.map((name) => ({
  id: `sr-styletts2:${name}`,
  label: name.charAt(0).toUpperCase() + name.slice(1),
  gender: null,
  grade: "76M",
  supportsSpeed: false,
  note: "StyleTTS2-76M",
  language: "sr",
}));
```

Change 2 — `narratorVoices` gains them at the end:

```ts
export const narratorVoices: Voice[] = [
  { id: "bg-mms:bul", label: "MMS Bulgarian (Meta)", gender: null, grade: "VITS", supportsSpeed: false, note: "Meta MMS" },
  { id: "bg-piper:dimitar", label: "Dimitar (Piper)", gender: "M", grade: "VITS", supportsSpeed: true, note: "Piper, CPU", requiresEngine: "piper" },
  { id: "bg-bgtts:female", label: "BgTTS-38M female", gender: "F", grade: "38M", supportsSpeed: false, note: "BgTTS-38M V2, CPU", requiresEngine: "bgtts" },
  { id: "bg-bgtts:male", label: "BgTTS-38M male", gender: "M", grade: "38M", supportsSpeed: false, note: "BgTTS-38M V2, CPU", requiresEngine: "bgtts" },
  { id: "bg-bgtts:male2", label: "BgTTS-38M male 2", gender: "M", grade: "38M", supportsSpeed: false, note: "BgTTS-38M V2, CPU", requiresEngine: "bgtts" },
  ...serbianVoices,
];
```

Change 3 — `ENGINE_PREFIXES` gains its row before the `bg-` catch-all:

```ts
  { prefix: "bg-piper:", engine: "narrators", supportsSpeed: true },
  { prefix: "sr-styletts2:", engine: "narrators", supportsSpeed: false },
  { prefix: "bg-", engine: "narrators", supportsSpeed: false },
```

Change 4 — `languageOfStaticVoice` answers for the prefix:

```ts
export function languageOfStaticVoice(voiceId: string): string {
  if (voiceId.startsWith("bg-")) return "bg";
  if (voiceId.startsWith("sr-styletts2:")) return "sr";
  if (voiceId.startsWith("kokoro:")) {
    return KOKORO_LANGUAGE_BY_PREFIX[voiceId.charAt("kokoro:".length)] ?? "en";
  }
  return "en";
}
```

Change 5 — `voiceHasWordTiming`'s first branch and its comment:

```ts
  // The Serbian StyleTTS2 narrators come from their per-phoneme durations the way Piper's do.
  // Pocket, MMS and the macOS voices give chunk boundaries only.
  export function voiceHasWordTiming(voiceId: string, language?: string | null): boolean {
    if (voiceId.startsWith("bg-piper:") || voiceId.startsWith("bg-bgtts:") || voiceId.startsWith("loudkit:") || voiceId.startsWith("sr-styletts2:")) return true;
```

(only the `if` line changes inside the function; the two comment sentences above it are added to
the existing comment block — the first sentence replaces the old "Pocket, MMS and the macOS
voices give chunk boundaries only." line's position, so the comment reads: the existing
paragraph, then `// The Serbian StyleTTS2 narrators come from their per-phoneme durations the way
Piper's do. Pocket, MMS and the macOS voices give chunk boundaries only.` as its final two lines.)

- [ ] **Step 4: Wire `tts.ts`**

Change 1 — the tts-chunks import gains the type:

```ts
import { chunkTextForTts, SENTENCE_CHUNKS, type ChunkLimits } from "./tts-chunks.ts";
```

Change 2 — the voice-catalog import gains `SR_VOICES`:

```ts
import { ENGINE_PREFIXES, loudkitVoiceLanguage, SR_VOICES, type LocalEngine } from "./voice-catalog.ts";
```

Change 3 — after `const LOUDKIT_SCRIPT = …`:

```ts
const SR_SCRIPT = scriptPath("synthesize_sr_tts.py");
```

Change 4 — after `const BULGARIAN_PREVIEW_TEXT = …`:

```ts
// The model's context is 254 phonemes; a standard 240-character Cyrillic chunk transliterates to
// more than that, so this engine chunks at 180 characters. Its own limits, no other engine's.
export const SR_CHUNKS: ChunkLimits = { maxChars: 180, minChars: 40 };
```

Change 5 — after `const BG_PIPER_VOICES = …`:

```ts
const SR_STYLETTS2_VOICES = new Set<string>(SR_VOICES);
```

(`Set<string>`, not `Set(SR_VOICES)`: on an `as const` tuple the inferred element type is the
union of the nine literals, and `parseTtsVoice` calls `.has(voice)` with a plain `string`.)

Change 6 — `ParsedTtsVoice`'s engine union:

```ts
type ParsedTtsVoice = {
  engine: "kokoro" | "bg-mms" | "bg-bgtts" | "bg-piper" | "sr-styletts2" | "say" | "cartesia" | "elevenlabs" | "pocket" | "loudkit";
  voice: string;
  raw: string;
};
```

Change 7 — in `parseTtsVoice`, after the `bg-piper` branch:

```ts
  if (rawVoice.startsWith("sr-styletts2:")) {
    const voice = rawVoice.slice("sr-styletts2:".length);
    if (!SR_STYLETTS2_VOICES.has(voice)) {
      throw new Error(`Unsupported voice ID: ${rawVoice}`);
    }
    return { engine: "sr-styletts2", voice, raw: rawVoice };
  }
```

Change 8 — in `getPreviewTextForVoice`, before the final `return BULGARIAN_PREVIEW_TEXT;`:

```ts
  if (resolved.engine === "sr-styletts2") {
    return previewTextFor("sr");
  }
```

Change 9 — in `synthesize`, before the final (bg-mms fallthrough) call:

```ts
  if (resolved.engine === "sr-styletts2") {
    await synthesizeChunkedBackend({
      backendName: "Serbian StyleTTS2",
      scriptPath: SR_SCRIPT,
      inputText,
      outputPath,
      voice: resolved.voice,
      speed,
      chunkPreviewDir,
      chunkPreviewUrlBase,
      chunkLimits: SR_CHUNKS,
      log,
      onProgress,
      signal,
    });
    return;
  }
```

(no `pythonBin` — the main environment; no `extraArgs`, so no `--speed`.)

Change 10 — `synthesizeChunkedBackend` takes chunk limits:

```ts
async function synthesizeChunkedBackend({
  backendName,
  scriptPath,
  pythonBin: pythonBinOverride,
  missingHint,
  inputText,
  outputPath,
  voice,
  extraArgs = [],
  speedLabel = "fixed speed",
  chunkPreviewDir = null,
  chunkPreviewUrlBase = null,
  chunkLimits = SENTENCE_CHUNKS,
  log = noopLog,
  onProgress = noopProgress,
  signal,
}: SynthesizeOptions & {
  backendName: string;
  scriptPath: string;
  pythonBin?: string;
  /** Said instead of a bare ENOENT when the engine's own venv was never built. */
  missingHint?: string;
  extraArgs?: string[];
  speedLabel?: string;
  chunkLimits?: ChunkLimits;
}): Promise<void> {
  const chunks = chunkTextForTts(inputText, chunkLimits);
```

(the destructure gains `chunkLimits = SENTENCE_CHUNKS,`; the type gains the optional field; the
`chunkTextForTts` call at what is line 476 today uses `chunkLimits` instead of `SENTENCE_CHUNKS`.)

Change 11 — the stdout handler relays a `notice` event to the log, after the `done` branch:

```ts
        } else if (data.type === "notice") {
          void log(data.message);
        }
```

- [ ] **Step 5: Wire `mcp-server.ts`**

In the `list_voices` description (the string starting "Every narrator voice this installation can
use…"), change the two sentences — as they stand after the final review, which reworded the
Serbian clause:

```ts
        "Every narrator voice this installation can use, with the language each reads: local engines (Kokoro, Pocket TTS, loudkit once downloaded, the Bulgarian narrators — BgTTS-38M, Piper, MMS — the Serbian StyleTTS2 narrators, which need their bundle: the app's voice picker downloads it, or start_download {kind: \"bundle\", id: \"serbian\"}, installed macOS voices) " +
        "and whether its recordings carry word timing (wordTiming: true — words light up as read, and two-language reading links words; false means sentence level: Kokoro's Mandarin voices, Pocket, MMS and macOS voices; Kokoro's other languages, Piper, BgTTS, loudkit and the Serbian StyleTTS2 narrators time words). " +
```

**Final review, 2026-12-25 — the Serbian clause said "once downloaded", and nothing here gates
them.** `lib/voice-list.ts` filters by `requiresEngine` only and the narrators carry none, so a
caller was offered nine voices and then met the missing-weights failure. The words now say they
need their bundle and name both ways to get it, as the Bulgarian narrators are described; no gate
was added (the MMS voice has none either), and `docs/mcp.md`'s row says the same.

- [ ] **Step 6: Run the dispatch test**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tts-sr-dispatch.test.ts
```

Expected: all five cases pass — three when this was written; the final review of the whole
feature added one that pins this engine's own chunk limits, because the file proved only that
the cap was under 240 and pinned no floor at all (2026-12-25). The cap is measurable only
through a join, and `mergeShortUnits` joins only while one sentence is under the floor, so the
case carries a 39-character sentence in it: 39 + 140 is 180 and joins, 39 + 141 is 181 and does
not, 39 + 39 joins and 40 + 40 does not.

- [ ] **Step 7: Extend the other server tests**

In `packages/server/src/lib/tts.test.ts`:

inside `describe("parseTtsVoice")`, after the BgTTS/Piper case:

```ts
  it("parses the nine Serbian StyleTTS2 narrators and refuses others under the prefix", () => {
    for (const voice of ["dragana", "fisherman", "businessman", "student", "vendor", "librarian", "girl", "instructor", "presenter"]) {
      expect(parseTtsVoice(`sr-styletts2:${voice}`)).toEqual({ engine: "sr-styletts2", voice, raw: `sr-styletts2:${voice}` });
    }
    expect(() => parseTtsVoice("sr-styletts2:")).toThrow(/unsupported voice/i);
    expect(() => parseTtsVoice("sr-styletts2:someone-else")).toThrow(/unsupported voice/i);
  });
```

inside `describe("getPreviewTextForVoice")`, after the Serbian/Croatian sentence case:

```ts
  it("previews a Serbian narrator in Serbian without being asked for a language", async () => {
    expect(await getPreviewTextForVoice("sr-styletts2:dragana")).toMatch(/тихом пролећном јутру/);
  });
```

inside `describe("voiceSupportsSpeed")`, after the MMS case:

```ts
  it("disables speed control for the Serbian StyleTTS2 narrators, which have no speed parameter", () => {
    expect(voiceSupportsSpeed("sr-styletts2:dragana")).toBe(false);
  });
```

In `packages/server/src/lib/voice-catalog.test.ts`, extend the import to
`{ clampSpeed, elevenlabsVoiceToEntry, engineForVoiceId, languageOfStaticVoice, speedRangeFor, voiceCoversLanguage, voiceHasWordTiming, voiceIsForeignIn }` and add to `describe("voiceHasWordTiming")`:

```ts
    expect(voiceHasWordTiming("sr-styletts2:dragana", "sr")).toBe(true);
```

and a new describe at the end:

```ts
describe("the Serbian StyleTTS2 narrators", () => {
  it("are filed under Serbian and answer for their prefix", () => {
    expect(languageOfStaticVoice("sr-styletts2:dragana")).toBe("sr");
    // The prefix row carries no speed-range override (the engine takes no speed), so every
    // assertion through speedRangeFor is the fallback by construction and pins nothing — the
    // row itself is pinned here, by what only it says
    expect(engineForVoiceId("sr-styletts2:dragana")).toBe("narrators");
  });
});
```

(The describe as it stands. It first asserted `speedRangeFor("sr-styletts2:dragana")` against the
fallback range, a line that passed whether or not the row existed; the final review removed it —
the row carries no speed-range override, the engine takes no speed — so the row is pinned by what
only it says, `engineForVoiceId`.)

In `packages/server/src/lib/paths.test.ts`, add `"synthesize_sr_tts.py",` to the `SPAWNED` array
(after `"synthesize_mms_tts.py",`) — the test that every spawned script exists and resolves.

In `packages/server/src/lib/document-narration.test.ts`, inside the `voiceLabel` case, after the
Piper line (`expect(voiceLabel("bg-piper:dimitar")).toBe("Dimitar (Piper)");`, line 21):

```ts
    expect(voiceLabel("sr-styletts2:dragana")).toBe("Dragana");
```

In `packages/server/src/mcp-routes.test.ts`, inside `it("lists voices across static and live
engines and filters by language")`, before its final `expect(all.find(…))` line:

```ts
    const serbian = parse(await client.callTool({ name: "list_voices", arguments: { language: "sr" } }));
    const srIds = serbian.map((v: { id: string }) => v.id);
    expect(srIds).toContain("sr-styletts2:dragana");
    expect(serbian.find((v: { id: string }) => v.id === "sr-styletts2:dragana"))
      .toMatchObject({ language: "sr", wordTiming: true, supportsSpeed: false, engine: "narrators", native: true });
```

- [ ] **Step 8: Run the extended tests**

```bash
cd packages/server && DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm exec vitest run src/lib/tts.test.ts src/lib/tts-sr-dispatch.test.ts src/lib/voice-catalog.test.ts src/lib/paths.test.ts src/lib/document-narration.test.ts src/mcp-routes.test.ts
```

Expected: all pass. If `mcp-routes.test.ts`'s `bundles[0]` assertion ever fails, the cause is
elsewhere — that file mocks `listModelBundles`, so its assertion sees only the extraction bundle.

- [ ] **Step 9: Full server suite and repo checks**

```bash
DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm --filter @libratory/server test
pnpm lint
pnpm typecheck
```

Expected: server tests all passing except the file that skips without its private fixture
(`ocr-llm-bg-scan.test.ts`); lint `0 errors`; typecheck exit 0.

---

### Task 8: Web wiring

**Note from Task 5's review, 2026-12-25 — before adding the Serbian notice.** Bundle ids are bare `string`
end to end (`packages/server/src/lib/model-bundles.ts` and `packages/web/src/components/ModelBundleNotice.tsx`),
so a typo in `id="serbian"` would compile and leave the gate open. Make the id a union of the four bundle
ids on both sides in this task, the way `AGENTS.md` asks of every union a schema already has.


The picker groups by provider finer than `engine`, so the Serbian narrators get their own group
label; the provider order puts them after the Bulgarian ones; the Serbian pane shows the bundle
notice beside the Bulgarian one.

**Corrected 2026-12-25, after execution and review.** The union reaches both wires: `MODEL_BUNDLE_IDS
as const` in `model-bundles.ts` drives `z.enum` on the tRPC `models.download` input
(`routes/models.ts`) and a guarded lookup in the MCP `start_download` tool — which, measured,
started a download of nothing for a typo'd id — and `startBundleDownload` takes `ModelBundleId`.
The test calls `providerOfVoice({ id: "sr-styletts2:dragana" })`: the function's signature is
`Pick<Voice, "id">`, so the bare string below was a `TypeError`. And the RED the brief predicts
for the voices case no longer happens once Task 7's catalog is in the tree — only the provider
case fails first.

**The review (Needs fixes; one Important, three Minor; all closed 2026-12-25).** The union now
reaches the last place it was a `string`: `whenBundleInstalled`'s callback and the worker's
`requeueWaitingWork` take `ModelBundleId`, so a typo in the requeue comparison fails typecheck
(proven with `"serach"`). `model-bundles.test.ts` asserts the TypeScript list and the Python
table's ids are the same set, both ways, instead of carrying a copy; the MCP test's mock takes the
real constant through `importOriginal`, and its case asserts `startBundleDownload` was called with
`"serbian"`. The notice's spacing lives on `ModelBundleNotice`'s new `className`, so a wrapper no
longer keeps a 12 px margin once the bundle is installed and the notice renders nothing.

**Files:**
- Modify: `packages/web/src/lib/voices.ts`
- Modify: `packages/web/src/components/voice-picker/VoiceLibraryModal.tsx`
- Test: `packages/web/src/lib/voices.test.ts` (extend)

**Interfaces:**
- Consumes: `voice-catalog.ts`'s `serbianVoices` (Task 7).
- Produces: nothing beyond the UI.

- [ ] **Step 1: Write the failing test**

In `packages/web/src/lib/voices.test.ts`, extend the import to
`{ getVoiceLabel, languageCodeFromName, languageLabel, providerOfVoice, PROVIDER_ORDER, staticVoices, voiceMissingEngine, type Voice }` and add at the end of the file:

```ts
describe("the Serbian narrators", () => {
  it("are their own provider, right after the Bulgarian ones", () => {
    expect(providerOfVoice("sr-styletts2:dragana")).toBe("Serbian narrators");
    expect(PROVIDER_ORDER.indexOf("Serbian narrators")).toBe(PROVIDER_ORDER.indexOf("Bulgarian narrators") + 1);
  });

  it("list the nine voices under Serbian, without gender and without speed", () => {
    const serbian = staticVoices.filter((v) => v.id.startsWith("sr-styletts2:"));
    expect(serbian.map((v) => v.id)).toEqual([
      "sr-styletts2:dragana", "sr-styletts2:fisherman", "sr-styletts2:businessman", "sr-styletts2:student",
      "sr-styletts2:vendor", "sr-styletts2:librarian", "sr-styletts2:girl", "sr-styletts2:instructor", "sr-styletts2:presenter",
    ]);
    for (const voice of serbian) {
      expect(voice.language).toBe("sr");
      expect(voice.gender).toBeNull();
      expect(voice.supportsSpeed).toBe(false);
    }
    expect(getVoiceLabel("sr-styletts2:dragana")).toBe("Dragana");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
pnpm --filter @libratory/web exec vitest run src/lib/voices.test.ts
```

Expected: the first case fails (`providerOfVoice` answers "Kokoro" for the id) and the second
finds no voices. TypeScript errors in the test file do not stop vitest from running it.

- [ ] **Step 3: Wire `voices.ts`**

Change 1 — `providerOfVoice` gains its line after the `bg-` check:

```ts
export function providerOfVoice(voice: Pick<Voice, "id">): string {
  if (voice.id.startsWith("bg-")) return "Bulgarian narrators";
  if (voice.id.startsWith("sr-styletts2:")) return "Serbian narrators";
  if (voice.id.startsWith("pocket:")) return "Pocket TTS";
  if (voice.id.startsWith("loudkit:")) return "loudkit";
  if (voice.id.startsWith("say:")) return "macOS system";
  if (voice.id.startsWith("cartesia:")) return "Cartesia";
  if (voice.id.startsWith("elevenlabs:")) return "ElevenLabs";
  return "Kokoro";
}
```

Change 2 — the order:

```ts
export const PROVIDER_ORDER = ["Kokoro", "Pocket TTS", "loudkit", "Bulgarian narrators", "Serbian narrators", "macOS system", "Cartesia", "ElevenLabs"];
```

Change 3 — the picker's group label and its comment:

```ts
// Kokoro encodes language in the voice prefix; the narrator models read Bulgarian and Serbian.
const voiceGroups: VoiceGroup[] = [
  ...kokoroVoiceGroups,
  { label: "Narrators", voices: narratorVoices },
  { label: "loudkit", voices: loudkitVoices },
];
```

- [ ] **Step 4: Wire `VoiceLibraryModal.tsx`**

Immediately after the Bulgarian notice block (the `{language === "bg" && ( … )}` block at what is
lines 432–435 today), add:

```tsx
                  {language === "sr" && (
                    <div className="mx-1 mb-3 space-y-2">
                      <ModelBundleNotice id="serbian" verb="Narrating in Serbian" />
                    </div>
                  )}
```

The `id="serbian"` matches the bundle id from Task 5; the verb matches the Bulgarian notice's
register.

- [ ] **Step 5: Run the test again**

```bash
pnpm --filter @libratory/web exec vitest run src/lib/voices.test.ts
```

Expected: all cases pass.

- [ ] **Step 6: Web suite and repo checks**

```bash
pnpm --filter @libratory/web test
pnpm lint
pnpm typecheck
```

Expected: web tests all passing; lint `0 errors`; typecheck exit 0.

---

### Task 9: The placement measurement

The spec's test requirement: over the audition's Serbian passages and the two public-domain
Wikisource prose pieces (already fetched as `sr-stradija.txt` and `sr-vodja.txt`), the share of
words placed is reported, the way Piper's "120 of 120 real Bulgarian chunks placed" was. The
measurement is a development script, never imported by product code; the numbers land in the
vendored README.

**Corrected 2026-12-25, after Task 6's review and the guard's second review.** The script speaks
every chunk through the narrator's own chain — `speakable` → `render` → `timed_pieces` →
`chunk_words` on the *rewritten* tokens → `page_words` — so what it measures is what ships; its
first version re-implemented the alignment on the chunk's own tokens, which is exactly the guess
`rewrite_tokens` replaced. Words placed and the share count the page's own tokens; matched share is
reported over the rewritten tokens, with its own denominator. It also times itself, per passage,
because Task 6's realtime figures were taken while a test suite ran on the same GPU: this run
is made with nothing else on the machine's GPU, and its numbers are the ones the README carries.

**Measured 2026-12-25, alone on the GPU (an Apple M5).** The script below differs from the brief's
first version in the places its review named, each measured first: it calls `torch.mps.empty_cache()`
after every chunk on MPS, as `synthesize_sr_tts.py` does; it takes its diagnostic spans and matched
share over the *transliterated* rewritten tokens — the key `chunk_words` aligns on, without which a
Cyrillic token never equals a Latin spoken one by letter; a wordless chunk is skipped as the
narrator writes silence instead of being rendered to an error; the share's denominator is counted
before anything can raise; the failure record's sound-match share is no longer called "matched";
`<center>` blocks go whole and an external link loses its address; and the first line of output
carries the device, the versions and the platform the table's heading is written from. Over the
eight passages 9,240 of 9,242 words in 635 of 636 chunks carry a time: the one chunk is
sr-stradija's `— А ти?`, where the voice reduces the conjunction to `ɐ` in context while the word
alone phonemises as `ˈa`. Realtime is 11.4 and 12.8 over the two long passages in that run and
8.8–12.8 across all eight; a run before the stripping was corrected gave 10.2 and 11.0 for the long
ones and 9.0–14.3 across all eight. The table is in `scripts/sr_styletts2/README.md`, dated the day
of the run. The brief's own "short passages run faster" reading was wrong, and is not what the
README says: wall time is nearly constant per chunk, so a full chunk reads faster than a sparse one.

**Files:**
- Create: `scripts/sr_styletts2/measure_placement.py`
- Modify: `scripts/sr_styletts2/README.md` (the measurement table appended)
- Test: none new — the deliverable is the recorded measurement; the script's smoke run is its check

**Interfaces:**
- Consumes: the vendored package, `scripts/phoneme_words.py` internals (a development script may
  import the private helpers it diagnoses with), `scripts/models.py`'s `SR_REPO`/`SR_REVISION`.
- Produces: nothing consumed elsewhere.

- [ ] **Step 1: Write the measurement script**

Create `scripts/sr_styletts2/measure_placement.py` with exactly:

```python
#!/usr/bin/env python3
"""Development measurement: how many words the Serbian narrator places a time on.

    measure_placement.py --passages DIR [--voice dragana] [--device auto] [--weights DIR]

Development only — never imported by product code. Chunks each passage the way the server chunks
Serbian text (180/40 over sentences on blank-line paragraphs — a Python stand-in for
lib/tts-chunks.ts), speaks every chunk exactly as scripts/synthesize_sr_tts.py does
(speakable -> render -> timed_pieces -> chunk_words on the rewritten tokens -> page_words), and
answers one JSON line per passage: chunks, chunks whose word timings survived the reliability
thresholds, the share of the page's lettered tokens a time was placed on, matchedShare — the
share of the rewritten tokens an equal opcode really matched, which a replace block's
evenly-shared stretches cannot fake — and the realtime factor: audio seconds over the time of
the whole loop. The loop is the narrator's work plus this script's own diagnostic passes, and it
leaves out the narrator's quarter-second pause between chunks, so the factor reads a little lower
than the narrator alone. A first line carries the device, the versions and the platform. Wikisource
page furniture is stripped first — {{templates}}, [[links]], external links (the label stays),
<poem>, '''bold''', categories, and <center> blocks whole. The passages do not go through
lib/normalizer.ts, so this is an approximation of what the server would hand the voice; on plain
prose the stripping is a no-op.
"""

import argparse
import difflib
import json
import platform
import re
import sys
import time
from pathlib import Path

import torch

# Two parents from this file is scripts/, where phoneme_words.py, models.py and the sr_styletts2
# package all live.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from phoneme_words import _HAS_LETTER, _IS_WORD, _key, chunk_words, spoken_word_spans, written_word_spans  # noqa: E402
from sr_styletts2.prepare_serbian_tts_g2p import latinize  # noqa: E402
from sr_styletts2.serbian_tts import VOICES, SerbianTTS  # noqa: E402
from sr_styletts2.text_guard import rewrite_tokens, speakable  # noqa: E402
from sr_styletts2.timings import key_text, page_words, timed_pieces, to_ipa  # noqa: E402
from models import SR_REPO, SR_REVISION  # noqa: E402

_WIKI_BLOCK = re.compile(r"<center\b[^>]*>.*?</center>", re.S | re.I)
_WIKI_TEMPLATES = re.compile(r"\{\{[^{}]*\}\}")
_WIKI_LINK = re.compile(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]")
_WIKI_EXTERNAL_LABEL = re.compile(r"\[https?://[^\s\]]+\s+([^\]]*)\]", re.I)
_WIKI_EXTERNAL_BARE = re.compile(r"\[https?://[^\s\]]+\]", re.I)
_WIKI_CATEGORY = re.compile(r"\[\[Категорија:[^\]]*\]\]")
_WIKI_COMMENT = re.compile(r"<!--.*?-->", re.S)
_WIKI_REF = re.compile(r"<ref[^>]*>.*?</ref>", re.S | re.I)
_WIKI_REF_SELF = re.compile(r"<ref[^>]*/>", re.I)
_WIKI_TAG = re.compile(r"</?(?:center|poem|small|big|div|span|blockquote|gallery|score)\b[^>]*>", re.I)
_WIKI_EMPHASIS = re.compile(r"'{2,}")
_WIKI_HEADING = re.compile(r"^=+\s*.*?\s*=+\s*$", re.M)
_SENTENCE = re.compile(r"[^.!?]+(?:[.!?]+|$)")


def strip_wiki(text):
    """Wikisource wikitext down to what a reader sees on the page.

    A <center> block goes whole: it is a heading plate or a scene break the server's own text
    would carry differently. An external link keeps its label and loses its address.
    """
    text = _WIKI_BLOCK.sub("", text)
    while "{{" in text:
        stripped = _WIKI_TEMPLATES.sub("", text)
        if stripped == text:
            break
        text = stripped
    text = _WIKI_COMMENT.sub("", text)
    text = _WIKI_REF.sub("", text)
    text = _WIKI_REF_SELF.sub("", text)
    text = _WIKI_TAG.sub("", text)
    text = _WIKI_CATEGORY.sub("", text)
    text = _WIKI_LINK.sub(r"\1", text)
    text = _WIKI_EXTERNAL_LABEL.sub(r"\1", text)
    text = _WIKI_EXTERNAL_BARE.sub("", text)
    text = _WIKI_EMPHASIS.sub("", text)
    text = _WIKI_HEADING.sub("", text)
    return text


def chunk_like_the_server(text, max_chars=180, min_chars=40):
    """A Python stand-in for lib/tts-chunks.ts with the Serbian limits: chunks never cross a blank
    line; a unit shorter than min_chars joins its neighbour while the two fit in max_chars."""
    chunks = []
    for paragraph in re.split(r"\n\s*\n", text):
        paragraph = re.sub(r"\s+", " ", paragraph).strip()
        if not re.search(r"[^\W_]", paragraph):  # letters or digits, as the server's /[\p{L}\p{N}]/u
            continue
        units = []
        for sentence in _SENTENCE.findall(paragraph):
            sentence = sentence.strip()
            if len(sentence) <= max_chars:
                if sentence:
                    units.append(sentence)
            else:
                current = ""
                for word in sentence.split():
                    candidate = f"{current} {word}" if current else word
                    if len(candidate) <= max_chars:
                        current = candidate
                    else:
                        if current:
                            units.append(current)
                        current = word
                if current:
                    units.append(current)
        merged = []
        for unit in units:
            prev = merged[-1] if merged else None
            if prev is not None and (len(prev) < min_chars or len(unit) < min_chars) and len(prev) + 1 + len(unit) <= max_chars:
                merged[-1] = f"{prev} {unit}"
            else:
                merged.append(unit)
        chunks.extend(merged)
    return chunks


def select_device() -> torch.device:
    """Where the narrator would run here: CUDA, then MPS, then the CPU."""
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def weight_dir():
    """The cached snapshot holding every file the narrator reads, at the pinned revision.

    Every voice file is resolved, not only the model: SerbianTTS loads all nine styles, so a
    missing one is this script's error too, found here by name.
    """
    from huggingface_hub import hf_hub_download

    model_path = Path(hf_hub_download(SR_REPO, "model.safetensors", revision=SR_REVISION, local_files_only=True))
    for name in VOICES:
        hf_hub_download(SR_REPO, f"voices/{name}.safetensors", revision=SR_REVISION, local_files_only=True)
    return model_path.parent


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--passages", required=True, type=Path)
    parser.add_argument("--voice", default="dragana")
    parser.add_argument("--device", default="auto")
    parser.add_argument("--weights", default=None, help="Weights dir; default is the hub cache at the pinned revision")
    args = parser.parse_args()

    device = torch.device(args.device) if args.device != "auto" else select_device()
    if device.type == "cpu":
        torch.set_num_threads(min(4, torch.get_num_threads()))
    weights = Path(args.weights) if args.weights else weight_dir()
    tts = SerbianTTS(model_dir=Path(__file__).resolve().parent, device=device, weights_dir=weights)

    import transformers
    import numpy

    # The heading of the table in the README is written from this line, never from memory
    print(json.dumps({
        "device": device.type,
        "platform": platform.platform(),
        "torch": torch.__version__,
        "transformers": transformers.__version__,
        "numpy": numpy.__version__,
    }), flush=True)

    def phonemize_word(token):
        try:
            return to_ipa(tts.g2p.phonemize_transcript(token, {}))
        except Exception:
            return ""

    for passage in sorted(args.passages.glob("*.txt")):
        text = strip_wiki(passage.read_text(encoding="utf-8"))
        chunks = chunk_like_the_server(text)
        total_words = placed_words = matched_words = rewritten_words = with_timings = silent = 0
        audio_seconds = 0.0
        failures = []
        started = time.perf_counter()
        for index, chunk in enumerate(chunks, start=1):
            # Counted before anything can raise: a chunk the guard cannot speak still has words,
            # and they belong in the share's denominator
            page_tokens = chunk.split()
            page_lettered = [i for i, t in enumerate(page_tokens) if _IS_WORD.search(t)]
            total_words += len(page_lettered)
            try:
                # One seed per chunk, as the narrator seeds it
                torch.manual_seed(index)
                pieces, spoken, rewritten_notice = speakable(chunk, lambda value: (tts.phonemize(value), tts.g2p.spoken_text(value)))
                if not pieces:
                    # Nothing to say — a scene break: the narrator writes half a second of silence
                    # and no words; such a chunk has no lettered token either
                    silent += 1
                    continue
                signal, records = tts.render(pieces, args.voice, with_timing=True)
                if device.type == "mps":
                    # As the narrator does after every chunk: each chunk is a new shape, and the
                    # MPS allocator otherwise caches every freed buffer
                    torch.mps.empty_cache()
                audio_seconds += len(signal) / tts.sample_rate
                timed = timed_pieces(records)
                # The narrator's chain: chunk_words on the rewritten tokens — the text the voice was
                # given — then page_words folds their times onto the page's own tokens
                rewritten = rewrite_tokens(chunk)
                written_tokens = [token for token, _ in rewritten]
                # The alignment key the narrator aligns on: the rewritten tokens transliterated,
                # because the spoken text is Latin and Cyrillic Књига never equals Latin Knjiga by
                # letter (key_text + latinize, as chunk_words receives them in synthesize_sr_tts.py)
                key_tokens = key_text(written_tokens, latinize).split()
                spoken_tokens = spoken.split()
                word_phonemes = [phonemize_word(t) if _HAS_LETTER.search(t) else None for t in spoken_tokens]
                spoken_spans, sound_match = spoken_word_spans(word_phonemes, timed)
                spans = written_word_spans(key_tokens, spoken_tokens, spoken_spans)
                lettered = [i for i, t in enumerate(key_tokens) if _IS_WORD.search(t)]
                placed = sum(spans[i] is not None for i in lettered)
                # "Placed" here counts the evenly-shared stretches a replace block hands out, which
                # time nothing. The share of rewritten tokens an equal opcode really matched is the
                # number that cannot be faked by a key that matched nothing. Only lettered tokens
                # count towards it: a punctuation-only token has an empty key, matches any other
                # empty key, and would inflate the share past the placed one.
                matcher = difflib.SequenceMatcher(
                    None, [_key(t) for t in key_tokens], [_key(t) for t in spoken_tokens], autojunk=False)
                lettered_set = set(lettered)
                matched_words += sum(
                    1 for tag, i1, i2, _j1, _j2 in matcher.get_opcodes() if tag == "equal"
                    for i in range(i1, i2) if i in lettered_set)
                rewritten_words += len(lettered)
                aligned = chunk_words(key_text(written_tokens, latinize), spoken, phonemize_word, timed, tts.sample_rate)
                if aligned:
                    page = page_words(page_tokens, rewritten, aligned)
                    placed_words += sum(page[i]["endMs"] > page[i]["startMs"] for i in page_lettered)
                    with_timings += 1
                elif page_lettered:
                    # soundMatch is the share of the spoken words' sounds found in the audio — the
                    # 0.7 floor chunk_words applies; it is not the table's matched share
                    failures.append({"chunk": index, "soundMatch": round(sound_match, 3), "placed": f"{placed}/{len(lettered)}", "rewritten": rewritten_notice})
            except Exception as exc:
                failures.append({"chunk": index, "error": f"{type(exc).__name__}: {exc}"})
        share = placed_words / total_words if total_words else 0.0
        matched_share = matched_words / rewritten_words if rewritten_words else 0.0
        seconds = time.perf_counter() - started
        print(json.dumps({
            "passage": passage.name,
            "chunks": len(chunks),
            "withTimings": with_timings,
            "silent": silent,
            "words": total_words,
            "placed": placed_words,
            "share": round(share, 4),
            "rewrittenWords": rewritten_words,
            "matchedShare": round(matched_share, 3),
            "audioSeconds": round(audio_seconds, 1),
            "loopSeconds": round(seconds, 1),
            "realtime": round(audio_seconds / seconds, 1) if seconds else 0.0,
            "failures": failures,
        }), flush=True)


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Smoke-run it on one short passage**

```bash
mkdir -p /tmp/sr-smoke
cp data/auditions/sr-hr-2026-12-24/passages/stress-sr-cyrl.txt /tmp/sr-smoke/
HF_HUB_OFFLINE=1 .venv/bin/python scripts/sr_styletts2/measure_placement.py --passages /tmp/sr-smoke --device mps
```

Expected: one JSON line with a non-zero `share` (the stress passage has ~2-3 chunks). If
`failures` carries entries, read them — they are the diagnostic the script exists for.

- [ ] **Step 3: Run the full measurement**

```bash
HF_HUB_OFFLINE=1 .venv/bin/python scripts/sr_styletts2/measure_placement.py \
  --passages data/auditions/sr-hr-2026-12-24/passages --device mps \
  | tee /tmp/sr-placement.jsonl
```

Expected: eight JSON lines (the passages dir holds `sr-cyrl`, `sr-latn`, `stress-sr-cyrl`,
`stress-sr-latn`, `stress-hr-latn`, `hr-latn`, `sr-vodja`, `sr-stradija`); several minutes of
rendering (~85 KB of text across the two long passages). **Run it with nothing else on the
machine's GPU** — no test suite, no other agent's model run: Task 6's realtime figures (11.2×
first, 10.3× warm) were taken while a full suite rendered the same model on MPS and are not a
clean measurement; this run's `realtime` per passage is the number the README carries. Keep the
real numbers; do not estimate or round beyond what the script printed. The `hr` rows are informational — Croatian text through
the Serbian voice, recorded for the record, not a pass/fail.

- [ ] **Step 4: Record the numbers in the vendored README**

Append to `scripts/sr_styletts2/README.md`, filling each row from the JSON lines (device and
versions named from what actually ran — Task 6's first-run step printed them; the `--device` flag
answered, so state it honestly):

```markdown

## Placement measurement (2026-12-24, <device actually used>; main .venv: torch 2.13.0,
transformers 4.57.6, numpy 1.26.4 — the versions Task 6's first-run step printed)

Over the audition passages — the two Wikisource pieces stripped of their page furniture by
`measure_placement.py`, every chunk spoken the way `synthesize_sr_tts.py` speaks it:

| Passage | Chunks | Chunks with word timings | Words placed | Share | Matched share | Realtime |
| --- | --- | --- | --- | --- | --- | --- |
| sr-cyrl | … | … | … | … | … | … |
| sr-latn | … | … | … | … | … | … |
| stress-sr-cyrl | … | … | … | … | … | … |
| stress-sr-latn | … | … | … | … | … | … |
| stress-hr-latn | … | … | … | … | … | … |
| hr-latn | … | … | … | … | … | … |
| sr-vodja | … | … | … | … | … | … |
| sr-stradija | … | … | … | … | … | … |

The `hr` rows are Croatian text through the Serbian voice — recorded for the record, not a
pass/fail. Words placed and Share count the page's own tokens, after `page_words` folded the
rewritten tokens' times back onto them. Matched share is taken over the *rewritten* tokens — the
text the voice was given — and is the part of them an equal opcode really matched; the difference
is the evenly-shared stretches a replace block hands out (a number the voice says in several
words). A chunk whose timings fell below the shared thresholds is listed with its matched and
placed shares in the script's output; whatever those numbers say is what gets written here.
Realtime is audio seconds over rendering seconds for the passage, the model already loaded; the
first passage carries the warm-up. Nothing else ran on the machine's GPU during this measurement.
```

- [ ] **Step 5: Repo checks**

```bash
pnpm lint
pnpm typecheck
```

Expected: lint `0 errors`; typecheck exit 0.

---

### Task 10: Docs

Four documents name the new narrator: the README's narrator tables and prose, the licensing page,
the MCP tool list, and AGENTS.md's tool table and pipeline prose. This task also carries the
README changes for Croatian with Lana through the macOS `say` engine — the languages plan
(`docs/serbian-croatian-languages-plan.md`) has no docs task, so they are planned here once and
nobody repeats them. AGENTS.md needs nothing for Lana: its row for macOS `say` already covers every
installed system voice.

**Corrected 2026-12-25, before dispatch.** The realtime figures are Task 9's, not Task 6's: Task 6's
were taken while a test suite rendered the same model on the same GPU. The implementer writes the
token `REALTIME-SR` where a figure belongs (the README's engine row and the AGENTS.md tool row) and
the controller replaces it from Task 9's JSON before anything is committed. The AGENTS.md row
describes the alignment and the protective layer as they ended up — aligned on the rewritten tokens
and folded back onto the page's, the layer on every chunk with its changes in `notice` events the
book's log carries. `list_voices` names the Serbian narrators whether or not the bundle is
downloaded, as it does MMS. One clause is added for the languages work, which has no docs task of
its own: a Serbian book's OCR pack follows the page's script. The implementer runs lint and
typecheck only — two server test processes on this machine destroy each other's template database.

**Files:**
- Modify: `README.md` (seven places, listed below)
- Modify: `docs/tts-licensing.md`
- Modify: `docs/mcp.md`
- Modify: `AGENTS.md`
- Test: none — docs only; the suites stay green

- [ ] **Step 1: README — the Languages table (around lines 223–234)**

Add two rows after the Bulgarian row:

```markdown
| Serbian | 9 | StyleTTS2-76M (downloadable from the picker; Cyrillic and Latin, every word timed) |
| Croatian | system | macOS `Lana` |
```

- [ ] **Step 2: README — the narrator engine table (around lines 245–252)**

Add a row after the `| Piper, BgTTS-38M | CPU | Bulgarian |` row:

```markdown
| StyleTTS2-76M | Metal on a Mac, CUDA or CPU on Linux, REALTIME-SR on Metal in the main environment (measured with nothing else on the GPU; the CPU is supported but unmeasured) | Serbian — nine narrators, every word timed (a 305 MB download from the picker) |
```

- [ ] **Step 3: README — the engines prose (around line 304)**

The sentence reading `**Local, GPU-accelerated via MPS/Metal:** [Kokoro](…) (English, French, …),
and Meta MMS Bulgarian. **Local, CPU:** BgTTS-38M V2 and Piper for Bulgarian, Pocket TTS.`
becomes:

```markdown
**Local, GPU-accelerated via MPS/Metal:** [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (English, French, Spanish, Italian, Brazilian Portuguese, Hindi, Mandarin), Meta MMS Bulgarian, and the Serbian StyleTTS2-76M narrators. **Local, CPU:** BgTTS-38M V2 and Piper for Bulgarian, Pocket TTS.
```

- [ ] **Step 4: README — the sync-map prose (around line 310)**

In the parenthetical listing where each engine's word timings come from, insert the Serbian
narrators after loudkit:

```markdown
… — BgTTS from its own cross-attention, loudkit from its generator's self-attention, the Serbian StyleTTS2 narrators from their per-phoneme durations aligned to the words, Cartesia from `add_timestamps`, ElevenLabs from its character alignment …
```

- [ ] **Step 5: README — the narrator list prose (around line 355)**

After the sentence `**The Bulgarian-capable narrators are BgTTS-38M V2 (three voices), Piper
`Dimitar`, `MMS Bulgarian (Meta)`, the macOS `Daria` system voice, and the Bulgarian voices from
Cartesia and ElevenLabs.** …`, add:

```markdown
The Serbian narrators are the nine preset voices of StyleTTS2-76M (`sr-styletts2:dragana` first) — fixed speed, like MMS and BgTTS — and Croatian reads with the macOS `Lana` voice.
```

- [ ] **Step 6: README — the bundle list in "Models: what downloads when" (around line 349)**

The bullet that lists what arrives at the doorway of the feature that needs it — "…with a size and
a button: **Marker/Surya 5.1 GB** (full extraction), **BGE-M3 4.3 GB** (library search and chat),
**Bulgarian narrators 1.2 GB**." — gains the new bundle:

```markdown
…with a size and a button: **Marker/Surya 5.1 GB** (full extraction), **BGE-M3 4.3 GB** (library search and chat), **Bulgarian narrators 1.2 GB**, **Serbian narrators 305 MB**.
```

- [ ] **Step 7: README — the voice licensing prose (around line 358)**

After the `**Voice licensing.**` paragraph's first sentences, add:

```markdown
The Serbian StyleTTS2-76M model is Apache-2.0 for weights and release code, MIT for the StyleTTS2-derived code, CC-BY-4.0 for the training data; its nine voices ship with the model, and the vendored code with its licences travels in `scripts/sr_styletts2/`.
```

- [ ] **Step 8: `docs/tts-licensing.md`**

Insert a new section between the loudkit section and "Other engines — NOT verified":

```markdown
## StyleTTS2-76M Serbian (`sr-styletts2:`) — shipped 2026-12-25, read from the release

- **Weights, voice presets and release code**: Apache-2.0 (© 2026 Viktor Skliznev,
  `adlinga/styletts2-76m-serbian`, pinned revision `5b451e8a938f94b4c38b6158fc72be74c67a0a09`).
  The StyleTTS2-derived inference code is MIT (`LICENSE-StyleTTS2`); the training data is
  CC-BY-4.0. `NOTICE` travels with the vendored code in `scripts/sr_styletts2/`. The weights are
  never redistributed — they download at the pinned revision, from the picker's Serbian pane. The
  release code is vendored under Apache-2.0 with its `LICENSE` and `NOTICE`, and every local
  change is listed in the README beside it.
- **Voices**: the nine preset voices ship with the model at no extra terms (Dragana, Fisherman,
  Businessman, Student, Vendor, Librarian, Girl, Instructor, Presenter). No voice cloning is
  wired in. Phonemisation runs through espeak-ng, loaded into the narrator's Python process
  through `espeakng-loader` (GPL-3.0 code and data), as Kokoro's English phonemiser and Piper load
  it — the narrator script is a subprocess of the server, so espeak never links into the app's
  own code.
- **Output**: no restriction on generated audio beyond the licences above.
```

- [ ] **Step 9: `docs/mcp.md`**

In the `list_voices` row (line 69), the middle of the sentence becomes:

```markdown
| `list_voices` | Every usable narrator voice with its language: Kokoro, Pocket TTS, the Bulgarian narrators (BgTTS-38M and Piper when their envs are built, MMS), the nine Serbian StyleTTS2 narrators (their 305 MB bundle downloads from the app's voice picker), installed macOS voices, and Cartesia/ElevenLabs when a key is set. Filter by `language` or `engine`. |
```

- [ ] **Step 10: `AGENTS.md`**

Change 1 — a row in the Key External Tools table, after the loudkit row:

```markdown
| **StyleTTS2-76M Serbian** (`adlinga/styletts2-76m-serbian` at a pinned revision; Apache-2.0 weights and release code, MIT for the StyleTTS2-derived code, CC-BY-4.0 training data; runs in the main `.venv` — no env of its own) | Nine Serbian narrators (`sr-styletts2:dragana` first), 24 kHz, REALTIME-SR on Metal in the main environment (measured with nothing else on the GPU; the CPU is supported but unmeasured), no speed parameter; 180-character chunks because the 254-phoneme context fills before 240 characters of Cyrillic transliterate. **Word timings** from its per-phoneme durations (600 samples per frame), decoded from the model's private-use codes (`scripts/sr_styletts2/timings.py`) and aligned to the words by `scripts/phoneme_words.py` — on the chunk's *rewritten* tokens, transliterated so Cyrillic text places too, and `page_words` folds their times back onto the page's own words. A protective layer (`scripts/sr_styletts2/text_guard.py`) runs on every chunk, because the phonemiser both refuses what a reader can say and reads garbage without an error (measured): it spells those out, drops the rest, and reports every change in a `notice` event the book's log carries; a sentence it still cannot make speakable fails the chapter, naming it. A chunk with nothing to say is half a second of silence, and a chunk whose words could not be timed is announced and highlighted as a whole | `scripts/synthesize_sr_tts.py`, called by `lib/tts.ts`; vendored model code in `scripts/sr_styletts2/` |
```

Change 2 — the synthesize worker paragraph: the sentence "The Kokoro, MMS, BgTTS, Piper and
Pocket scripts stream their WAV into `<output>.partial` …" becomes "The Kokoro, MMS, BgTTS,
Piper, Pocket and Serbian StyleTTS2 scripts stream their WAV into `<output>.partial` …", and the
sentence's later clause "the two on MPS (Kokoro, MMS) call `torch.mps.empty_cache()` after each
chunk" becomes "the three on MPS (Kokoro, MMS, Serbian StyleTTS2) call `torch.mps.empty_cache()`
after each chunk" — the narrator calls it too.

Change 3 — the `lib/` structure listing's `tts.ts` line gains the engine in its dispatch list:

```markdown
    tts.ts              Voice registry + synthesis dispatch (kokoro / mms / bgtts / piper / sr-styletts2 / say / pocket / loudkit / cloud)
```

Change 4 — the voice-id note (the bullet beginning "**Voice ids are engine-prefixed lowercase
slugs** — `say:samantha`, not `say:Samantha`. …") gains one sentence at its end:

```markdown
The Serbian narrators are `sr-styletts2:<preset>` — the nine preset names the model ships, `dragana` first.
```

Change 5 — in the **ocrTextLayer** job's paragraph, the sentence beginning "The default is decided, not asked:" names the language rule ("the language is `books.language` when set, else the page's script from Tesseract's OSD …"). After it, one sentence for the language that prints in two scripts:

```markdown
Serbian is the exception: a book set to `sr` gets the pack of the page's script — `srp` or `srp_latn` — through the same OSD sample, because a Serbian book prints in either.
```

*Superseded:* that sentence is the brief's. The paragraph as it stands is in `AGENTS.md`, and
`docs/serbian-croatian-languages-plan.md` (Task 5, A1, and its reviews) says how the script is
sampled and decided now.

- [ ] **Step 11: Repo checks**

```bash
pnpm lint
pnpm typecheck
```

Expected: lint `0 errors`; typecheck exit 0. Docs change no behaviour, so the suites are the controller's to run — once, alone.

---

## Final verification (controller, after Task 10)

```bash
pnpm lint
pnpm typecheck
DATABASE_URL=postgres://libratory:libratory@localhost:55433/libratory pnpm --filter @libratory/server test
pnpm --filter @libratory/web test
```

Then, on the fork's own stack (ports 3133/3134, started by the controller — never by a task):

1. The picker's Serbian pane shows the nine voices grouped under "Serbian narrators" with the
   download notice; pressing Download fetches ~305 MB and the notice disappears.
2. A Serbian chapter narrated with `sr-styletts2:dragana` produces an M4A and a `ch000.sync.json`
   whose v2 words carry the chapter's own Cyrillic text with word timings.
3. A chunk that needed rewriting (a passage with an emoji or `°C`) leaves the rewrite in the
   book's log through the `notice` event.
4. A chapter with a genuinely unspeakable sentence fails, and its error names the sentence.

## Open questions

None. Every decision the spec left open is resolved in `docs/serbian-croatian-narrator-spec.md`
("Resolved while planning") or in the brief; the two readings this plan had to settle are recorded
in the plan report as decisions, not open questions: the `±1` tolerance in `timed_pieces` is a
validation gate (deviation from 600 samples per frame beyond one sample yields no timings), and
the per-chunk seed is `SEED + index` with the loop's 1-based index.
