import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Where the publication's files sit in the archive: the package document, the chapters, and the
// reader layer once a worker has attached it
export const MINIMAL_EPUB_PACKAGE_DIR = "OEBPS";
export const MINIMAL_EPUB_PACKAGE = `${MINIMAL_EPUB_PACKAGE_DIR}/package.opf`;

export type MinimalEpubDocument = { filename: string; title: string; html: string };

const escapeXml = (value: string) => value
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

// A small EPUB 3 standing in for the Vivliostyle CLI's build, which needs a browser — well-formed
// where a worker reads it. The mimetype entry comes first and stored; the container points at one
// package document; under its directory sit one chapter file, one manifest item and one spine
// entry per document, in order, and a navigation document listing them. The container, the
// package document and the navigation document are proper EPUB 3; the chapters go in as the worker
// hands them to Vivliostyle, HTML that a reader parsing HTML opens — the CLI is what would turn
// them into XHTML. What a worker attaches to the file, and what a reader makes of it, is what the
// tests ask, so the file has to be one a reader opens: a manifest item whose file is somewhere
// else in the archive, or a spine entry with no item, would pass those tests and prove nothing
// about a real export. Needs `zip` on the PATH.
export async function writeMinimalEpub(
  workspaceDir: string,
  book: { title: string; language: string; documents: MinimalEpubDocument[] },
  outputPath: string,
): Promise<void> {
  const scratch = path.join(workspaceDir, "minimal-epub");
  const packageDir = path.join(scratch, MINIMAL_EPUB_PACKAGE_DIR);
  await rm(scratch, { recursive: true, force: true });
  await mkdir(path.join(scratch, "META-INF"), { recursive: true });
  await mkdir(packageDir, { recursive: true });
  try {
    const entries = book.documents.map((doc, i) => {
      const href = path.posix.basename(doc.filename);
      return { id: `chapter-${i + 1}`, href, title: doc.title, html: doc.html };
    });
    const language = escapeXml(book.language);
    const title = escapeXml(book.title);
    await writeFile(path.join(scratch, "mimetype"), "application/epub+zip", "utf-8");
    await writeFile(path.join(scratch, "META-INF", "container.xml"),
      '<?xml version="1.0" encoding="utf-8"?>'
      + '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
      + `<rootfiles><rootfile full-path="${MINIMAL_EPUB_PACKAGE}" media-type="application/oebps-package+xml"/></rootfiles></container>`, "utf-8");
    await writeFile(path.join(scratch, MINIMAL_EPUB_PACKAGE),
      '<?xml version="1.0" encoding="utf-8"?>'
      + '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">'
      + '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
      + `<dc:identifier id="book-id">urn:uuid:${crypto.randomUUID()}</dc:identifier>`
      + `<dc:title>${title}</dc:title><dc:language>${language}</dc:language>`
      + '<meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata>'
      + '<manifest>'
      + '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
      + entries.map((entry) => `<item id="${entry.id}" href="${escapeXml(entry.href)}" media-type="application/xhtml+xml"/>`).join("")
      + '</manifest>'
      + `<spine>${entries.map((entry) => `<itemref idref="${entry.id}"/>`).join("")}</spine>`
      + '</package>', "utf-8");
    await writeFile(path.join(packageDir, "nav.xhtml"),
      '<?xml version="1.0" encoding="utf-8"?>'
      + `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}" xml:lang="${language}">`
      + `<head><title>${title}</title></head>`
      + `<body><nav epub:type="toc"><h1>${title}</h1><ol>${
        entries.map((entry) => `<li><a href="${escapeXml(entry.href)}">${escapeXml(entry.title)}</a></li>`).join("")
      }</ol></nav></body></html>`, "utf-8");
    for (const entry of entries) await writeFile(path.join(packageDir, entry.href), entry.html, "utf-8");
    await run("zip", ["-q", "-X", "-0", outputPath, "mimetype"], { cwd: scratch });
    await run("zip", ["-q", "-X", "-r", outputPath, "META-INF", MINIMAL_EPUB_PACKAGE_DIR], { cwd: scratch });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
