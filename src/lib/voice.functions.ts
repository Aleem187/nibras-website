import { createServerFn } from "@tanstack/react-start";
import { AiError, fromHttpStatus, toServerError } from "./ai-errors";
import { resolveKey } from "./key-store";

type VoiceInput = {
  script: string;
  voice: string;
  language: string;
  /** Playback rate baked into the speech. Default 0.85 → deliberately slow & clear. */
  speed?: number;
};

const SPEECH = "https://ai.gateway.lovable.dev/v1/audio/speech";

/**
 * tts-1-hd honours an explicit `speed` (0.25–4.0) and a fixed set of natural voices,
 * which is what lets us GUARANTEE the ~0.85x slow, clearly-pronounced delivery the
 * spec asks for (gpt-4o-mini-tts only steers pace loosely via instructions).
 */
const TTS_MODEL = "openai/tts-1-hd";

/** Map the app's spokesperson labels to concrete, natural OpenAI voices. */
const VOICE_MAP: Record<string, string> = {
  "Confident male": "onyx",
  "Warm female": "shimmer",
  "Energetic hype": "fable",
  "Calm narrator": "nova",
};

const DEFAULT_SPEED = 0.85;

function clampSpeed(v: number | undefined): number {
  if (typeof v !== "number" || Number.isNaN(v)) return DEFAULT_SPEED;
  return Math.min(1.2, Math.max(0.7, v));
}

/**
 * Light, non-destructive normalization so the voice pauses naturally: each line the
 * user wrote becomes its own sentence, giving clear breaks and calm pacing without
 * changing their words.
 */
function pace(script: string): string {
  return script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (/[.!?…,:;]$/.test(line) ? line : `${line}.`))
    .join("\n");
}

function bytesToBase64(buf: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < buf.length; i += 0x8000) {
    binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Generates the spokesperson voiceover as an MP3 (base64) for muxing into the MP4. */
export const generateVoiceover = createServerFn({ method: "POST" })
  .inputValidator((input: VoiceInput) => input)
  .handler(async ({ data }): Promise<{ audioBase64: string; mimeType: string; speed: number }> => {
    try {
      const resolved = await resolveKey("tts");
      if (!resolved) throw new AiError("invalid_key", { stage: "voice" });

      const text = pace(data.script);
      if (!text) {
        throw new AiError("audio_failed", {
          stage: "voice",
          message: "Add a voice script for the spokesperson to say.",
        });
      }

      const speed = clampSpeed(data.speed);
      const voice = VOICE_MAP[data.voice] ?? "onyx";

      const res = await fetch(SPEECH, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resolved.key}`,
        },
        body: JSON.stringify({
          model: TTS_MODEL,
          input: text,
          voice,
          response_format: "mp3",
          speed,
        }),
      });

      if (!res.ok) {
        // Log the raw provider detail server-side ONLY; never return it.
        const detail = await res.text().catch(() => "");
        console.error(`[voiceover] provider ${res.status}: ${detail.slice(0, 500)}`);
        throw fromHttpStatus(res.status, "voice");
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length < 128) throw new AiError("audio_failed", { stage: "voice" });

      return { audioBase64: bytesToBase64(buf), mimeType: "audio/mpeg", speed };
    } catch (err) {
      throw toServerError(err);
    }
  });
