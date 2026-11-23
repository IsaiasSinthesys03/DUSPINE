"use client"

import { useEffect, useState } from "react"
import { getOllamaStatus } from "@/features/ollama/actions"
import type { OllamaStatus } from "@/lib/ollama"
import { cn } from "@/lib/utils"

const POLL_MS = 30_000

export function OllamaStatusBadge({ initial }: { initial: OllamaStatus }) {
  const [status, setStatus] = useState<OllamaStatus>(initial)

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        setStatus(await getOllamaStatus())
      } catch {
        setStatus({ state: "down" })
      }
    }, POLL_MS)
    return () => clearInterval(id)
  }, [])

  const { label, tone, title } =
    status.state === "ok"
      ? {
          label: "IA local activa",
          tone: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
          title: `Modelos: ${status.models.join(", ")}`,
        }
      : status.state === "missing"
        ? {
            label: `Falta modelo: ${status.missing.join(", ")}`,
            tone: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
            title: `Ejecuta: ollama pull ${status.missing[0]}`,
          }
        : {
            label: "Ollama apagado",
            tone: "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200",
            title: "Ejecuta: ollama serve",
          }

  return (
    <span
      role="status"
      title={title}
      data-state={status.state}
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium", tone)}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  )
}
