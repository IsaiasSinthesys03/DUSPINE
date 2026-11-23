import { cn } from "@/lib/utils"
import type { RiskStatus } from "../evaluate-risk"

const STYLES: Record<RiskStatus, { label: string; className: string }> = {
  riesgo: {
    label: "En riesgo",
    className: "border-red-300 bg-red-100 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200",
  },
  en_plan: {
    label: "En plan",
    className:
      "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  },
  sin_programa: { label: "Sin programa", className: "border-border bg-muted text-muted-foreground" },
}

export function RiskBadge({ status, className }: { status: RiskStatus; className?: string }) {
  const s = STYLES[status]
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        s.className,
        className
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {s.label}
    </span>
  )
}

/** Desviación con signo invertido para leerse como atraso: −21.0 pts (atraso) o +2.0 pts (adelanto). */
export function formatDeviation(deviation: number | null): string {
  if (deviation === null) return "—"
  if (deviation === 0) return "0.0 pts"
  const sign = deviation > 0 ? "−" : "+"
  return `${sign}${Math.abs(deviation).toFixed(1)} pts`
}
