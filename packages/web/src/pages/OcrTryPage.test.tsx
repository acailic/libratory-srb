import { describe, expect, it } from "vitest";

import { preselectOcrPack } from "./OcrTryPage.tsx";

describe("preselectOcrPack", () => {
  const serbian = [{ code: "srp" }, { code: "srp_latn" }];

  it("opens a language with two packs on the one its page's script suggests", () => {
    // candidates are what the server read off this page: packsForScript(script)
    expect(preselectOcrPack(serbian, ["eng", "fra", "hrv", "srp_latn"])).toBe("srp_latn");
    expect(preselectOcrPack(serbian, ["bul", "rus", "srp", "mkd"])).toBe("srp");
  });

  it("keeps the first pack when the page's script suggests none of the language's own", () => {
    expect(preselectOcrPack(serbian, ["bul", "rus"])).toBe("srp");
    expect(preselectOcrPack(serbian, [])).toBe("srp");
  });

  it("answers a language's one pack unchanged, and nothing for a language with no pack", () => {
    expect(preselectOcrPack([{ code: "bul" }], ["srp_latn", "eng"])).toBe("bul");
    expect(preselectOcrPack([], ["eng"])).toBeNull();
  });
});
