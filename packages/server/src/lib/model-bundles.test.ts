import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MODEL_BUNDLE_IDS } from "./model-bundles.ts";
import { scriptPath } from "./paths.ts";

// The bundle table is Python data; the gates that read it are TypeScript strings. Renaming an id
// on one side leaves the other silently ungated, which is what splitting "bulgarian" in two could
// have done to the voice picker — so the two lists are asserted against each other, both ways.
const source = readFileSync(scriptPath("models.py"), "utf8");
const bundle = (id: string) => source.match(new RegExp(`\\{[^{}]*"id": "${id}"[^{}]*\\}`, "s"));
const pythonIds = [...source.matchAll(/"id": "([a-z-]+)"/g)].map((match) => match[1]);

describe("scripts/models.py bundles", () => {
  it("defines exactly the ids the app gates on", () => {
    expect([...MODEL_BUNDLE_IDS].sort()).toEqual(pythonIds.sort());
    for (const id of MODEL_BUNDLE_IDS) {
      expect(bundle(id), `models.py has no "${id}" bundle`).not.toBeNull();
    }
  });

  it("appends the Serbian bundle last, so nothing ahead of it changes order", () => {
    expect(source.indexOf('"id": "serbian"')).toBeGreaterThan(source.indexOf('"id": "bulgarian"'));
    const serbian = bundle("serbian")?.[0] ?? "";
    // The label names the thing, as "Bulgarian voice" does; the notice reads "needs the <label>
    // models", and a label ending in "narrators" made that sentence stumble
    expect(serbian).toContain('"label": "Serbian voice"');
    expect(serbian).toContain('"approxMb": 305');
    // The bundle block names the revision only through the module constants, so the hash is
    // asserted on the file, where it is assigned — and the block is asserted to read the
    // revision-bearing helpers it must call.
    expect(source).toContain('SR_REPO = "adlinga/styletts2-76m-serbian"');
    expect(source).toContain('SR_REVISION = "5b451e8a938f94b4c38b6158fc72be74c67a0a09"');
    expect(serbian).toContain("_hf_revision_cached(SR_REPO, SR_REVISION, SR_FILES)");
    // The whole call: without the patterns the download would fetch the repository entire
    expect(serbian).toContain("_hf_fetch(SR_REPO, allow_patterns=SR_PATTERNS, revision=SR_REVISION)");
  });
});
