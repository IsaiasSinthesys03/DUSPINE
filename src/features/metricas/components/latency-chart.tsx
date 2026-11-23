"use client"

import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { TARGET_MS, type ChartPoint } from "../aggregate"

const fmt = (v: unknown) => `${Number(v).toLocaleString("es-MX", { maximumFractionDigits: 2 })} ms`

/** Últimas 20 ejecuciones de la regla y la búsqueda, con línea de meta en 200 ms. */
export function LatencyChart({ points }: { points: ChartPoint[] }) {
  const max = Math.max(TARGET_MS, ...points.flatMap((p) => [p.regla ?? 0, p.busqueda ?? 0]))
  const top = Math.ceil((max * 1.1) / 50) * 50
  return (
    <div className="h-72 w-full" data-testid="latency-chart" data-target-ms={TARGET_MS}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="n" fontSize={12} tickFormatter={(n) => `#${n}`} />
          <YAxis domain={[0, top]} tickCount={top / 50 + 1} fontSize={12} width={56} tickFormatter={(v) => `${v} ms`} />
          <Tooltip formatter={(v, name) => [fmt(v), name]} labelFormatter={(n) => `Ejecución ${n}`} contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine
            y={TARGET_MS}
            stroke="#dc2626"
            strokeDasharray="6 4"
            label={{ value: "Meta 200 ms", position: "insideTopRight", fontSize: 11, fill: "#b91c1c" }}
          />
          <Line type="linear" dataKey="regla" name="Regla de riesgo" stroke="#2563eb" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} connectNulls />
          <Line type="linear" dataKey="busqueda" name="Búsqueda de fragmentos" stroke="#16a34a" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
