import { cn } from "@/lib/utils"

const nf = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** "Regla de riesgo: X ms" con insignia "< 200 ms ✔" o "≥ 200 ms ✘". */
export function TimingBadge({ label, ms, withinTarget, title }: { label: string; ms: number; withinTarget: boolean; title: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm" title={title} data-testid="risk-timing">
      <span>
        {label}: <strong className="tabular-nums" data-testid="risk-ms">{nf.format(ms)} ms</strong>
      </span>
      <span
        className={cn(
          "rounded-full border px-2 py-0.5 text-xs font-medium",
          withinTarget
            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            : "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
        )}
      >
        {withinTarget ? "< 200 ms ✔" : "≥ 200 ms ✘"}
      </span>
    </span>
  )
}
