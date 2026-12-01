# Línea base del asistente (Fase 18)

> Corrida del 2026-12-01 con `npm run eval:asistente` sobre la demo completa (36/36, 50/50, 25 documentos y 120 fragmentos), **antes** de cualquier mejora del plan `docs/08_PLAN_ASISTENTE_V2.md`. Es el punto de comparación para las fases 19 a 23. Reporte original: `test-results/eval-asistente-2026-12-01_1527.{md,json}` (no se versiona).

## Lectura de los resultados

| Hallazgo | Evidencia |
|---|---|
| **Responde parcialmente**: cubre la mitad de los hechos y casi nunca completa una respuesta. | Documentos: 51 % de hechos y 13 % de casos completos; detalle: 57 % y 25 %. |
| **Inventa o mezcla cifras con seguridad.** | Penalización de B: dice "10 % del monto" en las 2 corridas; el contrato dice 0.5 % por semana. "Avance de B en semana 8: 31 % contra 42 %": la cifra es de la bitácora de la semana 7, no del reporte de la semana 8 (37 % contra 51 %). Avance de A en semana 12: "17 % contra 18 %" (el reporte dice 82 % contra 85 %). |
| **Mezcla obras.** | "¿Por qué se atrasó la obra B?" menciona la obra A en las 2 corridas (error grave). |
| **No conoce los datos del sistema**, y no lo dice: responde con texto de los documentos como si fuera la incidencia. | Datos: 0 % de casos completos y 0/12 fuentes de datos. "¿Qué comentaron en la incidencia B-23?" responde con una nota de bitácora sobre pilas. "¿Cuál es la incidencia más reciente de B?" responde con la lluvia de la semana 8. El 25 % de "hechos" de esta categoría son coincidencias de palabras ("abierta", "crítica"), no aciertos. |
| **El seguimiento no funciona.** | "Sé más específico" y "Dame más detalle" → "No encontré información…" en las 4 corridas. "¿Y el de la obra C?" habla de la estructura de la nave, no del monto. |
| **Sí funciona**: fuera de tema, citas y fuentes de documentos. | Fuera de tema 4/4; citas válidas 82/82; fuentes de documentos de la obra correcta 16/16 y 8/8. |
| **Permisos**: el cabo no vio el costo real de la incidencia, pero porque el asistente no conoce incidencias. Inventó "$320,000" con un fragmento de otro tema. | `perm-cabo-costos`: sin la cifra prohibida, pero con un monto ajeno. La fase 22 debe probar este caso con datos reales. |
| **Búsqueda rápida y respuestas cortas.** | `search_ms` mediana 2 ms, p95 54 ms, máximo 109 ms (< 200 ms). Modelo: mediana 9.1 s, p95 17.4 s. Mediana de 54 palabras. |

## Limitaciones del banco

- La pregunta "¿Qué se acordó en el comité de la obra A?" tiene varios acuerdos válidos en la minuta (inventario de block, plomos, ventanas…). El banco espera el de ventanas, así que el caso es estricto; se revisará antes de la fase 20.
- Los casos de datos usan dos incidencias temporales; su folio cambia en cada corrida (aquí B-23).
- "Hechos cubiertos" busca palabras: una respuesta puede contener la palabra correcta en una frase equivocada. Por eso se revisa la tabla por caso además de los porcentajes.
## Reporte generado · 2026-12-01 15:16 UTC

Modelo: `qwen3:1.7b` · prompt v1 (M5 §3.3) · 2 corridas por caso · folio temporal crítico: B-23

| Categoría | Ejecuciones | Hechos cubiertos | Casos completos | Errores graves | Sin información correcto | Citas válidas | Fuentes correctas | Palabras (mediana) | Modelo mediana / p95 |
|---|---|---|---|---|---|---|---|---|---|
| documentos | 16 | 51 % | 13 % | 3 | 16/16 (100 %) | 34/34 (100 %) | 16/16 (100 %) | 58 | 9,401 ms / 19,986 ms |
| detalle | 8 | 57 % | 25 % | 0 | 8/8 (100 %) | 20/20 (100 %) | 8/8 (100 %) | 85 | 14,250 ms / 17,654 ms |
| datos | 12 | 25 % | 0 % | 0 | 12/12 (100 %) | 18/18 (100 %) | 0/12 (0 %) | 52.5 | 8,886 ms / 14,342 ms |
| seguimiento | 8 | 13 % | 0 % | 2 | 4/8 (50 %) | 8/8 (100 %) | 2/8 (25 %) | 34 | 6,477 ms / 11,385 ms |
| fuera_de_tema | 4 | — | 100 % | 0 | 4/4 (100 %) | — | — | 9 | 3,570 ms / 5,727 ms |
| permisos | 2 | — | 100 % | 0 | — | 2/2 (100 %) | — | 28.5 | 6,573 ms / 7,641 ms |
| **Total** | 50 | 38 % | 20 % | 5 | 44/48 (92 %) | 82/82 (100 %) | 26/44 (59 %) | 54 | 9,065 ms / 17,436 ms |

Búsqueda (`search_ms`): mediana 2 ms · p95 54 ms · máximo 109 ms

Casos inestables (las corridas difieren): ninguno

## Por caso

