export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const parts = [err.message];
  for (let cause = err.cause; cause instanceof Error; cause = cause.cause) {
    parts.push(cause.message);
  }
  return parts.join(" — ");
}

// Thrown by every long step a cancel interrupts. It lives here, not in lib/marker.ts beside the extraction
// that named it, because lib/pdf-outline.ts throws it while lib/marker.ts calls into that module — a value
// import both ways would be a cycle. marker.ts re-exports it, so its importers are unchanged.
export class ExtractAbortedError extends Error {
  constructor() {
    super("Extraction cancelled");
    this.name = "ExtractAbortedError";
  }
}
