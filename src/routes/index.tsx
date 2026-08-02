import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import {
  Captions,
  Clapperboard,
  Download,
  Image as ImageIcon,
  Languages,
  Music4,
  Palette,
  Play,
  RefreshCw,
  Settings,
  Sparkles,
  Upload,
  UserRound,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import { Chip, Field, Panel, Toggle, inputClass } from "@/components/studio-ui";
import { ProgressSteps, type StepKey, type StepState } from "@/components/progress-steps";
import { SettingsDialog } from "@/components/settings-dialog";
import { generateTalkingFrames } from "@/lib/video.functions";
import { generateVoiceover } from "@/lib/voice.functions";
import { prepareUpload } from "@/lib/upload.functions";
import { getKeyStatus } from "@/lib/api-keys.functions";
import type { KeyStatus } from "@/lib/key-store";
import { renderTalkingMp4 } from "@/lib/render-talking-video";
import { AiError, parseWireError } from "@/lib/ai-errors";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BrandMotion AI — AI Product Video Generator" },
      {
        name: "description",
        content:
          "Turn any product photo into a realistic AI model video with spokespeople, multilingual voiceovers, lip-sync, captions and HD social exports.",
      },
      { property: "og:title", content: "BrandMotion AI — AI Product Video Generator" },
      {
        property: "og:description",
        content:
          "Upload a product image and generate on-brand model, spokesperson and scene videos for Reels, TikTok, Shorts and more.",
      },
    ],
  }),
  component: Studio,
});

const FORMATS = [
  { id: "reels", label: "Instagram Reels", ratio: "9:16" },
  { id: "tiktok", label: "TikTok", ratio: "9:16" },
  { id: "shorts", label: "YouTube Shorts", ratio: "9:16" },
  { id: "facebook", label: "Facebook", ratio: "4:5" },
  { id: "square", label: "Square Post", ratio: "1:1" },
] as const;

const SHOT_TYPES = ["Model wearing", "Model holding", "Spokesperson presenting", "Product only"];
const SCENES = ["Studio seamless", "Gym floor", "Boxing ring", "Outdoor street", "Kitchen counter"];
const LANGUAGES = ["English", "Spanish", "Arabic", "Hindi", "French", "German", "Portuguese"];
const VOICES = ["Confident male", "Warm female", "Energetic hype", "Calm narrator"];
const MUSIC = ["Cinematic build", "Hip-hop drive", "Soft ambient", "No music"];

const ALL_PENDING: Record<StepKey, StepState> = {
  upload: "pending",
  visuals: "pending",
  voice: "pending",
  sync: "pending",
  render: "pending",
  export: "pending",
};

