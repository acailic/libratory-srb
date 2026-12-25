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
    expect(source).toContain('SR_REPO = "adlinga/styletts2-76m-serbian"');
    expect(source).toContain('SR_REVISION = "5b451e8a938f94b4c38b6158fc72be74c67a0a09"');
    expect(serbian).toContain("_hf_revision_cached(SR_REPO, SR_REVISION, SR_FILES)");
    // The whole call: without the patterns the download would fetch the repository entire
    expect(serbian).toContain("_hf_fetch(SR_REPO, allow_patterns=SR_PATTERNS, revision=SR_REVISION)");
  });
});
