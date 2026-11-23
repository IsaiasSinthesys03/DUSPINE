# M6 – Medición de tiempos y bitácora de uso (Hito 2)

**Requisitos:** RF-M6-01 a RF-M6-04 · **Ruta:** `/dashboard/metricas` · **Permiso:** `metricas.ver`

## 1. Objetivo
Dejar evidencia medible de que la lógica del sistema corre en menos de 200 ms y de que el costo de IA es $0.00.

## 2. Medición — `src/lib/timing.ts`
```ts
export async function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }>
// const t0 = performance.now(); const result = await fn(); ms = round2(performance.now() - t0)
```
- Siempre se mide **en el servidor**. No se incluye el tiempo de red del navegador.
- Valores con 2 decimales.

### 2.1 Qué se mide en el Hito 2 (decisión del 2026-11-23, `02_ARQUITECTURA.md` §4.5)
- `risk_rule`: solo el cálculo de `evaluateRisk`, sin la consulta a la base.
- `vector_search`: `search_ms` devuelto por `match_document_chunks_timed`, medido dentro de PostgreSQL con `clock_timestamp()`. No se usa `timed()` para este valor.
- `network_roundtrip`: tiempo total servidor → Supabase → servidor (consulta del tablero y RPC de búsqueda), medido con `timed()`, `model = 'supabase'`, `metadata.operacion` = `tablero` | `busqueda`. **Sin meta de 200 ms.**

## 3. Registro — `features/metricas/log-usage.ts`
```ts
type UsageEntry = {
  taskType: 'risk_rule' | 'query_embedding' | 'vector_search' | 'chat' | 'document_processing' | 'network_roundtrip'
  model: string
  latencyMs: number
  success: boolean
  usedFallback?: boolean
  tokensIn?: number
  tokensOut?: number
  errorMessage?: string
  metadata?: Record<string, unknown>
}
export async function logUsage(entry: UsageEntry): Promise<void>
```
- Inserta en `ai_usage_logs` con el cliente del usuario (la RLS exige su organización). `user_id` = usuario actual.
- **Nunca lanza error**: si falla, escribe `console.warn` y sigue (un fallo de registro no debe romper la demo).
- Se llama con `void logUsage(...)` cuando no debe sumar tiempo a la medición.

## 4. Página de métricas

```text
Métricas del prototipo                               Costo de IA acumulado: $0.00 MXN
                                                     Modelos locales con Ollama

Operación                    Ejecuciones  Promedio   Máximo     Último     Meta
Regla de riesgo              24           3.8 ms     9.1 ms     4.2 ms     < 200 ms ✔
Búsqueda de fragmentos       11           21.4 ms    48.0 ms    18.0 ms    < 200 ms ✔
Embedding de la pregunta     11           298 ms     612 ms     312 ms     —
Respuesta del modelo         11           23,410 ms  41,200 ms  24,830 ms  —
Procesamiento de documentos  25           1,620 ms   4,050 ms   1,840 ms   —
Red hacia Supabase           35           168 ms     490 ms     160 ms     — (sin meta)

[Gráfica: últimas 20 ejecuciones de "Regla de riesgo" y "Búsqueda", con línea de meta en 200 ms]

Últimos registros (50): fecha · operación · modelo · ms · éxito · respaldo · usuario
```
- Consulta: `ai_usage_logs` de la organización, agrupado por `task_type` (`count`, `avg`, `max` y el último por `created_at`), calculado en SQL o en el servidor.
- La columna "Meta" solo aplica a `risk_rule` y `vector_search` (insignia verde si el **promedio** < 200 ms, roja si no). `network_roundtrip` se muestra como "Red hacia Supabase" sin meta y no entra en la gráfica.
- Gráfica con recharts (líneas), eje Y en ms, línea de referencia en 200.
- Filtro de rango: "Hoy" (predeterminado), "Últimos 7 días", "Todo".
- Botón "Exportar CSV" de los registros visibles (sirve como evidencia para el reporte).
- Costo: tarjeta fija "$0.00 MXN" con la nota "Modelos locales con Ollama · sin APIs de pago". Si existiera algún registro con `model` que no sea local (no debería), mostrar alerta roja "Se detectó un modelo no local". Los modelos permitidos son `regla`, `pgvector`, `respaldo-json`, los de Ollama y `supabase` (este último solo para `network_roundtrip`: es la base de datos, no un modelo de IA).
  - Implementación (`features/metricas/aggregate.ts`, `isLocalModel`): "los de Ollama" son los modelos registrados en `chat`, `query_embedding` y `document_processing`, que solo llaman a `localhost:11434`, salvo que el nombre sea de un proveedor en la nube (gpt, openai, claude, anthropic, gemini, text-embedding, cohere o un nombre con `/`). `supabase` en otra operación sí activa la alerta.
- "Hoy" es el día calendario en la Ciudad de México (UTC-6). El CSV lleva BOM, usa coma como separador y CRLF.

## 5. Criterios de aceptación
- [ ] Tras abrir el tablero 10 veces, "Regla de riesgo" muestra 10 ejecuciones y promedio < 200 ms.
- [ ] Tras 5 preguntas, "Búsqueda de fragmentos" muestra 5 ejecuciones y promedio < 200 ms.
- [ ] "Red hacia Supabase" muestra sus ejecuciones (tablero y búsqueda) sin insignia de meta.
- [ ] El costo muestra $0.00 MXN.
- [ ] El CSV exportado abre en Excel con acentos correctos (UTF-8 con BOM).
- [ ] `cabo@duspine.test` no ve la sección.

## 6. Pruebas
- Unitarias: `timed` (mide una espera simulada de 50 ms ±10); agregación por tipo con datos de ejemplo.
- `logUsage` no lanza si la inserción falla (mock que devuelve error).
