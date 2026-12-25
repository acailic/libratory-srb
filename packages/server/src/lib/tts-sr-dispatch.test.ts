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
});
