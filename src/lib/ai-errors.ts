/**
 * Shared, isomorphic error taxonomy for the AI video pipeline.
 *
 * These helpers run on BOTH the server (inside server functions) and the client
 * (to render friendly messages), so this module must never import node-only APIs
 * at the top level.
 *
 * The whole point of this file: the user must never see a raw provider JSON body
 * or an HTTP status dump. Every failure is mapped to one of a small set of stable
 * codes with a clear, human message — and a 402 (out of credits) must never be
 * retried automatically.
 */

export type AiErrorCode =
  | "insufficient_credits"
  | "invalid_key"
  | "rate_limited"
  | "generation_failed"
  | "audio_failed"
  | "lipsync_failed"
  | "export_failed"
  | "unknown";

/** Which part of the pipeline raised the error, for a slightly more specific message. */
export type AiStage = "image" | "voice" | "lipsync" | "export" | "upload";

const MESSAGES: Record<AiErrorCode, string> = {
  // Exact copy required by the product spec.
  insufficient_credits:
    "Your AI provider has insufficient credits. Please add credits or update the API key in Settings.",
  invalid_key: "The API key is missing, invalid or expired. Open Settings and add a valid API key.",
  rate_limited:
    "The AI provider is rate-limiting requests right now. Wait a few seconds and try again.",
  generation_failed: "The AI provider could not generate this content. Try again in a moment.",
  audio_failed:
    "The voiceover could not be produced or attached to the video. Check the text-to-speech key in Settings and try again.",
  lipsync_failed:
    "Lip-sync could not be applied. The video was produced with the standard voice track instead.",
  export_failed:
    "The final MP4 could not be exported on this device. Try again in Chrome, Edge or Safari on desktop.",
  unknown: "Something went wrong while generating your video. Please try again.",
};

/** Errors marked non-retryable must NOT be auto-retried (e.g. 402 / bad key). */
const NON_RETRYABLE: ReadonlySet<AiErrorCode> = new Set(["insufficient_credits", "invalid_key"]);

export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly stage?: AiStage;
  readonly status?: number;

  constructor(code: AiErrorCode, opts?: { stage?: AiStage; status?: number; message?: string }) {
    super(opts?.message ?? MESSAGES[code]);
    this.name = "AiError";
    this.code = code;
    if (opts?.stage !== undefined) this.stage = opts.stage;
    if (opts?.status !== undefined) this.status = opts.status;
  }

  get retryable(): boolean {
    return !NON_RETRYABLE.has(this.code);
  }

  /**
   * Server functions serialize thrown errors down to a plain `message` string on
   * the wire. We encode the structured error into that string with a stable prefix
   * so the client can faithfully reconstruct it — never leaking a provider body.
   */
  toWireMessage(): string {
    const custom = this.message && this.message !== MESSAGES[this.code] ? this.message : undefined;
    return `${WIRE_PREFIX}${JSON.stringify({
      code: this.code,
      stage: this.stage ?? null,
      message: custom ?? null,
    })}`;
  }

  /** An ordinary Error whose message is the wire form — safe to `throw` from a server fn. */
  toWireError(): Error {
    return new Error(this.toWireMessage());
  }
}

const WIRE_PREFIX = "AIERR:";

/**
 * Normalize ANY thrown value into a wire-encoded Error for a server function to
 * throw. This guarantees the client never receives a raw provider body or stack —
 * only a stable code (+ optional safe message).
 */
export function toServerError(err: unknown): Error {
  if (err instanceof AiError) return err.toWireError();
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (raw.startsWith(WIRE_PREFIX)) return new Error(raw);
  // Unknown/unmapped: hand the client a generic code, never the raw text.
  return new AiError("unknown").toWireError();
}

export function isNonRetryable(code: AiErrorCode): boolean {
  return NON_RETRYABLE.has(code);
}

export function messageFor(code: AiErrorCode): string {
  return MESSAGES[code];
}

/**
 * Map a failed provider HTTP response to an AiError WITHOUT surfacing its body.
 * The raw detail is only ever logged server-side by the caller, never returned.
 */
export function fromHttpStatus(status: number, stage: AiStage): AiError {
  if (status === 402) return new AiError("insufficient_credits", { stage, status });
  if (status === 401 || status === 403) return new AiError("invalid_key", { stage, status });
  if (status === 429) return new AiError("rate_limited", { stage, status });
  const code: AiErrorCode = stage === "voice" ? "audio_failed" : "generation_failed";
  return new AiError(code, { stage, status });
}

/** Rebuild a structured error on the client from whatever a server function threw. */
export function parseWireError(err: unknown): AiError {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";

  if (raw.startsWith(WIRE_PREFIX)) {
    try {
      const parsed = JSON.parse(raw.slice(WIRE_PREFIX.length)) as {
        code?: AiErrorCode;
        stage?: AiStage | null;
        message?: string | null;
      };
      if (parsed.code && parsed.code in MESSAGES) {
        return new AiError(parsed.code, {
          ...(parsed.stage ? { stage: parsed.stage } : {}),
          ...(parsed.message ? { message: parsed.message } : {}),
        });
      }
    } catch {
      /* fall through to heuristics */
    }
  }

  if (err instanceof AiError) return err;

  // Defensive fallbacks for older shapes / network layers — still no raw JSON shown.
  if (/\b402\b|insufficient|credit|payment_required/i.test(raw))
    return new AiError("insufficient_credits");
  if (/\b401\b|\b403\b|invalid.*key|expired|unauthor/i.test(raw)) return new AiError("invalid_key");
  if (/\b429\b|rate.?limit|too many/i.test(raw)) return new AiError("rate_limited");
  return new AiError("unknown");
}

/** True when the thrown value is (or decodes to) a non-retryable credits/key error. */
export function isCreditsError(err: unknown): boolean {
  return parseWireError(err).code === "insufficient_credits";
}
