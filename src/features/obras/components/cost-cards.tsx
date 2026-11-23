import type { CostSummary } from "../costs"

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 })

/** Tarjetas de costos de la obra (M7 §3.3). */
export function CostCards({ costs }: { costs: CostSummary }) {
  const items = [
    { label: "Contingencia", value: costs.contingency, id: "contingency" },
    { label: "Costo estimado en riesgo", value: costs.atRisk, id: "at-risk", hint: "Incidencias abiertas y en revisión" },
    { label: "Costo real ejercido", value: costs.spent, id: "spent", hint: "Incidencias cerradas" },
    { label: "Disponible", value: costs.available, id: "available", negative: costs.available < 0 },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="cost-cards">
      {items.map((i) => (
        <div key={i.id} className="rounded-lg border bg-card p-3" data-testid={`cost-${i.id}`}>
          <p className="text-xs text-muted-foreground">{i.label}</p>
          <p className={`text-lg font-semibold tabular-nums ${i.negative ? "text-red-700 dark:text-red-300" : ""}`}>
            {money.format(i.value)}
          </p>
          {i.hint && <p className="text-xs text-muted-foreground">{i.hint}</p>}
        </div>
      ))}
    </div>
  )
}
