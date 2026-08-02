import { AlertCircle, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepKey = "upload" | "visuals" | "voice" | "sync" | "render" | "export";
export type StepState = "pending" | "active" | "done" | "error";

export const STEP_LABELS: { key: StepKey; label: string }[] = [
  { key: "upload", label: "Uploading image" },
  { key: "visuals", label: "Generating visuals" },
  { key: "voice", label: "Generating voice" },
  { key: "sync", label: "Synchronizing speech" },
  { key: "render", label: "Rendering final video" },
  { key: "export", label: "Export ready" },
];

/**
 * A truthful, per-step tracker: each row flips to "done" only after the matching
 * server/render process actually completes. The render row shows a real encode
 * percentage. There is no cosmetic fill that runs ahead of the work.
 */
export function ProgressSteps({
  states,
  renderPct,
}: {
  states: Record<StepKey, StepState>;
  renderPct: number;
}) {
  return (
    <ul className="space-y-2">
      {STEP_LABELS.map(({ key, label }) => {
        const state = states[key];
        return (
          <li key={key} className="flex items-center gap-3">
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px]",
                state === "done" && "border-transparent bg-gradient-brand text-primary-foreground",
                state === "active" && "border-accent text-accent",
                state === "error" && "border-destructive text-destructive",
                state === "pending" && "border-border text-muted-foreground",
              )}
            >
              {state === "done" ? (
                <Check className="size-3.5" />
              ) : state === "active" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : state === "error" ? (
                <AlertCircle className="size-3.5" />
              ) : null}
            </span>
            <span
              className={cn(
                "text-sm",
                state === "pending" ? "text-muted-foreground" : "text-foreground",
                state === "error" && "text-destructive",
              )}
            >
              {label}
              {key === "render" && state === "active" ? (
                <span className="ml-1 text-xs text-muted-foreground">{renderPct}%</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
