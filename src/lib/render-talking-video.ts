import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import { AiError } from "./ai-errors";

export type TalkingRenderOptions = {
  /** [mouth closed, mouth mid, mouth open] frames of the same person. */
  frames: string[];
  audioBase64: string;
  audioMimeType: string;
  logo?: string | null;
  cta?: string;
  brandColor: string;
  width: number;
  height: number;
  durationSec?: number;
  fps?: number;
  /** Linear voice gain applied to the EXPORTED track. 0 = silent, 1 = normal, up to 1.5. */
  volume?: number;
  onProgress?: (pct: number) => void;
  /** Reports real pipeline stages so the UI can tick genuine steps, not a fake bar. */
  onStage?: (stage: "sync" | "render") => void;
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new AiError("export_failed", { message: "Could not load a generated frame." }));
    img.src = src;
  });
}

function base64ToBytes(b64: string) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  zoom: number,
) {
  const scale = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Per-frame loudness of the voiceover, used to drive mouth shapes (lip-sync). */
function buildEnvelope(buffer: AudioBuffer, totalFrames: number, durationSec: number) {
  const data = buffer.getChannelData(0);
  const env = new Float32Array(totalFrames);
  let peak = 0;
  for (let f = 0; f < totalFrames; f++) {
    const start = Math.floor((f / totalFrames) * durationSec * buffer.sampleRate);
    const end = Math.min(
      data.length,
      Math.floor(((f + 1) / totalFrames) * durationSec * buffer.sampleRate),
    );
    let sum = 0;
    let n = 0;
    for (let i = start; i < end; i += 4) {
      sum += data[i]! * data[i]!;
      n++;
    }
    const rms = n ? Math.sqrt(sum / n) : 0;
    env[f] = rms;
    if (rms > peak) peak = rms;
  }
  if (peak > 0) for (let f = 0; f < totalFrames; f++) env[f] = env[f]! / peak;
  return env;
}

/** Decode the mp3 voiceover to a 48 kHz AudioBuffer. Throws audio_failed if it can't. */
async function decodeVoice(audioBase64: string): Promise<AudioBuffer> {
  const Ctor: typeof AudioContext =
    (window as unknown as { AudioContext: typeof AudioContext }).AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new AiError("audio_failed", { message: "This browser cannot decode audio." });

  let ctx: AudioContext;
  try {
    ctx = new Ctor({ sampleRate: 48000 });
  } catch {
    ctx = new Ctor();
  }
  try {
    const bytes = base64ToBytes(audioBase64);
    const buf = await ctx.decodeAudioData(bytes.buffer.slice(0) as ArrayBuffer);
    if (!buf || buf.length === 0) throw new Error("empty");
    return buf;
  } catch {
    throw new AiError("audio_failed", {
      message: "The generated voiceover could not be decoded. Try regenerating the voice.",
    });
  } finally {
    void ctx.close();
  }
}

/**
 * Peak-normalize the voice to a healthy level, then apply the user's volume, so the
 * exported MP4 always has clearly AUDIBLE sound (a quiet or clipped track is what
 * makes a file "play silent" on WhatsApp). Returns the fitted timeline buffer.
 */
function buildAudioTrack(voice: AudioBuffer, durationSec: number, volume: number): AudioBuffer {
  const sampleRate = voice.sampleRate;
  const channels = Math.max(1, voice.numberOfChannels);
  const length = Math.round(sampleRate * durationSec);
  const track = new AudioBuffer({ length, sampleRate, numberOfChannels: channels });

  // Find the true peak across channels for normalization.
  let peak = 0;
  for (let c = 0; c < channels; c++) {
    const src = voice.getChannelData(c);
    for (let i = 0; i < src.length; i++) {
      const a = Math.abs(src[i]!);
      if (a > peak) peak = a;
    }
  }
  const normalize = peak > 0.001 ? 0.92 / peak : 1;
  const gain = normalize * Math.max(0, volume);

  const copyLen = Math.min(length, voice.length);
  for (let c = 0; c < channels; c++) {
    const src = voice.getChannelData(c);
    const dst = track.getChannelData(c);
    for (let i = 0; i < copyLen; i++) {
      // Soft clip to keep it from distorting after gain.
      dst[i] = Math.max(-1, Math.min(1, src[i]! * gain));
    }
  }
  return track;
}

/**
 * Renders a vertical MP4 (H.264 video + AAC audio, 30 fps, 48 kHz) that plays natively
 * with sound on Android, iPhone, WhatsApp, TikTok and Instagram.
 *
 * The voice track is muxed in the same file (native merge). If the browser cannot
 * encode AAC we FAIL loudly rather than export a silent clip — a muted MP4 is a bug,
 * not a valid result.
 */
export async function renderTalkingMp4(opts: TalkingRenderOptions): Promise<{
  url: string;
  blob: Blob;
  durationSec: number;
  hasAudio: true;
}> {
  const fps = opts.fps ?? 30;
  const durationSec = opts.durationSec ?? 15;
  const w = opts.width;
  const h = opts.height;
  const volume = opts.volume ?? 1;

  const videoConfig = { codec: "avc" as const, bitrate: 6_000_000 };
  const audioConfig = { codec: "aac" as const, bitrate: 128_000 };

  if (!(await canEncodeVideo("avc", { width: w, height: h }))) {
    throw new AiError("export_failed", {
      message:
        "This browser can't encode H.264 MP4. Open BrandMotion AI in Chrome, Edge or Safari on desktop to export.",
    });
  }
  if (!(await canEncodeAudio("aac"))) {
    throw new AiError("export_failed", {
      message:
        "This browser can't encode AAC audio, so the video would export silent. Use Chrome, Edge or Safari on desktop.",
    });
  }

  const images = await Promise.all(opts.frames.filter(Boolean).map(loadImage));
  if (!images.length) throw new AiError("export_failed", { message: "No frames to render." });
  const logoImg = opts.logo ? await loadImage(opts.logo) : null;

  // --- Stage: synchronizing speech (decode voice + build lip-sync envelope) ---
  opts.onStage?.("sync");
  const voice = await decodeVoice(opts.audioBase64);
  const track = buildAudioTrack(voice, durationSec, volume);
  const totalFrames = Math.round(durationSec * fps);
  const envelope = buildEnvelope(track, totalFrames, durationSec);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx)
    throw new AiError("export_failed", { message: "Canvas is not supported in this browser." });

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const videoSource = new CanvasSource(canvas, videoConfig);
  output.addVideoTrack(videoSource, { frameRate: fps });
  const audioSource = new AudioBufferSource(audioConfig);
  output.addAudioTrack(audioSource);
  await output.start();

  const closed = images[0]!;
  const mid = images[1] ?? closed;
  const open = images[2] ?? mid;

  // --- Stage: rendering final video ---
  opts.onStage?.("render");
  for (let f = 0; f < totalFrames; f++) {
    const t = f / totalFrames;
    const level = envelope[f] ?? 0;
    const frame = level > 0.45 ? open : level > 0.15 ? mid : closed;

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    // single, slow, natural dolly-in — no flashy effects
    drawCover(ctx, frame, w, h, 1.02 + t * 0.06);

    if (logoImg) {
      const lw = w * 0.18;
      const lh = (logoImg.height / logoImg.width) * lw;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(logoImg, w * 0.06, h * 0.045, lw, lh);
      ctx.globalAlpha = 1;
    }

    if (opts.cta && t > 0.78) {
      const a = Math.min(1, (t - 0.78) / 0.06);
      const bw = w * 0.6;
      const bh = h * 0.062;
      const bx = (w - bw) / 2;
      const by = h * 0.88;
      ctx.globalAlpha = a;
      ctx.fillStyle = opts.brandColor;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = "#000000";
      ctx.font = `700 ${Math.round(bh * 0.42)}px "Space Grotesk", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(opts.cta, w / 2, by + bh / 2);
      ctx.textBaseline = "alphabetic";
      ctx.globalAlpha = 1;
    }

    await videoSource.add(f / fps, 1 / fps);
    if (f % 5 === 0) opts.onProgress?.(Math.round((f / totalFrames) * 100));
  }

  videoSource.close();
  await audioSource.add(track);
  audioSource.close();
  await output.finalize();

  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new AiError("export_failed", { message: "MP4 export produced no data." });
  const blob = new Blob([buffer], { type: "video/mp4" });
  opts.onProgress?.(100);
  return { url: URL.createObjectURL(blob), blob, durationSec, hasAudio: true };
}
