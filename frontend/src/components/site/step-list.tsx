import { Check, CircleDashed, Loader2, Pause, TriangleAlert } from "lucide-react";

import type { StepState } from "@/lib/api";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export function StepStatusIcon({ status }: { status: StepState["status"] }) {
  switch (status) {
    case "done":
      return <Check className="size-3.5 text-emerald-400" />;
    case "running":
      return <Loader2 className="size-3.5 animate-spin text-primary" />;
    case "error":
      return <TriangleAlert className="size-3.5 text-destructive" />;
    case "interrupted":
      return <Pause className="size-3.5 text-amber-400" />;
    default:
      return <CircleDashed className="size-3.5 text-muted-foreground/60" />;
  }
}

const STATUS_LABEL: Record<StepState["status"], string> = {
  done: "terminé",
  running: "en cours",
  error: "erreur",
  interrupted: "interrompu",
  todo: "à faire",
  planned: "pas encore codé",
};

/** Liste détaillée des étapes d'une musique (avec progression live). */
export function StepList({
  steps,
  onRestartFrom,
}: {
  steps: StepState[];
  onRestartFrom?: (stepId: string) => void;
}) {
  return (
    <ol className="relative space-y-1">
      {steps.map((s, i) => (
        <li
          key={s.id}
          className={cn(
            "group relative grid grid-cols-[2rem_1fr_auto] items-start gap-3 rounded-lg px-3 py-2.5 transition-colors",
            s.status === "running" && "bg-primary/[0.06]",
          )}
        >
          <div
            className={cn(
              "mt-0.5 flex size-7 items-center justify-center rounded-full border bg-background font-mono text-[11px]",
              s.status === "done" && "border-emerald-400/30",
              s.status === "running" && "border-primary/50",
              s.status === "error" && "border-destructive/50",
            )}
          >
            <StepStatusIcon status={s.status} />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[11px] text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
              <span className={cn("text-sm font-medium", s.status === "planned" && "text-muted-foreground")}>
                {s.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{s.message || s.description}</p>
            {s.status === "running" && (
              <Progress value={s.progress * 100} className="mt-2 h-1.5" indicatorClassName="progress-shimmer bg-primary" />
            )}
            {s.error && <p className="mt-1 font-mono text-xs break-words text-destructive">{s.error}</p>}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">
              {s.status === "running" ? `${Math.round(s.progress * 100)} %` : STATUS_LABEL[s.status]}
            </span>
            {onRestartFrom && s.implemented && (s.status === "done" || s.status === "error" || s.status === "interrupted") && (
              <button
                onClick={() => onRestartFrom(s.id)}
                className="rounded border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
                title="Refaire cette étape et les suivantes"
              >
                refaire
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Version compacte : un segment par étape. */
export function StepBar({ steps }: { steps: StepState[] }) {
  return (
    <div className="flex gap-1" aria-label="Étapes du pipeline">
      {steps.map((s) => (
        <div
          key={s.id}
          title={`${s.label} — ${STATUS_LABEL[s.status]}`}
          className="relative h-1 flex-1 overflow-hidden rounded-full bg-white/[0.07]"
        >
          <div
            className={cn(
              "absolute inset-y-0 left-0 rounded-full",
              s.status === "done" && "bg-primary",
              s.status === "running" && "progress-shimmer bg-primary",
              s.status === "error" && "bg-destructive",
              s.status === "interrupted" && "bg-amber-500/60",
            )}
            style={{ width: s.status === "done" ? "100%" : s.status === "running" ? `${s.progress * 100}%` : s.status === "todo" || s.status === "planned" ? 0 : "100%" }}
          />
        </div>
      ))}
    </div>
  );
}
