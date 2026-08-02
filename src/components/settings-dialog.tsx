import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Eye, EyeOff, KeyRound, Loader2, ShieldCheck, X } from "lucide-react";
import { clearApiKey, saveApiKey } from "@/lib/api-keys.functions";
import type { KeyStatus, KeyTarget } from "@/lib/key-store";
import { cn } from "@/lib/utils";

const inputClass =
  "w-full rounded-lg border border-input bg-background/40 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/30";

const FIELDS: { target: KeyTarget; title: string; hint: string }[] = [
  {
    target: "image",
    title: "Image generation",
    hint: "Generates the on-brand product & spokesperson frames.",
  },
  {
    target: "video",
    title: "Video generation",
    hint: "Optional talking-head / lip-sync provider.",
  },
  { target: "tts", title: "Text-to-speech", hint: "Produces the natural voiceover." },
];

function StatusBadge({ status }: { status: KeyStatus | undefined }) {
  if (!status) return null;
  if (!status.configured) {
    return (
      <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
        Not set
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] text-accent">
      <Check className="size-3" />
      {status.source === "env" ? "From environment" : "Configured"}
      {status.hint ? ` ···· ${status.hint}` : ""}
    </span>
  );
}

/**
 * Secure API-key settings. Keys are POSTed to server-side storage and NEVER read
 * back into the browser — the UI only ever receives configured/not-set booleans,
 * the source, and the last-4 hint. Inputs are write-only and cleared after saving.
 */
export function SettingsDialog({
  open,
  onClose,
  statuses,
  onStatuses,
}: {
  open: boolean;
  onClose: () => void;
  statuses: KeyStatus[];
  onStatuses: (next: KeyStatus[]) => void;
}) {
  const save = useServerFn(saveApiKey);
  const clear = useServerFn(clearApiKey);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ target: string; text: string; ok: boolean } | null>(null);

  if (!open) return null;

  const statusFor = (t: KeyTarget) => statuses.find((s) => s.target === t);

  async function onSave(target: KeyTarget) {
    const key = (drafts[target] ?? "").trim();
    if (!key) return;
    setBusy(target);
    setMsg(null);
    try {
      const { keys } = await save({ data: { target, key } });
      onStatuses(keys);
      setDrafts((d) => ({ ...d, [target]: "" }));
      setMsg({ target, text: "Saved securely on the server.", ok: true });
    } catch (e) {
      setMsg({ target, text: e instanceof Error ? e.message : "Could not save key.", ok: false });
    } finally {
      setBusy(null);
    }
  }

  async function onClear(target: KeyTarget) {
    setBusy(target);
    setMsg(null);
    try {
      const { keys } = await clear({ data: { target } });
      onStatuses(keys);
      setMsg({ target, text: "Key removed.", ok: true });
    } catch (e) {
      setMsg({ target, text: e instanceof Error ? e.message : "Could not remove key.", ok: false });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" onClick={onClose} />
      <div className="panel relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-accent">
            <KeyRound className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-wide uppercase">API Settings</h2>
            <p className="text-xs text-muted-foreground">Keys are stored server-side only.</p>
          </div>
          <button
            onClick={onClose}
            className="ml-auto rounded-lg border border-border p-1.5 text-muted-foreground hover:text-foreground"
            aria-label="Close settings"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
          Keys are written to secure server-side storage and are never sent back to the browser. If
          an environment variable is already set, it is used automatically.
        </p>

        <div className="space-y-4">
          {FIELDS.map(({ target, title, hint }) => {
            const status = statusFor(target);
            const revealed = reveal[target] ?? false;
            return (
              <div key={target} className="rounded-xl border border-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{title}</span>
                  <StatusBadge status={status} />
                </div>
                <p className="mb-2 text-xs text-muted-foreground">{hint}</p>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={revealed ? "text" : "password"}
                      value={drafts[target] ?? ""}
                      placeholder={status?.configured ? "Replace saved key…" : "Paste API key…"}
                      autoComplete="off"
                      onChange={(e) => setDrafts((d) => ({ ...d, [target]: e.target.value }))}
                      className={cn(inputClass, "pr-9")}
                    />
                    <button
                      type="button"
                      onClick={() => setReveal((r) => ({ ...r, [target]: !revealed }))}
                      className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={revealed ? "Hide key" : "Show key"}
                    >
                      {revealed ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <button
                    onClick={() => void onSave(target)}
                    disabled={busy === target || !(drafts[target] ?? "").trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {busy === target ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    Save
                  </button>
                  {status?.source === "manual" ? (
                    <button
                      onClick={() => void onClear(target)}
                      disabled={busy === target}
                      className="rounded-lg border border-border px-2 py-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
                {msg?.target === target ? (
                  <p className={cn("mt-2 text-xs", msg.ok ? "text-accent" : "text-destructive")}>
                    {msg.text}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
