# 06 – Pruebas y validación de los hitos

## 1. Niveles de prueba

| Nivel | Herramienta | Qué cubre | Comando |
|---|---|---|---|
| Unitarias | Vitest | `evaluateRisk`, `parseScheduleCsv`, `parseIncidentsCsv`, `chunkPages`, `normalize`/`findFallback`, `buildUserPrompt`, `hasPermission`, `timed` | `npm run test` |
| Cobertura | `@vitest/coverage-v8` | ≥ 90% de líneas en `features/riesgo`, `features/carga/parse-csv.ts`, `features/documentos/chunk-text.ts`, `features/asistente/fallback.ts` | `npm run test -- --coverage` |
| Base de datos | SQL + script | RLS por organización y permisos | `npm run test:db` (script que crea una 2.ª organización y verifica 0 filas) |
| Extremo a extremo | Playwright | Flujo completo de la demo, contra `npm run build && npm run start` | `npm run test:e2e` |
| Calidad | ESLint, TypeScript, build | Sin errores | `npm run lint && npx tsc --noEmit && npm run build` |
| Marca | `check:name` | 0 apariciones del nombre anterior | `npm run check:name` |

## 2. Prueba extremo a extremo de la demo (`tests/e2e/demo.spec.ts`)

Precondición: base migrada y con semilla (`npm run db:migrate && npm run db:seed`), datos de demostración reiniciados ("Reiniciar datos de demostración") y Ollama encendido con los modelos.

1. Iniciar sesión como `gerente@duspine.test`.
2. Ir a Carga de datos; subir `data/demo/programa_obra.csv`; confirmar. Esperar el texto "Se cargaron 36 de 36 filas · 0 errores".
3. Subir `incidencias.csv`; esperar "Se cargaron 50 de 50 filas · 0 errores".
4. Subir los 25 archivos de `data/demo/documentos/`; esperar "Se subieron 25 de 25".
5. Ir a Documentos; clic en "Procesar documentos pendientes"; esperar (timeout 10 min) a que los totales digan "25 listos · 0 con error".
6. Volver a Carga de datos; verificar la insignia "✔ Cumple" → **Hito 1**.
7. Ir al Tablero; verificar que la primera fila contiene "B" y la insignia "En riesgo", y que las filas de A y C tienen "En plan" → **Hito 3 (semáforo)**.
8. Leer el valor de "Regla de riesgo: X ms" (solo el cálculo de `evaluateRisk`) y verificar X < 200 → **Hito 2 (regla)**.
9. Ir al Asistente; preguntar "¿Por qué se atrasó la obra B?"; esperar la respuesta (timeout 120 s).
10. Verificar que existe al menos una fuente cuyo nombre empieza con "ObraB_" y que "Búsqueda" < 200 ms → **Hitos 2 y 3**.
11. Preguntar "¿Qué temperatura hay en Mérida?" y verificar el texto "No encontré información".
12. Hacer 5 preguntas del dataset (§6 de `05_DATASET_PRUEBA.md` y del respaldo); verificar que **cada** "Búsqueda" mostrada es < 200 ms y que el promedio de las 5 es < 200 ms → **Hito 2 (búsqueda)**.

> **Qué miden los tiempos (decisión del 2026-11-23, `02_ARQUITECTURA.md` §4.5):** "Regla de riesgo" mide solo el cálculo de `evaluateRisk`, sin la consulta a la base. "Búsqueda" mide solo la ejecución dentro de PostgreSQL (`search_ms` de `match_document_chunks_timed`, con `clock_timestamp()`). La ida y vuelta de red hacia Supabase se registra aparte en `ai_usage_logs` como `network_roundtrip` y **no** tiene meta de 200 ms.

## 3. Lista de verificación previa a la demostración (día anterior)

- [ ] La demo corre en **modo producción**: `npm run build` y `npm start` (no `npm run dev`, que compila rutas y recarga pestañas a mitad de la demo).
- [ ] Laptop conectada a corriente; modo de energía "Alto rendimiento".
- [ ] Internet estable (la base está en Supabase en la nube) y un hotspot de respaldo.
- [ ] El proyecto de Supabase está activo (el plan gratuito lo pausa tras 7 días sin uso).
- [ ] `npm run db:backup` antes de reiniciar datos.
- [ ] `ollama list` muestra `qwen3:1.7b` y `qwen3-embedding:0.6b`.
- [ ] Calentar los modelos: una pregunta cualquiera en el asistente 5 minutos antes (la primera llamada carga el modelo en memoria y tarda más).
- [ ] "Reiniciar datos de demostración" para empezar sin programa, incidencias ni documentos.
- [ ] Probar la demo completa una vez con la misma red que se usará en clase.
- [ ] Respaldo JSON presente en `data/demo/respaldo_respuestas.json`.
- [ ] Navegador en pantalla completa, zoom 110%, sesión de gerente cerrada (para iniciarla en vivo).

