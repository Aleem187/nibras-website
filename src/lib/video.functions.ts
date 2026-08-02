import { createServerFn } from "@tanstack/react-start";
import { AiError, fromHttpStatus, toServerError } from "./ai-errors";
import { resolveKey } from "./key-store";

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const IMAGE_MODEL = "google/gemini-2.5-flash-image";

/** Pull the generated image URL out of the gateway's chat-completion response. */
function extractImage(payload: unknown): string | null {
  const pick = (obj: unknown, key: string): unknown =>
    obj && typeof obj === "object" ? (obj as Record<string, unknown>)[key] : undefined;
  const urlOf = (part: unknown): string | null => {
    const direct = pick(part, "url");
    if (typeof direct === "string") return direct;
    const nested = pick(pick(part, "image_url"), "url");
    return typeof nested === "string" ? nested : null;
  };

  const choices = pick(payload, "choices");
  const message = Array.isArray(choices) ? pick(choices[0], "message") : undefined;
  if (!message) return null;

  const images = pick(message, "images");
  if (Array.isArray(images)) {
    const fromImages = urlOf(images[0]);
    if (fromImages) return fromImages;
  }

  const content = pick(message, "content");
  if (Array.isArray(content)) {
    for (const part of content) {
      const url = urlOf(part);
      if (url) return url;
    }
  }
  return null;
}

async function renderKeyframe(key: string, instruction: string, imageDataUrl?: string | null) {
  const content: Array<Record<string, unknown>> = [{ type: "text", text: instruction }];
  if (imageDataUrl) content.push({ type: "image_url", image_url: { url: imageDataUrl } });

  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
    body: JSON.stringify({
      model: IMAGE_MODEL,
      messages: [{ role: "user", content }],
      modalities: ["image", "text"],
    }),
  });

  if (!res.ok) {
    // Raw provider body is logged server-side ONLY and never returned to the browser.
    const detail = await res.text().catch(() => "");
    console.error(`[image] provider ${res.status}: ${detail.slice(0, 500)}`);
    throw fromHttpStatus(res.status, "image");
  }
  const image = extractImage(await res.json());
  if (!image) throw new AiError("generation_failed", { stage: "image" });
  return image;
}

type SceneInput = {
  imageDataUrl?: string | null;
  prompt: string;
  scene: string;
  shot: string;
  lockDesign: boolean;
  frames?: number;
};

export const generateSceneFrames = createServerFn({ method: "POST" })
  .inputValidator((input: SceneInput) => input)
  .handler(async ({ data }): Promise<{ images: string[] }> => {
    try {
      const resolved = await resolveKey("image");
      if (!resolved) throw new AiError("invalid_key", { stage: "image" });

      const lock = data.lockDesign
        ? "CRITICAL: reproduce the uploaded product pixel-accurately — identical design, logo, colors, shape, text and packaging. Do not redesign, restyle or relabel it."
        : "Keep the product recognisable.";

      const base = [
        `Cinematic commercial product photography. Shot type: ${data.shot}. Scene: ${data.scene}.`,
        data.prompt,
        "Premium studio lighting, soft key light with warm rim light, shallow depth of field, photoreal, 4K advertising quality.",
        lock,
      ].join(" ");

      const shots = [
        "Wide establishing frame with generous negative space around the subject.",
        "Medium hero frame, subject centred, dramatic lighting falloff.",
        "Tight detail close-up on the product surface and logo.",
      ].slice(0, Math.min(3, Math.max(1, data.frames ?? 3)));

      const images = await Promise.all(
        shots.map((s) => renderKeyframe(resolved.key, `${base} ${s}`, data.imageDataUrl)),
      );
      return { images };
    } catch (err) {
      throw toServerError(err);
    }
  });

type TalkingInput = {
  imageDataUrl?: string | null;
  scene: string;
  shot: string;
  lockDesign: boolean;
};

/**
 * Builds a single talking spokesperson: one hero frame of a real person wearing/holding
 * the EXACT uploaded product (design, logo, colours, text preserved), then mouth-shape
 * variants of that same frame so the render can drive natural lip movement against the
 * voiceover.
 */
export const generateTalkingFrames = createServerFn({ method: "POST" })
  .inputValidator((input: TalkingInput) => input)
  .handler(async ({ data }): Promise<{ frames: string[] }> => {
    try {
      const resolved = await resolveKey("image");
      if (!resolved) throw new AiError("invalid_key", { stage: "image" });
      const key = resolved.key;

      const lock = data.lockDesign
        ? "CRITICAL: the product must be pixel-identical to the uploaded image — same design, logo, colors, shape, text and stitching. Never redesign, restyle or relabel it."
        : "Keep the product recognisable.";

      const hero = [
        "Photoreal vertical 9:16 portrait video still of ONE real person, waist-up, facing camera and talking to the viewer.",
        `The person is ${
          data.shot.toLowerCase().includes("hold") ? "holding" : "wearing"
        } the exact product from the uploaded image, clearly visible in frame.`,
        `Location: ${data.scene}.`,
        "Natural skin texture, premium soft key light with warm rim light, shallow depth of field, clean composition, no text or graphics anywhere in the image.",
        lock,
        "Mouth closed, neutral confident expression.",
      ].join(" ");

      const baseFrame = await renderKeyframe(key, hero, data.imageDataUrl);

      const mouthPrompts = [
        "Edit ONLY the mouth of this exact photo: lips slightly parted, mid-speech. Keep the identical person, pose, hands, clothing, product, lighting, framing and background — change nothing else.",
        "Edit ONLY the mouth of this exact photo: mouth open wider as if speaking a vowel. Keep the identical person, pose, hands, clothing, product, lighting, framing and background — change nothing else.",
      ];

      // Mouth variants are best-effort: if one fails we fall back to the hero frame so
      // the pipeline still renders (graceful lip-sync degradation, not a hard failure).
      const variants = await Promise.all(
        mouthPrompts.map((p) => renderKeyframe(key, p, baseFrame).catch(() => baseFrame)),
      );

      return { frames: [baseFrame, ...variants] };
    } catch (err) {
      throw toServerError(err);
    }
  });
