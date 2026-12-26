import { describe, expect, it } from "vitest";

import { documentLanguage, exportLanguage, inferLanguage, readaloudLanguage, renderChapterDocuments, renderDocumentHtml, titleRepeatsAsFirstLine } from "./document-html.ts";

describe("titleRepeatsAsFirstLine", () => {
  it("matches when the first line equals the title modulo punctuation and case", () => {
    expect(titleRepeatsAsFirstLine(
      "б) Втьшняя дтьятельность катом.",
      "б) Втьшняя дтьятельность катом.\n\nСистема скрытаго противодійствія.",
    )).toBe(true);
  });

  it("matches garbled OCR titles where one side is a prefix of the other", () => {
    expect(titleRepeatsAsFirstLine(
      ", І ' 4 І І › _ Г Л АВд А ХІІ.",
      ", І ' 4 І І › _ Г Л АВд А ХІІ. и еще текст\n\nтело главы",
    )).toBe(true);
  });

  it("does not match when the body starts with different text", () => {
    expect(titleRepeatsAsFirstLine(
      "The Great Assembly",
      "By virtue of the charter of Artaxerxes, Ezra gathered a new party.",
    )).toBe(false);
  });

  it("does not match empty titles or bodies", () => {
    expect(titleRepeatsAsFirstLine("", "Some text")).toBe(false);
    expect(titleRepeatsAsFirstLine("Title", "")).toBe(false);
    expect(titleRepeatsAsFirstLine("...", "...\n\nbody")).toBe(false);
  });
});

describe("renderDocumentHtml", () => {
  const chapter = (overrides: Partial<Parameters<typeof renderDocumentHtml>[0]["chapters"][0]> = {}) => ({
    index: 0,
    title: "Chapter One",
    text: "First paragraph.\n\nSecond paragraph.",
    originalTitle: "Chapter One",
    originalText: "Body starts differently.",
    ...overrides,
  });

  it("renders cover, TOC with target links, and chapter sections", () => {
    const html = renderDocumentHtml({
      bookTitle: "My Book",
      chapters: [chapter(), chapter({ index: 1, title: "Chapter Two", text: "More text." })],
    });

    expect(html).toMatch(/<div class="cover"><h1>My Book<\/h1><\/div>/);
    expect(html).toMatch(/<a href="#ch-0">Chapter One<\/a>/);
    expect(html).toMatch(/<a href="#ch-1">Chapter Two<\/a>/);
    expect(html).toMatch(/<section class="chapter" id="ch-0">/);
    expect(html).toMatch(/<h1>Chapter One<\/h1>/);
    expect(html).toMatch(/<p>First paragraph\.<\/p>/);
    expect(html).toMatch(/target-counter\(attr\(href url\), page\)/);
  });

  it("drops the first body block when the original title repeats as the first line", () => {
    const html = renderDocumentHtml({
      bookTitle: "My Book",
      chapters: [chapter({
        text: "**b) External Activity.**\n\nActual body text.",
        originalTitle: "б) Втьшняя дтьятельность.",
        originalText: "б) Втьшняя дтьятельность.\n\nтело",
      })],
    });

    expect(html).not.toMatch(/External Activity/);
    expect(html).toMatch(/<p>Actual body text\.<\/p>/);
  });

  it("keeps the first block when the original body does not repeat the title", () => {
    const html = renderDocumentHtml({
      bookTitle: "My Book",
      chapters: [chapter()],
    });

    expect(html).toMatch(/<p>First paragraph\.<\/p>/);
  });

  it("renders markdown remnants: headings, bold, italic", () => {
    const html = renderDocumentHtml({
      bookTitle: "My Book",
      chapters: [chapter({
        text: "# Section Heading\n\n## Subsection\n\n**bold text** and *italic words* here.",
      })],
    });

    expect(html).toMatch(/<h2>Section Heading<\/h2>/);
    expect(html).toMatch(/<h3>Subsection<\/h3>/);
    expect(html).toMatch(/<strong>bold text<\/strong>/);
    expect(html).toMatch(/<em>italic words<\/em>/);
  });

  it("escapes HTML in titles and body text", () => {
    const html = renderDocumentHtml({
      bookTitle: "Book <One> & Co",
      chapters: [chapter({ title: "A & B", text: "2 < 3 & 4 > 1" })],
    });

    expect(html).toMatch(/<title>Book &lt;One&gt; &amp; Co<\/title>/);
    expect(html).toMatch(/<a href="#ch-0">A &amp; B<\/a>/);
    expect(html).toMatch(/<p>2 &lt; 3 &amp; 4 &gt; 1<\/p>/);
  });

  it("sets the document language from the rendered text", () => {
    const english = renderDocumentHtml({
      bookTitle: "Book",
      chapters: [chapter({ text: "This is a long enough English paragraph for detection to work." })],
    });
    const bulgarian = renderDocumentHtml({
      bookTitle: "Книга",
      chapters: [chapter({ text: "Това е достатъчно дълъг български абзац за разпознаване на езика." })],
    });

    expect(english).toMatch(/<html lang="en">/);
    expect(bulgarian).toMatch(/<html lang="bg">/);
  });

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

  it("falls back to a numbered title when the chapter title is blank", () => {
    const html = renderDocumentHtml({
      bookTitle: "Book",
      chapters: [chapter({ index: 4, title: "  " })],
    });

    expect(html).toMatch(/<h1>Chapter 5<\/h1>/);
  });
});

