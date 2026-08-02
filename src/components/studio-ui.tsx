import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({
  title,
  step,
  icon,
  children,
  className,
}: {
  title: string;
  step?: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("panel p-5", className)}>
      <header className="mb-4 flex items-center gap-3">
        {icon ? (
          <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-accent">
            {icon}
          </span>
        ) : null}
        <h3 className="text-sm font-semibold tracking-wide uppercase">{title}</h3>
        {step ? (
          <span className="ml-auto text-[11px] font-medium text-muted-foreground">{step}</span>
        ) : null}
      </header>
      {children}
    </section>
  );
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "border-transparent bg-gradient-brand text-primary-foreground"
          : "border-border bg-secondary/60 text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-input bg-background/40 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/30";

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-secondary/40"
    >
      <span
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors",
          checked ? "bg-gradient-brand" : "bg-secondary",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-4 rounded-full bg-foreground transition-all",
            checked ? "left-[1.15rem]" : "left-0.5",
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </button>
  );
}
