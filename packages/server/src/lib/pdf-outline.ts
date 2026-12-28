import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";

import { env } from "../env.ts";
import { describeError, ExtractAbortedError } from "./errors.ts";
import type { LogFn } from "./marker.ts";
import { scriptPath } from "./paths.ts";

/** One bookmark of a PDF's outline, in document order; `page` is 1-based, null when unresolved. */
export type OutlineEntry = { title: string; page: number | null; level: number };

export type OutlineReader = (pdfPath: string, signal?: AbortSignal) => Promise<OutlineEntry[]>;

function isOutlineEntry(value: unknown): value is OutlineEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.title === "string" && (entry.page === null || typeof entry.page === "number") && typeof entry.level === "number";
}

// Reading an outline takes a moment on the largest book. A script that has not finished by then is
// killed, and reported by the signal like any other failure: no run waits on it for good.
const READ_TIMEOUT_MS = 60_000;

// Reads the bookmarks through scripts/pdf_outline.py in the Python environment. Nothing here decides
// whether an outline is usable: an unreadable one is no outline, and the caller detects as usual.
export function makeOutlineReader({ python, script, timeout = READ_TIMEOUT_MS }: { python?: string; script?: string; timeout?: number } = {}): OutlineReader {
  return async (pdfPath, signal) => {
    if (signal?.aborted) throw new ExtractAbortedError();
    return new Promise<OutlineEntry[]>((resolve, reject) => {
      const proc = spawn(
        python ?? path.join(env.CONDA_ENV_PATH, "python"),
        [script ?? scriptPath("pdf_outline.py"), "--pdf", pdfPath],
        { env: { ...process.env, HF_HUB_OFFLINE: "1", PATH: `${env.CONDA_ENV_PATH}:${process.env.PATH}` }, stdio: ["ignore", "pipe", "pipe"], timeout, killSignal: "SIGKILL" },
      );
      const handleAbort = () => proc.kill("SIGKILL");
      signal?.addEventListener("abort", handleAbort, { once: true });
      const tail: string[] = [];
      createInterface({ input: proc.stderr }).on("line", (line) => {
        if (!line.trim()) return;
        tail.push(line.trim());
        if (tail.length > 20) tail.shift();
      });
      let out = "";
      proc.stdout.setEncoding("utf-8");
      proc.stdout.on("data", (chunk: string) => {
        out += chunk;
      });
      let settled = false;
      const finish = (err: Error | null, entries: OutlineEntry[] = []) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", handleAbort);
        if (err) reject(err);
        else resolve(entries);
      };
      proc.on("error", (err) => finish(err));
      proc.on("close", (code, killedBy) => {
        if (signal?.aborted) finish(new ExtractAbortedError());
        else if (code !== 0) {
          const how = killedBy ? `was killed by ${killedBy}` : `exited with code ${code}`;
          finish(new Error(`pdf_outline.py ${how}${tail.length ? `: ${tail.at(-1)}` : ""}`));
        } else {
          try {
            const parsed: unknown = JSON.parse(out);
            if (!Array.isArray(parsed)) throw new Error("the script did not print a list");
            finish(null, parsed.filter(isOutlineEntry));
          } catch (err) {
            finish(err instanceof Error ? err : new Error(String(err)));
          }
        }
      });
    });
  };
}

const readOutlineScript: OutlineReader = makeOutlineReader();

// The outline is a shortcut, never a requirement: a PDF whose bookmarks cannot be read is detected
// as usual, with one line in the book's log saying so. An abort is the one thing that passes through.
export async function readPdfOutline(
  pdfPath: string,
  log: LogFn,
  signal?: AbortSignal,
  reader: OutlineReader = readOutlineScript,
): Promise<OutlineEntry[]> {
  try {
    return await reader(pdfPath, signal);
  } catch (err) {
    if (signal?.aborted || err instanceof ExtractAbortedError) throw new ExtractAbortedError();
    try {
      await log(`PDF outline could not be read: ${describeError(err)} — detecting chapters as usual`);
    } catch {
      // The log is down; the extraction must not fail for it
    }
    return [];
  }
}
