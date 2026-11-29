// Agrupa eventos de Realtime que llegan seguidos en un solo refresco (docs/modulos/M12 §4). Pura.
// Ej.: 5 eventos en 200 ms con ms = 1000 → un solo flush(5) un segundo después del último.

export function createBatcher(ms: number, flush: (n: number) => void): { push(): void; cancel(): void } {
  let count = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    push() {
      count++
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        const n = count
        count = 0
        timer = null
        flush(n)
      }, ms)
    },
    cancel() {
      if (timer) clearTimeout(timer)
      timer = null
      count = 0
    },
  }
}
