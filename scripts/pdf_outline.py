#!/usr/bin/env python3
"""Print a PDF's bookmark outline as JSON on stdout.

usage: pdf_outline.py --pdf <file>

One object per bookmark in document order: {"title": str, "page": int | null, "level": int}.
`page` is 1-based, null when the bookmark's destination cannot be resolved. `level` starts at 1
for a top-level bookmark and grows by one per nesting. Anything else goes to stderr, exit 1.
"""
import argparse
import json
import sys

from pypdf import PdfReader


def walk(items, level, out, reader):
    for item in items:
        if isinstance(item, list):  # the children of the entry before it
            walk(item, level + 1, out, reader)
            continue
        try:
            page = reader.get_destination_page_number(item)
        except Exception:  # a bookmark that points nowhere must not end the read
            page = None
        try:
            title = str(getattr(item, "title", "") or "").strip()
        except Exception:  # nor one whose title cannot be read
            title = ""
        # A dropped entry leaves its children at their own depth: a chapter under an unreadable part
        # heading is still a chapter, not a part.
        if title:
            # A page before the first is no page: made 1-based it would read 0, and no block is on page 0
            out.append({"title": title, "page": None if page is None or page < 0 else page + 1, "level": level})


def main():
    parser = argparse.ArgumentParser(description="Print a PDF's bookmark outline as JSON")
    parser.add_argument("--pdf", required=True)
    args = parser.parse_args()
    reader = PdfReader(args.pdf)
    out = []
    walk(reader.outline, 1, out, reader)
    json.dump(out, sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