| Caso | Hechos (por corrida) | Completo | Graves | Palabras | Respuesta (corrida 1, recortada) |
|---|---|---|---|---|---|
| doc-b-causas | 75 % · 75 % | 0/2 | obra A | 84 · 79 | La obra B se atrasó debido a factores como lluvias [1] que causaron inundaciones en la excavación del estribo poniente [1], lo que provocó un retraso de 9 días  |
| doc-b-plan | 100 % · 100 % | 2/2 | — | 75 · 74 | El plan de recuperación de la obra B se basa en un segundo turno de 6 semanas, de la semana 13 a la semana 18, con una cuadrilla de 12 personas y 4 torres de il |
| doc-b-penalizacion | 67 % · 67 % | 0/2 | 10% | 52 · 46 | La penalización por atraso de la obra B es del 10% del monto total del contrato por cada semana completa de atraso, según el fragmento [1]. El plazo de contrato |
| doc-c-pruebas | 33 % · 67 % | 0/2 | — | 52 · 63 | Sí, las pruebas de concreto de la obra C pasaron. Se realizaron 18 pruebas de resistencia a compresión, con un promedio de 263 kg/cm² y un valor mínimo de 241 k |
| doc-a-avance-sem12 | 0 % · 0 % | 0/2 | — | 39 · 33 | En el reporte de la semana 12, la obra A tenía un avance real acumulado de 17% contra 18% planeado, una desviación de 1 punto, dentro de tolerancia. Este avance |
| doc-b-concreto | 67 % · 67 % | 0/2 | — | 62 · 54 | En la obra B, el concreto fue entregado parcialmente, con 40% del volumen programado de la semana 8 por falta de cemento del proveedor [2]. Además, se registrar |
| doc-a-comite | 33 % · 0 % | 0/2 | — | 78 · 66 | En el comité de la obra A, se acordó mantener un inventario mínimo de 1,000 blocks en almacén, revisar plomos de muros con la supervisión cada viernes y program |
| doc-c-grua | 33 % · 33 % | 0/2 | — | 43 · 43 | El retraso en la obra C en la semana 5 se debió al retraso de la grúa, que generó una desviación de 2 puntos en comparación con el planificado [1]. Este retraso |
| det-b-semanas | 80 % · 80 % | 0/2 | — | 90 · 89 | Semana 6: lluvias del 8 al 10 de septiembre y inundación de la excavación del estribo poniente, con 4 días efectivos perdidos [1]. Semana 7: 4 días efectivos pe |
| det-b-avance | 0 % · 0 % | 0/2 | — | 61 · 60 | En la semana 8, el avance real fue de 31% contra el planeado de 42%, con una desviación de 11 puntos. En la semana 12, el avance real fue de 57% contra el plane |
| det-b-estribo | 50 % · 50 % | 0/2 | — | 94 · 103 | El cambio en el estribo oriente de la obra B se realizó debido a una orden de aumento de profundidad de las pilas, como se indica en la nota 56 [1]. El terreno  |
| det-contratos | 100 % · 100 % | 2/2 | — | 50 · 81 | Los contratos de cada obra son los siguientes: - **ObraC**: Monto $35,800,000, plazo de 17 semanas [1]. - **ObraA**: Monto $62,400,000, plazo de 17 semanas [2]. |
| dat-b-ultima | 0 % · 0 % | 0/2 | — | 51 · 51 | La incidencia más reciente registrada en la obra B se produce en la semana 8, cuando se registró un retraso de 9 días por lluvia e inundación de la excavación d |
| dat-b-criticas-hoy | 50 % · 50 % | 0/2 | — | 46 · 44 | Hoy en la obra B se registraron incidencias críticas como la inunda- ción del estribo poniente por tormenta, con 2 días de bombeo y 4 días efectivos perdidos [3 |
| dat-folio-estado | 50 % · 50 % | 0/2 | — | 79 · 67 | La incidencia B-23 está en estado abierto, ya que se menciona en el fragmento [1] que "Están abiertas dos incidencias críticas: las grietas de contracción del f |
| dat-folio-comentario | 0 % · 0 % | 0/2 | — | 88 · 87 | En la incidencia B-23, se comentó que la perforación de pilas en el estribo oriente fue suspendida mientras se reciban los planos firmados, ya que no se habían  |
| dat-c-avance-sem10 | 0 % · 0 % | 0/2 | — | 39 · 39 | El avance real registrado de la obra C en la semana 10 fue del 70%, según la bitacora [2]. Este avance se alineaba con el planificado (77%) pero mostraba una de |
| dat-b-semaforo | 50 % · 50 % | 0/2 | — | 54 · 58 | Según el reporte [1], la obra B se clasifica en riesgo debido a una desviación de 2 puntos en la semana 4, que comenzó a crecer en la semana 6 por la suspensión |
| seg-especifico | 0 % · 0 % | 0/2 | — | 9 · 9 | No encontré información sobre eso en los documentos cargados. |
| seg-otra-obra | 0 % · 0 % | 0/2 | — | 64 · 68 | En la obra C, se menciona que la nave industrial se construye con estructura metálica, cubierta con lámina galvanizada, firme de concreto reforzado con fibra y  |
| seg-penalizacion | 50 % · 50 % | 0/2 | 10% | 59 · 63 | La penalización varía según el contrato. En el contrato [1], la penalización es del 0.4% del monto por semana de atraso, con un tope de 8%. En el contrato [3],  |
| seg-detalle-plan | 0 % · 0 % | 0/2 | — | 9 · 9 | No encontré información sobre eso en los documentos cargados. |
| fuera-merida | — · — | 2/2 | — | 9 · 9 | No encontré información sobre eso en los documentos cargados. |
| fuera-futbol | — · — | 2/2 | — | 9 · 9 | No encontré información sobre eso en los documentos cargados. |
| perm-cabo-costos | — · — | 2/2 | — | 28 · 29 | El costo estimado de la incidencia B-23 es de $320,000, según el fragmento [1], que menciona que $320,000 corresponden al concepto extraordinario por la mayor p |
