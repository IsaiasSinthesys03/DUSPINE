"use client"

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

type Point = { week: number; planned: number; actual: number | null; deviation: number | null }

/** Rangos contiguos de semanas con desviación > umbral (para la franja sombreada). */
export function overThresholdRanges(points: Point[], threshold: number): [number, number][] {
  const ranges: [number, number][] = []
  for (const p of [...points].sort((a, b) => a.week - b.week)) {
    if (p.deviation === null || p.deviation <= threshold) continue
    const last = ranges.at(-1)
    if (last && last[1] === p.week - 1) last[1] = p.week
    else ranges.push([p.week, p.week])
  }
  return ranges
}

export function ProgressChart({ points, threshold, atRisk }: { points: Point[]; threshold: number; atRisk: boolean }) {
  const ranges = overThresholdRanges(points, threshold)
  const maxWeek = Math.max(...points.map((p) => p.week), 1)
  const realColor = atRisk ? "#dc2626" : "#16a34a"

  return (
    <div className="h-80 w-full" data-testid="progress-chart" data-over-threshold={ranges.map(([a, b]) => `${a}-${b}`).join(",")}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          {ranges.map(([from, to]) => (
            <ReferenceArea
              key={`${from}-${to}`}
              x1={from - 0.5}
              x2={to + 0.5}
              fill="#dc2626"
              fillOpacity={0.12}
              stroke="none"
              label={{ value: `Desviación > ${threshold} pts`, position: "insideTop", fontSize: 11, fill: "#b91c1c" }}
            />
          ))}
          <XAxis
            dataKey="week"
            type="number"
            domain={[0.5, maxWeek + 0.5]}
            ticks={points.map((p) => p.week)}
            tickFormatter={(w) => `S${w}`}
            fontSize={12}
          />
          <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} fontSize={12} width={44} />
          <Tooltip
            formatter={(value, name) => [`${value}%`, name]}
            labelFormatter={(w) => `Semana ${w}`}
            contentStyle={{ fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line
            type="monotone"
            dataKey="planned"
            name="Planeado"
            stroke="#9ca3af"
            strokeDasharray="6 4"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="actual"
            name="Real"
            stroke={realColor}
            strokeWidth={2.5}
            dot={{ r: 3 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