## 4. Guion de la demostración (≈ 5 minutos)

| Min | Acción | Qué se dice | Hito |
|---|---|---|---|
| 0:00 | Mostrar Ollama corriendo en la laptop | "La demo usa internet solo para la base de datos, que está en el plan gratuito de Supabase en la nube. La IA corre local en esta laptop con Ollama: ningún dato se envía a APIs de IA de pago." | Costo $0 |
| 0:30 | Iniciar sesión como gerente | "Tres roles: gerente, residente y cabo." | — |
| 1:00 | Cargar los 2 CSV y los 25 documentos | "El sistema valida cada fila y nos dice cuántas cargó." | 1 |
| 2:00 | Procesar documentos | "Cada documento se divide en fragmentos y se convierte en vectores con un modelo local." | 1 |
| 2:45 | Mostrar "✔ Cumple" en el resumen | "36 de 36, 50 de 50, 25 de 25, 0 errores." | 1 ✔ |
| 3:00 | Abrir el tablero | "La obra B va 21 puntos abajo del plan: se pinta en rojo. El cálculo de la regla tardó X ms; la consulta a la base en la nube se mide aparte." | 2 ✔ y 3 ✔ |
| 3:45 | Preguntar "¿Por qué se atrasó la obra B?" | "La búsqueda tardó X ms dentro de la base de datos; la respuesta cita la bitácora y la página." | 2 ✔ y 3 ✔ |
| 4:30 | Abrir Métricas | "La regla y la búsqueda promedian menos de 200 ms; la red hacia Supabase se reporta aparte, sin meta. Costo $0.00." | 2 ✔ |

Si el modelo tarda demasiado: dejar que use el respaldo y explicar que es el mecanismo previsto en el plan.

**Tiempos de `demo.spec.ts` en modo producción (2026-11-28):** regla 0.08 ms; búsqueda de las 5 preguntas 86.75, 22.59, 21.06, 15.02 y 4.42 ms (promedio 29.97; mediana 21.06; máximo 86.75); procesamiento de 25 documentos 156 s; respuestas del modelo 12.7–18.6 s. La primera búsqueda tras procesar documentos es la más lenta (ver `CHECKLIST_DEMO.md` §4.1).

**Operación (M7–M12) en la demo:** se muestra después de los 3 hitos y sin capturar avance en B, para que B siga en rojo. Guion y efecto de cada acción en `CHECKLIST_DEMO.md` §6.

### 4.1 Cambiar al modelo alterno (qwen3:4b-instruct-2507)

`qwen3:4b-instruct-2507-q4_K_M` queda instalado como alterno: redacta mejor, pero tarda 2–3 veces más en CPU (35–37 s frente a 14–15 s en la comparación de la Fase 7). Úsalo solo si `qwen3:1.7b` da respuestas incorrectas o falla.

1. Verifica que esté instalado: `ollama list` debe mostrar `qwen3:4b-instruct-2507-q4_K_M`. Si no aparece: `ollama pull qwen3:4b-instruct-2507-q4_K_M`.
2. En `.env.local` cambia `OLLAMA_CHAT_MODEL=qwen3:1.7b` por `OLLAMA_CHAT_MODEL=qwen3:4b-instruct-2507-q4_K_M`.
3. Reinicia `npm start` (las variables del servidor se leen al arrancar; no hace falta recompilar).
4. Calienta el modelo con una pregunta y espera a que responda (la primera carga tarda más).
5. No hay que tocar el código: `thinkParamFor` no envía `think` a las variantes instruct, y `num_predict`, `keep_alive` y el prompt son los mismos.

Para volver, restaura `OLLAMA_CHAT_MODEL=qwen3:1.7b` y reinicia `npm start`. No uses la etiqueta `qwen3:4b` sola: es la variante *thinking*, que siempre razona y tarda más de 90 s.

## 5. Evidencias para el reporte
- Captura del resumen del Hito 1 con "✔ Cumple".
- Captura del tablero con B en rojo y el tiempo de la regla.
- Captura del asistente con fuentes y tiempos.
- CSV exportado de Métricas.
- Salida de `npm run test -- --coverage`.
