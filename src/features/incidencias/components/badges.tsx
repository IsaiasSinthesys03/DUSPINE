import { getLabelForPriority, getLabelForStatus } from "@/lib/enum-labels"
import { cn } from "@/lib/utils"

const STATUS_STYLE: Record<string, string> = {
  OPEN: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  IN_REVIEW: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200",
  CLOSED: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  REJECTED: "border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300",
}

export function IncidentStatusBadge({ status }: { status: string }) {
  return (
    <span
      data-testid="incident-status"
      className={cn("inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", STATUS_STYLE[status])}
    >
      {getLabelForStatus(status)}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: string }) {
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        priority === "CRITICAL"
          ? "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
          : "border-border text-muted-foreground"
      )}
    >
      {getLabelForPriority(priority)}
    </span>
  )
}
