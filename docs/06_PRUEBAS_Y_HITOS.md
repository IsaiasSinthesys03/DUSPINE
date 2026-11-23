# 06 – Pruebas y validación de los hitos

## 1. Niveles de prueba

| Nivel | Herramienta | Qué cubre | Comando |
|---|---|---|---|
| Unitarias | Vitest | `evaluateRisk`, `parseScheduleCsv`, `parseIncidentsCsv`, `chunkPages`, `normalize`/`findFallback`, `buildUserPrompt`, `hasPermission`, `timed` | `npm run test` |
| Cobertura | `@vitest/coverage-v8` | ≥ 90% de líneas en `features/riesgo`, `features/carga/parse-csv.ts`, `features/documentos/chunk-text.ts`, `features/asistente/fallback.ts` | `npm run test -- --coverage` |
| Base de datos | SQL + script | RLS por organización y permisos | `npm run test:db` (script que crea una 2.ª organización y verifica 0 filas) |
| Extremo a extremo | Playwright | Flujo completo de la demo | `npm run test:e2e` |
| Calidad | ESLint, TypeScript, build | Sin errores | `npm run lint && npx tsc --noEmit && npm run build` |
| Marca | `check:name` | 0 apariciones del nombre anterior | `npm run check:name` |

## 2. Prueba extremo a extremo de la demo (`tests/e2e/demo.spec.ts`)

Precondición: `supabase db reset` recién ejecutado y Ollama encendido con los modelos.

1. Iniciar sesión como `gerente@duspine.test`.
2. Ir a Carga de datos; subir `data/demo/programa_obra.csv`; confirmar. Esperar el texto "Se cargaron 36 de 36".
3. Subir `incidencias.csv`; esperar "Se cargaron 50 de 50".
4. Subir los 25 archivos de `data/demo/documentos/`; esperar "Se subieron 25 de 25".
5. Ir a Documentos; clic en "Procesar documentos pendientes"; esperar (timeout 10 min) a que los totales digan "25 listos · 0 con error".
6. Volver a Carga de datos; verificar la insignia "✔ Cumple" → **Hito 1**.
7. Ir al Tablero; verificar que la primera fila contiene "B" y la insignia "En riesgo", y que las filas de A y C tienen "En plan" → **Hito 3 (semáforo)**.
8. Leer el valor de "Regla de riesgo: X ms" y verificar X < 200 → **Hito 2 (regla)**.
9. Ir al Asistente; preguntar "¿Por qué se atrasó la obra B?"; esperar la respuesta (timeout 120 s).
10. Verificar que existe al menos una fuente cuyo nombre empieza con "ObraB_" y que "Búsqueda" < 200 ms → **Hitos 2 y 3**.
11. Preguntar "¿Qué temperatura hay en Mérida?" y verificar el texto "No encontré información".

## 3. Lista de verificación previa a la demostración (día anterior)

- [ ] Laptop conectada a corriente; modo de energía "Alto rendimiento".
- [ ] Docker Desktop abierto; `supabase start` sin errores.
- [ ] `ollama list` muestra `qwen3:4b` (o `qwen3:1.7b`) y `qwen3-embedding:0.6b`.
- [ ] Calentar los modelos: una pregunta cualquiera en el asistente 5 minutos antes (la primera llamada carga el modelo en memoria y tarda más).
- [ ] `supabase db reset` para empezar con la base vacía.
- [ ] Probar la demo completa una vez con internet apagado.
- [ ] Respaldo JSON presente en `data/demo/respaldo_respuestas.json`.
- [ ] Navegador en pantalla completa, zoom 110%, sesión de gerente cerrada (para iniciarla en vivo).

## 4. Guion de la demostración (≈ 5 minutos)

| Min | Acción | Qué se dice | Hito |
|---|---|---|---|
| 0:00 | Mostrar el modo avión activado | "Todo corre en esta laptop, sin internet y sin pagar APIs." | Costo $0 |
| 0:30 | Iniciar sesión como gerente | "Tres roles: gerente, residente y cabo." | — |
| 1:00 | Cargar los 2 CSV y los 25 documentos | "El sistema valida cada fila y nos dice cuántas cargó." | 1 |
| 2:00 | Procesar documentos | "Cada documento se divide en fragmentos y se convierte en vectores con un modelo local." | 1 |
| 2:45 | Mostrar "✔ Cumple" en el resumen | "36 de 36, 50 de 50, 25 de 25, 0 errores." | 1 ✔ |
| 3:00 | Abrir el tablero | "La obra B va 21 puntos abajo del plan: se pinta en rojo. La regla tardó 4 ms." | 2 ✔ y 3 ✔ |
| 3:45 | Preguntar "¿Por qué se atrasó la obra B?" | "La búsqueda tardó 18 ms; la respuesta cita la bitácora y la página." | 2 ✔ y 3 ✔ |
| 4:30 | Abrir Métricas | "Promedios menores a 200 ms y costo $0.00." | 2 ✔ |

Si el modelo tarda demasiado: dejar que use el respaldo y explicar que es el mecanismo previsto en el plan.

## 5. Evidencias para el reporte
- Captura del resumen del Hito 1 con "✔ Cumple".
- Captura del tablero con B en rojo y el tiempo de la regla.
- Captura del asistente con fuentes y tiempos.
- CSV exportado de Métricas.
- Salida de `npm run test -- --coverage`.
