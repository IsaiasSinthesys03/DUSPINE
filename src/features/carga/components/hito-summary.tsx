import { CheckCircle2, Clock } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import type { HitoUnoSummary } from "../actions"

export function HitoSummary({ summary: s }: { summary: HitoUnoSummary }) {
  return (
    <Card data-testid="hito-summary">
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle className="text-base">Resumen del Hito 1</CardTitle>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium",
            s.cumple
              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "border-border bg-muted text-muted-foreground"
          )}
        >
          {s.cumple ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Clock className="h-4 w-4" aria-hidden="true" />}
          {s.cumple ? "✔ Cumple" : "Pendiente"}
        </span>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>
          Semanas de programa: <strong>{s.semanas}/{s.metas.semanas}</strong> · Incidencias:{" "}
          <strong>{s.incidencias}/{s.metas.incidencias}</strong> · Documentos:{" "}
          <strong>
            {s.documentos} cargados ({s.documentosListos} listos)
          </strong>{" "}
          · Errores: <strong>{s.errores}</strong>
        </p>
        {!s.cumple && (
          <ul className="list-inside list-disc text-muted-foreground">
            {s.pendientes.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
