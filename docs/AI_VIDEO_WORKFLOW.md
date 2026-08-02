# AI Video Generation Workflow

End-to-end pipeline that turns an uploaded product image into a vertical MP4 with a
natural, slow-spoken voiceover — WhatsApp / TikTok / Instagram / Android / iPhone ready.

## Pipeline & progress steps

Each progress step flips to "done" only after the underlying process actually finishes
— there is **no cosmetic progress bar**.

| Step | Where | What actually runs |
| --- | --- | --- |
| 1. Uploading image | server (`prepareUpload`) | Validates the product image (mime + size) server-side |
| 2. Generating visuals | server (`generateTalkingFrames`) | Generates the spokesperson holding/wearing the exact product + mouth-shape variants |
| 3. Generating voice | server (`generateVoiceover`) | Text-to-speech at ~0.85× (slow, clear) |
| 4. Synchronizing speech | browser | Decodes the voice, builds a loudness envelope that drives lip movement |
| 5. Rendering final video | browser (WebCodecs) | Encodes H.264 video frame-by-frame (reports a real %) |
| 6. Export ready | browser | Muxes the AAC voice track into the MP4 |

## Export format

`MP4` · `H.264 (avc)` video · `AAC` audio · `48 kHz` · `30 FPS` · vertical/square/portrait.
If the browser cannot encode AAC the export **fails loudly** rather than producing a
silent file — a muted MP4 is treated as a bug, not a valid result. The voice track is
peak-normalized and volume-adjusted so the downloaded file is always clearly audible.

## Lip-sync

Native audio is not produced by the image model, so — per spec — the voice is generated
separately and merged with the video. Mouth-shape frames are switched against the voice
loudness envelope for synchronized lip movement. If a mouth-variant frame fails to
generate, the pipeline degrades gracefully to the base frame instead of erroring.

## API keys (Settings)

Keys are **server-side only** and never sent to the browser. The Settings dialog only
ever receives `configured` / source / last-4 hint — never key material.

Resolution order per capability (image / video / tts): a key saved in Settings wins,
otherwise the first matching environment variable is used. See `.env.example`:

- `IMAGE_API_KEY` → `LOVABLE_API_KEY`
- `VIDEO_API_KEY` → `LOVABLE_API_KEY`
- `TTS_API_KEY` → `LOVABLE_API_KEY`

Runtime-saved keys are written to `BRANDMOTION_DATA_DIR` (default `./.brandmotion`,
gitignored). On read-only hosts they are kept in server memory for the process lifetime.

## Error handling

All provider failures are mapped to stable, friendly messages — raw JSON / status bodies
are **logged server-side only**, never shown to the user.

| Condition | Behaviour |
| --- | --- |
| `402` insufficient credits | "Your AI provider has insufficient credits. Please add credits or update the API key in Settings." — **no automatic retry** |
| `401 / 403` expired/invalid key | Prompt to update the key in Settings |
| `429` rate limited | Ask to wait and retry |
| generation / audio / export failure | Specific message + the failing step marked in red |

## Verification status

- `tsc --noEmit`: passes.
- `eslint` / `prettier`: pass (no errors).
- Full `vite build` and live AI calls could not be exercised in this sandbox: the
  `@lovable.dev/*` build plugin registry and the AI gateway are network-blocked here,
  and no funded API key is available. Run `bun install && bun run dev` on Lovable (or any
  host with a funded key) to exercise generation, audio and the WhatsApp download.
