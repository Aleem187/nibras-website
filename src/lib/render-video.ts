export type RenderOptions = {
  images: string[];
  logo?: string | null;
  captions: string[];
  showCaptions: boolean;
  cta: string;
  brandColor: string;
  width: number;
  height: number;
  fps?: number;
  secondsPerShot?: number;
  onProgress?: (pct: number) => void;
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load a generated frame"));
    img.src = src;
  });
}

function pickMimeType() {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  zoom: number,
  panX: number,
) {
  const scale = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (w - dw) / 2 + panX, (h - dh) / 2, dw, dh);
}

/** Renders a real video file in the browser from AI keyframes + brand overlays. */
export async function renderBrandVideo(opts: RenderOptions): Promise<{ url: string; blob: Blob }> {
  const fps = opts.fps ?? 30;
  const perShot = opts.secondsPerShot ?? 2.5;
  const frames = await Promise.all(opts.images.map(loadImage));
  if (!frames.length) throw new Error("No frames to render");

  const canvas = document.createElement("canvas");
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported in this browser");

  const stream = canvas.captureStream(fps);
  const mimeType = pickMimeType();
  const recorder = new MediaRecorder(
    stream,
    mimeType ? { mimeType, videoBitsPerSecond: 8_000_000 } : undefined,
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
  });

  const totalFrames = Math.round(frames.length * perShot * fps);
  const w = canvas.width;
  const h = canvas.height;
  const logoImg = opts.logo ? await loadImage(opts.logo) : null;

  recorder.start();

  for (let f = 0; f < totalFrames; f++) {
    const t = f / totalFrames;
    const shotLen = totalFrames / frames.length;
    const idx = Math.min(frames.length - 1, Math.floor(f / shotLen));
    const local = (f - idx * shotLen) / shotLen;

    ctx.fillStyle = "#0b0b0d";
    ctx.fillRect(0, 0, w, h);

    // smooth camera: slow dolly-in with slight drift
    const zoom = 1.06 + easeInOut(local) * 0.12;
    const pan = (local - 0.5) * w * 0.04 * (idx % 2 === 0 ? 1 : -1);
    ctx.save();
    drawCover(ctx, frames[idx]!, w, h, zoom, pan);
    ctx.restore();

    // crossfade into the next shot
    const fadeWindow = 0.18;
    if (local > 1 - fadeWindow && idx < frames.length - 1) {
      const a = (local - (1 - fadeWindow)) / fadeWindow;
      ctx.save();
      ctx.globalAlpha = easeInOut(a);
      drawCover(ctx, frames[idx + 1]!, w, h, 1.06, 0);
      ctx.restore();
    }

    // cinematic grade: vignette + brand light
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.22, 0, w * 0.5, h * 0.22, h * 0.6);
    glow.addColorStop(0, `${opts.brandColor}33`);
    glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.75);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    // intro / outro fade
    const fadeIn = Math.min(1, f / (fps * 0.5));
    const fadeOut = Math.min(1, (totalFrames - f) / (fps * 0.5));
    const dark = 1 - Math.min(fadeIn, fadeOut);
    if (dark > 0) {
      ctx.fillStyle = `rgba(0,0,0,${dark})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (logoImg) {
      const lw = w * 0.22;
      const lh = (logoImg.height / logoImg.width) * lw;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(logoImg, w * 0.06, h * 0.05, lw, lh);
      ctx.globalAlpha = 1;
    }

    if (opts.showCaptions && opts.captions.length) {
      const line = opts.captions[Math.min(opts.captions.length - 1, idx)] ?? "";
      if (line) {
        const fontSize = Math.round(w * 0.055);
        ctx.font = `700 ${fontSize}px "Space Grotesk", system-ui, sans-serif`;
        ctx.textAlign = "center";
        const words = line.split(/\s+/);
        const lines: string[] = [];
        let current = "";
        for (const word of words) {
          const next = current ? `${current} ${word}` : word;
          if (ctx.measureText(next).width > w * 0.82 && current) {
            lines.push(current);
            current = word;
          } else current = next;
        }
        if (current) lines.push(current);
        const baseY = h * 0.8 - (lines.length - 1) * fontSize * 1.25;
        lines.forEach((l, i) => {
          const y = baseY + i * fontSize * 1.25;
          const tw = ctx.measureText(l).width;
          ctx.fillStyle = "rgba(0,0,0,0.55)";
          ctx.fillRect(w / 2 - tw / 2 - 18, y - fontSize, tw + 36, fontSize * 1.35);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(l, w / 2, y + fontSize * 0.15);
        });
      }
    }

    // CTA reveals in the final third
    if (t > 0.62 && opts.cta) {
      const a = easeInOut(Math.min(1, (t - 0.62) / 0.15));
      const bw = w * 0.62;
      const bh = h * 0.075;
      const bx = (w - bw) / 2;
      const by = h * 0.88 - (1 - a) * 40;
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

    opts.onProgress?.(Math.round((f / totalFrames) * 100));
    await new Promise((r) => setTimeout(r, 1000 / fps));
  }

  recorder.stop();
  const blob = await done;
  opts.onProgress?.(100);
  return { url: URL.createObjectURL(blob), blob };
}
