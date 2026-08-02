import { createServerFn } from "@tanstack/react-start";
import { AiError } from "./ai-errors";

function fail(message: string): never {
  throw new AiError("generation_failed", { stage: "upload", message }).toWireError();
}

type UploadInput = { imageDataUrl?: string | null };

const MAX_BYTES = 12 * 1024 * 1024; // 12 MB decoded ceiling

/**
 * Step 1 of the pipeline — "Uploading image".
 *
 * A REAL server round-trip that validates the uploaded product image server-side
 * (mime type + decoded size) before any paid generation runs. This is what makes
 * the first progress step represent actual completed server work rather than a
 * cosmetic delay.
 */
export const prepareUpload = createServerFn({ method: "POST" })
  .inputValidator((input: UploadInput) => input)
  .handler(async ({ data }): Promise<{ ok: true; bytes: number; mime: string }> => {
    const url = data.imageDataUrl ?? "";
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (!match) fail("Please upload a valid PNG or JPG product image before generating.");
    const mime = match![1]!;
    const base64 = match![2]!;
    const bytes = Math.floor((base64.length * 3) / 4);
    if (bytes > MAX_BYTES) fail("That image is over 12 MB. Please upload a smaller product photo.");
    return { ok: true, bytes, mime };
  });
