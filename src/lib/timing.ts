// Medición de tiempos en el servidor (docs/modulos/M6_METRICAS.md §2). Valores con 2 decimales.

export const round2 = (n: number) => Math.round(n * 100) / 100

export async function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const t0 = performance.now()
  const result = await fn()
  return { result, ms: round2(performance.now() - t0) }
}