describe("renderChapterDocuments", () => {
  const chapter = (overrides: Partial<Parameters<typeof renderDocumentHtml>[0]["chapters"][0]> = {}) => ({
    index: 0,
    title: "Chapter One",
    text: "First paragraph.\n\nSecond paragraph.",
    originalTitle: "Chapter One",
    originalText: "Body starts differently.",
    ...overrides,
  });

  it("gives every chapter its own file and title", () => {
    const { documents } = renderChapterDocuments([chapter(), chapter({ index: 1, title: "Chapter Two", text: "More text." })]);

    expect(documents.map((doc) => doc.filename)).toEqual(["chapter-0001.html", "chapter-0002.html"]);
    expect(documents.map((doc) => doc.title)).toEqual(["Chapter One", "Chapter Two"]);
    expect(documents[0]!.html).toMatch(/<h1>Chapter One<\/h1>/);
    expect(documents[0]!.html).toMatch(/<p>First paragraph\.<\/p>/);
    expect(documents[0]!.html).not.toMatch(/More text/);
    expect(documents[1]!.html).toMatch(/<p>More text\.<\/p>/);
  });

  it("titles an untitled chapter by its number, and drops a title that repeats as the first line", () => {
    const { language, documents } = renderChapterDocuments([chapter({
      index: 4,
      title: "   ",
      text: "Chapter Five\n\nActual body text.",
      originalTitle: "Chapter Five",
      originalText: "Chapter Five\n\nActual body text.",
    })]);

    expect(language).toBe("en");
    expect(documents[0]!.title).toBe("Chapter 5");
    expect(documents[0]!.html).toMatch(/<p>Actual body text\.<\/p>/);
    expect(documents[0]!.html).not.toMatch(/<p>Chapter Five<\/p>/);
  });
});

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
    expect(exportLanguage({ kind: "translation", key: "Serbian" }, "bg")).toBe("sr");
    expect(exportLanguage({ kind: "translation", key: "Croatian" }, "sr")).toBe("hr");
    expect(exportLanguage({ kind: "translation", key: "hr" }, "sr")).toBe("hr");
  });

  it("takes the book's language for a rewrite, whose key is a preset and not a language", () => {
    expect(exportLanguage({ kind: "transform", key: "eli5" }, "sr")).toBe("sr");
    expect(exportLanguage({ kind: "transform", key: "custom-za-decu" }, "hr")).toBe("hr");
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

describe("readaloudLanguage", () => {
  it("answers the tag exportLanguage reads", () => {
    expect(readaloudLanguage({ kind: "translation", key: "German" }, "sr")).toBe("de");
    expect(readaloudLanguage({ kind: "transform", key: "eli5" }, "sr")).toBe("sr");
    expect(readaloudLanguage(null, "sr")).toBe("sr");
  });

  // The builder turns null to "en" and an unreadable name to "und": a language it cannot read must
  // not come out as English
  it("names the language itself when it reads as no tag, and leaves nothing-set as null", () => {
    expect(readaloudLanguage(null, "no such language")).toBe("no such language");
    expect(readaloudLanguage({ kind: "translation", key: "no such language" }, "sr")).toBe("no such language");
    expect(readaloudLanguage({ kind: "transform", key: "eli5" }, "no such language")).toBe("no such language");
    expect(readaloudLanguage(null, null)).toBeNull();
  });
});

describe("inferLanguage", () => {
  it("counts the letters each of Serbian and Bulgarian keeps to itself", () => {
    const serbian = "Ово је довољно дугачак српски одломак написан ћирилицом, са још неколико речи да препознавање има довољно текста.";
    const bulgarian = "Това е достатъчно дълъг български абзац за разпознаване на езика, в който се споменава сръбският писател Иво Андрић.";
    expect(inferLanguage(serbian)).toBe("sr");
    expect(inferLanguage(bulgarian)).toBe("bg");
    const macedonian = "Ова е доволно долг македонски абзац напишан на кирилица, со уште неколку зборови за препознавање да има доволно текст. Ќе кажам што ќе правиме утре.";
    expect(inferLanguage(macedonian)).toBe("mk");
    // One borrowed Bulgarian word does not make the passage Bulgarian
    const macedonianWithBulgarian = "Ова е доволно долг македонски абзац напишан на кирилица, со уште неколку зборови за препознавање да има доволно текст. Ќе кажам што ќе правиме утре, читаме за българина.";
    expect(inferLanguage(macedonianWithBulgarian)).toBe("mk");
    expect(inferLanguage("This is a long enough English paragraph for detection to work.")).toBe("en");
    expect(inferLanguage("12345")).toBe("und");
  });
});