function Studio() {
  const [product, setProduct] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [shot, setShot] = useState(SHOT_TYPES[0]!);
  const [scene, setScene] = useState(SCENES[0]!);
  const [prompt, setPrompt] = useState(
    "Athletic model wearing the exact gloves, slow push-in shot, warm rim light, product logo fully visible.",
  );
  const [script, setScript] = useState(
    "These aren't just gloves — they're built for the last round.\nTriple-density foam. Locked-in wrist support.\nTap the link and train harder today.",
  );
  const [format, setFormat] = useState<(typeof FORMATS)[number]["id"]>("reels");
  const [language, setLanguage] = useState(LANGUAGES[0]!);
  const [voice, setVoice] = useState(VOICES[0]!);
  const [music, setMusic] = useState(MUSIC[0]!);
  const [cta, setCta] = useState("Shop Now");
  const [brandColor, setBrandColor] = useState("#ff6a2b");
  const [tone, setTone] = useState("Bold, motivational, direct");
  const [audience, setAudience] = useState("Combat sport athletes, 18–34");

  const [lipsync, setLipsync] = useState(true);
  const [bgReplace, setBgReplace] = useState(true);
  const [lockDesign, setLockDesign] = useState(true);

  // Voice controls
  const [speed, setSpeed] = useState(0.85); // slow, clear default
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(true);

  const [steps, setSteps] = useState<Record<StepKey, StepState>>(ALL_PENDING);
  const [renderPct, setRenderPct] = useState(0);
  const [rendered, setRendered] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [error, setError] = useState<AiError | null>(null);
  const [needsCredits, setNeedsCredits] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Preview voice
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  // Settings
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statuses, setStatuses] = useState<KeyStatus[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const buildFrames = useServerFn(generateTalkingFrames);
  const generateVoice = useServerFn(generateVoiceover);
  const uploadImage = useServerFn(prepareUpload);
  const fetchStatus = useServerFn(getKeyStatus);

  useEffect(() => {
    fetchStatus()
      .then((r) => setStatuses(r.keys))
      .catch(() => {});
  }, [fetchStatus]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Keep the result player in sync with the mute/volume controls.
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
      videoRef.current.volume = Math.min(1, Math.max(0, volume));
    }
  }, [muted, volume, videoUrl]);

  const ratio = FORMATS.find((f) => f.id === format)!.ratio;

  function setStep(next: Record<StepKey, StepState>, key: StepKey, state: StepState) {
    next[key] = state;
    setSteps({ ...next });
  }

  function handleError(err: unknown, activeStep: StepKey, next: Record<StepKey, StepState>) {
    const aiErr = parseWireError(err);
    setStep(next, activeStep, "error");
    if (aiErr.code === "insufficient_credits") {
      // 402 → show the clear message, DO NOT auto-retry.
      setNeedsCredits(true);
      setError(null);
    } else {
      setError(aiErr);
    }
  }

  async function generate() {
    if (generating) return;
    if (!product) {
      setError(new AiError("generation_failed", { message: "Upload a product image first." }));
      return;
    }
    setError(null);
    setNeedsCredits(false);
    setRendered(false);
    setRenderPct(0);
    setGenerating(true);
    const next: Record<StepKey, StepState> = { ...ALL_PENDING };
    setSteps({ ...next });

    let current: StepKey = "upload";
    try {
      // 1 — Uploading image (real server-side validation round-trip)
      current = "upload";
      setStep(next, "upload", "active");
      await uploadImage({ data: { imageDataUrl: product } });
      setStep(next, "upload", "done");

      // 2 — Generating visuals
      current = "visuals";
      setStep(next, "visuals", "active");
      const { frames } = await buildFrames({
        data: {
          imageDataUrl: product,
          scene: bgReplace ? scene : "Keep the original background",
          shot,
          lockDesign,
        },
      });
      setStep(next, "visuals", "done");

      // 3 — Generating voice
      current = "voice";
      setStep(next, "voice", "active");
      const { audioBase64, mimeType } = await generateVoice({
        data: { script, voice, language, speed },
      });
      setStep(next, "voice", "done");

      const [w, h] =
        ratio === "9:16" ? [1080, 1920] : ratio === "1:1" ? [1080, 1080] : [1080, 1350];

      // 4 & 5 — Synchronizing speech + rendering final video
      current = "sync";
      setStep(next, "sync", "active");
      const { url } = await renderTalkingMp4({
        frames,
        audioBase64,
        audioMimeType: mimeType,
        logo,
        cta,
        brandColor,
        width: w,
        height: h,
        durationSec: 15,
        volume,
        onStage: (stage) => {
          if (stage === "sync") {
            current = "sync";
            setStep(next, "sync", "active");
          } else {
            setStep(next, "sync", "done");
            current = "render";
            setStep(next, "render", "active");
          }
        },
        onProgress: (p) => setRenderPct(p),
      });
      setStep(next, "render", "done");

      // 6 — Export ready
      setStep(next, "export", "done");
      setVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setRendered(true);
      setMuted(false); // reveal the audio on the fresh render
    } catch (err) {
      handleError(err, current, next);
    } finally {
      setGenerating(false);
    }
  }

  async function previewVoice() {
    if (previewBusy) return;
    setPreviewBusy(true);
    setError(null);
    try {
      const { audioBase64, mimeType } = await generateVoice({
        data: { script, voice, language, speed },
      });
      const src = `data:${mimeType};base64,${audioBase64}`;
      setPreviewSrc(src);
      // Let the element mount/update, then play with the current volume.
      requestAnimationFrame(() => {
        const el = previewAudioRef.current;
        if (el) {
          el.volume = Math.min(1, Math.max(0, volume));
          el.muted = false;
          el.currentTime = 0;
          void el.play().catch(() => {});
        }
      });
    } catch (err) {
      const aiErr = parseWireError(err);
      if (aiErr.code === "insufficient_credits") setNeedsCredits(true);
      else setError(aiErr);
    } finally {
      setPreviewBusy(false);
    }
  }

  function download() {
    if (!videoUrl) return;
    const a = document.createElement("a");
    a.href = videoUrl;
    a.download = `brandmotion-${format}.mp4`;
    a.click();
  }

  function readFile(file: File | undefined, set: (v: string) => void) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => set(String(reader.result));
    reader.readAsDataURL(file);
  }

  const aspect = ratio === "9:16" ? "9 / 16" : ratio === "1:1" ? "1 / 1" : "4 / 5";
  const wordCount = script.trim() ? script.trim().split(/\s+/).length : 0;
  const resolution = ratio === "9:16" ? "1080×1920" : ratio === "1:1" ? "1080×1080" : "1080×1350";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-brand text-primary-foreground">
            <Clapperboard className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display truncate text-base font-bold">BrandMotion AI</h1>
            <p className="hidden text-xs text-muted-foreground sm:block">
              Product photo → cinematic AI video
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <Settings className="size-4" /> <span className="hidden sm:inline">Settings</span>
            </button>
            <button
              onClick={() => void generate()}
              disabled={generating}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              <Sparkles className="size-4" />
              {generating ? "Generating…" : "Generate"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-5 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_400px_minmax(0,1fr)]">
        {/* LEFT */}
        <div className="space-y-5">
          <Panel title="Product" step="Step 1" icon={<Upload className="size-4" />}>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-secondary/30 p-6 text-center hover:border-ring">
              {product ? (
                <img
                  src={product}
                  alt="Uploaded product"
                  className="max-h-40 rounded-lg object-contain"
                />
              ) : (
                <>
                  <ImageIcon className="size-6 text-muted-foreground" />
                  <span className="text-sm font-medium">Upload product image</span>
                  <span className="text-xs text-muted-foreground">
                    Gloves, apparel, supplements, accessories — PNG or JPG
                  </span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => readFile(e.target.files?.[0], setProduct)}
              />
            </label>
            <div className="mt-3">
              <Toggle
                label="Lock exact design"
                hint="Preserve logo, colors, shape and text"
                checked={lockDesign}
                onChange={setLockDesign}
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {SHOT_TYPES.map((s) => (
                <Chip key={s} active={shot === s} onClick={() => setShot(s)}>
                  {s}
                </Chip>
              ))}
            </div>
          </Panel>

          <Panel title="Scene & prompt" step="Step 2" icon={<Wand2 className="size-4" />}>
            <div className="mb-3 flex flex-wrap gap-2">
              {SCENES.map((s) => (
                <Chip key={s} active={scene === s} onClick={() => setScene(s)}>
                  {s}
                </Chip>
              ))}
            </div>
            <Field label="Describe the shot">
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className={inputClass}
              />
            </Field>
            <div className="mt-3 space-y-1">
              <Toggle
                label="Background replacement"
                hint="Composite the model into the chosen scene"
                checked={bgReplace}
                onChange={setBgReplace}
              />
              <Toggle
                label="Automatic lip-sync"
                hint="Match spokesperson mouth to voiceover"
                checked={lipsync}
                onChange={setLipsync}
              />
            </div>
          </Panel>

          <Panel title="Voice script" step="Step 3" icon={<Captions className="size-4" />}>
            <Field label="What the spokesperson says">
              <textarea
                rows={5}
                value={script}
                onChange={(e) => setScript(e.target.value)}
                className={cn(inputClass, "leading-relaxed")}
                placeholder="Type the words the AI presenter should speak…"
              />
            </Field>
            <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {wordCount} words · ~{Math.max(5, Math.round(wordCount / 2.6))}s
              </span>
              <button
                onClick={() => void previewVoice()}
                disabled={previewBusy || !script.trim()}
                className="inline-flex items-center gap-1 text-accent hover:underline disabled:opacity-50"
              >
                {previewBusy ? (
                  <RefreshCw className="size-3 animate-spin" />
                ) : (
                  <Play className="size-3" />
                )}
                Preview voice
              </button>
            </div>
            {previewSrc ? (
              <audio ref={previewAudioRef} src={previewSrc} controls className="mt-2 w-full" />
            ) : null}
          </Panel>
        </div>

        {/* CENTER PREVIEW */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="panel p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold tracking-wide uppercase">Preview</h3>
              <span className="text-xs text-muted-foreground">
                {ratio} · {FORMATS.find((f) => f.id === format)!.label}
              </span>
            </div>
            <div
              className="relative mx-auto w-full max-w-[320px] overflow-hidden rounded-2xl border border-border bg-secondary/50"
              style={{ aspectRatio: aspect }}
            >
              {videoUrl ? (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  controls
                  loop
                  playsInline
                  autoPlay
                  muted={muted}
                  className="absolute inset-0 size-full object-cover"
                />
              ) : (
                <>
                  <div
                    className="absolute inset-0 opacity-70"
                    style={{
                      background: `radial-gradient(80% 60% at 50% 20%, ${brandColor}55, transparent 70%)`,
                    }}
                  />
                  {product ? (
                    <img
                      src={product}
                      alt="Product preview"
                      className="absolute inset-0 m-auto max-h-[55%] max-w-[70%] object-contain drop-shadow-2xl"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                      <UserRound className="size-8" />
                      <p className="px-6 text-center text-xs">
                        Upload a product to preview your AI model scene
                      </p>
                    </div>
                  )}

                  {logo ? (
                    <img src={logo} alt="Brand logo" className="absolute top-3 left-3 h-7 w-auto" />
                  ) : null}

                  <div className="absolute right-4 bottom-4 left-4">
                    <span
                      className="block rounded-full py-2 text-center text-sm font-semibold text-black"
                      style={{ backgroundColor: brandColor }}
                    >
                      {cta}
                    </span>
                  </div>
                </>
              )}

              {generating ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/85 p-5">
                  <div className="w-full max-w-[220px]">
                    <ProgressSteps states={steps} renderPct={renderPct} />
                  </div>
                </div>
              ) : null}
            </div>

            {/* Mute / unmute for the rendered result */}
            {videoUrl && !generating ? (
              <div className="mt-3 flex items-center justify-center">
                <button
                  onClick={() => setMuted((m) => !m)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                  {muted ? "Unmute" : "Mute"}
                </button>
              </div>
            ) : null}

            {needsCredits ? (
              <div className="mt-3 rounded-xl border border-accent/40 bg-accent/10 p-3">
                <p className="text-sm font-semibold">Insufficient credits</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Your AI provider has insufficient credits. Please add credits or update the API
                  key in Settings. Your script, brand settings and uploads are kept.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => setSettingsOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-3 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <Settings className="size-3.5" /> Open Settings
                  </button>
                  <button
                    onClick={() => {
                      setNeedsCredits(false);
                      void generate();
                    }}
                    className="rounded-lg border border-border bg-secondary/60 px-3 py-2 text-xs font-medium hover:bg-secondary"
                  >
                    Try again
                  </button>
                </div>
              </div>
            ) : null}

            {error ? (
              <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error.message}
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                onClick={() => void videoRef.current?.play()}
                disabled={!videoUrl}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/60 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                <Play className="size-3.5" /> Play
              </button>
              <button
                onClick={() => void generate()}
                disabled={generating}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/60 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                <RefreshCw className="size-3.5" /> Regenerate
              </button>
              <button
                onClick={download}
                disabled={!rendered}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-brand py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                <Download className="size-3.5" /> HD Export
              </button>
            </div>
            {rendered ? (
              <p className="mt-2 text-center text-xs text-accent">
                Render complete · {resolution} · H.264 + AAC · sound on · ready for{" "}
                {FORMATS.find((f) => f.id === format)!.label}
              </p>
            ) : null}
          </div>
        </div>

        {/* RIGHT */}
        <div className="space-y-5">
          <Panel title="Formats" icon={<Clapperboard className="size-4" />}>
            <div className="flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <Chip key={f.id} active={format === f.id} onClick={() => setFormat(f.id)}>
                  {f.label} · {f.ratio}
                </Chip>
              ))}
            </div>
          </Panel>

          <Panel title="Voice & audio" icon={<Languages className="size-4" />}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Language">
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className={inputClass}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </Field>
              <Field label="Spokesperson voice">
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className={inputClass}
                >
                  {VOICES.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
            </div>

            {/* Speaking speed */}
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-muted-foreground">Speaking speed</span>
                <span className="text-accent">{speed.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.2}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                0.85× = slow, calm and clearly pronounced (recommended).
              </p>
            </div>

            {/* Voice volume */}
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-muted-foreground">Voice volume</span>
                <span className="text-accent">{Math.round(volume * 100)}%</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMuted((m) => !m)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={muted ? "Unmute" : "Mute"}
                >
                  {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            </div>

            <div className="mt-3 flex gap-2">
              <button
                onClick={() => void previewVoice()}
                disabled={previewBusy || !script.trim()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/60 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                {previewBusy ? (
                  <RefreshCw className="size-3.5 animate-spin" />
                ) : (
                  <Play className="size-3.5" />
                )}
                Preview audio
              </button>
            </div>

            <div className="mt-3">
              <Field label="Music bed">
                <select
                  value={music}
                  onChange={(e) => setMusic(e.target.value)}
                  className={inputClass}
                >
                  {MUSIC.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Music4 className="size-3.5" /> {music} · ducked under narration
            </p>
          </Panel>

          <Panel title="Brand DNA" icon={<Palette className="size-4" />}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Brand color">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="size-9 cursor-pointer rounded-lg border border-input bg-transparent"
                  />
                  <input
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </Field>
              <Field label="CTA button">
                <input
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            <div className="mt-3 grid gap-3">
              <Field label="Tone of voice">
                <input
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Target audience">
                <input
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border bg-secondary/30 p-3 hover:border-ring">
              {logo ? (
                <img src={logo} alt="Brand logo" className="h-8 w-auto" />
              ) : (
                <Upload className="size-4 text-muted-foreground" />
              )}
              <span className="text-sm">{logo ? "Replace logo" : "Upload brand logo"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => readFile(e.target.files?.[0], setLogo)}
              />
            </label>
            <button className="mt-3 w-full rounded-lg border border-border bg-secondary/60 py-2 text-sm font-medium hover:bg-secondary">
              Save Brand DNA profile
            </button>
          </Panel>
        </div>
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-10 text-center text-xs text-muted-foreground">
        BrandMotion AI · consistent, on-brand product video at scale
      </footer>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        statuses={statuses}
        onStatuses={setStatuses}
      />
    </div>
  );
}
