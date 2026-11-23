# 05 – Dataset de prueba (datos sintéticos)

Todos los datos son inventados. No se usa información real de CICSA ni de personas reales. Los archivos van en `duspine_web/data/demo/`.

## 1. Las 3 obras

| Código | Nombre | Ubicación | Inicio | Fin | Estado esperado en semana 12 |
|---|---|---|---|---|---|
| A | Residencial Los Almendros (48 viviendas) | Mérida, Yucatán | 2026-08-03 | 2026-11-27 | **Verde** (desviación 3.0) |
| B | Puente vehicular Periférico km 12 | Mérida, Yucatán | 2026-08-03 | 2026-11-27 | **Rojo** (desviación 21.0) |
| C | Nave industrial Umán (4,500 m²) | Umán, Yucatán | 2026-08-03 | 2026-11-27 | **Verde** (desviación 6.0) |

Las obras ya existen en la base gracias al seed; los CSV las referencian por su código.

## 2. `programa_obra.csv` (36 filas)

Columnas, en este orden, separadas por coma, UTF-8, con encabezado:

| Columna | Tipo | Regla |
|---|---|---|
| obra | texto | `A`, `B` o `C` |
| semana | entero | 1 a 12 |
| fecha_inicio | fecha | `AAAA-MM-DD`, lunes |
| avance_planeado | decimal | 0 a 100, acumulado, no decrece |
| avance_real | decimal | 0 a 100, acumulado, no decrece; vacío si aún no ocurre |

Valores exactos (las 3 obras tienen la misma curva planeada):

| Semana | Fecha inicio | Planeado | Real A | Real B | Real C |
|---|---|---|---|---|---|
| 1 | 2026-08-03 | 3 | 3 | 3 | 3 |
| 2 | 2026-08-10 | 7 | 7 | 6 | 7 |
| 3 | 2026-08-17 | 12 | 11 | 11 | 12 |
| 4 | 2026-08-24 | 18 | 17 | 16 | 17 |
| 5 | 2026-08-31 | 25 | 24 | 22 | 23 |
| 6 | 2026-09-07 | 33 | 32 | 26 | 30 |
| 7 | 2026-09-14 | 42 | 40 | 31 | 38 |
| 8 | 2026-09-21 | 51 | 49 | 37 | 46 |
| 9 | 2026-09-28 | 60 | 58 | 43 | 54 |
| 10 | 2026-10-05 | 69 | 66 | 50 | 62 |
| 11 | 2026-10-12 | 77 | 74 | 57 | 70 |
| 12 | 2026-10-19 | 85 | 82 | 64 | 79 |

Desviación en la semana de corte (12): A = 3, **B = 21**, C = 6. La obra B rebasa el umbral de 10 desde la semana 7 (42 − 31 = 11).

Ejemplo de las primeras líneas:

```csv
obra,semana,fecha_inicio,avance_planeado,avance_real
A,1,2026-08-03,3,3
A,2,2026-08-10,7,7
```

### Archivo con errores (para probar validaciones)
`programa_obra_con_errores.csv`: copia del anterior con 4 filas dañadas: obra `D` (no existe), semana `53` (fuera del rango 1–52), avance real `105`, fecha `2026-13-01`. Resultado esperado: 32 de 36 cargadas, 4 errores.

## 3. `incidencias.csv` (50 filas)

| Columna | Tipo | Regla |
|---|---|---|
| obra | texto | `A`, `B`, `C` |
| fecha | fecha | entre 2026-08-03 y 2026-10-23 |
| tipo | texto | `MATERIAL`, `CLIMA`, `SEGURIDAD`, `CALIDAD`, `PROYECTO`, `MANO_DE_OBRA` |
| prioridad | texto | `NORMAL` o `CRITICAL` |
| estado | texto | `OPEN`, `IN_REVIEW`, `CLOSED` |
| titulo | texto | 3 a 120 caracteres; único por obra y fecha |
| descripcion | texto | hasta 1000 caracteres; puede llevar comas si va entre comillas |
| costo_estimado | decimal | ≥ 0, en pesos, sin signo `$` ni comas |

Distribución obligatoria:

| | Obra A | Obra B | Obra C | Total |
|---|---|---|---|---|
| Filas | 15 | 22 | 13 | 50 |
| Abiertas (`OPEN` + `IN_REVIEW`) | 6 | 14 | 8 | 28 |
| Cerradas (`CLOSED`) | 9 | 8 | 5 | 22 |
| `CRITICAL` (todas abiertas) | 1 | 7 | 2 | 10 |

Las incidencias de la obra B deben contar la historia del retraso (mismas causas que sus documentos):

| Semana | Tipo | Ejemplo de título |
|---|---|---|
| 6 | CLIMA | "Suspensión de colado de zapatas por lluvia" |
| 7 | CLIMA | "Inundación de excavación en estribo poniente" |
| 8 | MATERIAL | "Entrega parcial de concreto premezclado (40%)" |
| 9 | PROYECTO | "Cambio de profundidad de pilas en estribo oriente" |
| 10 | MANO_DE_OBRA | "Cuadrilla de fierreros incompleta (4 de 10)" |

Las obras A y C tienen incidencias normales de obra (faltante de block, revisión de instalaciones, uso de EPP, ajuste de niveles), sin una causa dominante.

### Archivo con errores
`incidencias_con_errores.csv`: 3 filas dañadas (tipo `LLUVIA`, costo `-500`, título vacío). Esperado: 47 de 50, 3 errores.

## 4. Los 25 documentos

Formato del nombre: `Obra{código}_{Tipo}_{Detalle}.{pdf|txt}`. El prefijo `ObraX_` asigna el documento a su obra. Cada PDF debe tener **texto seleccionable** (no escaneado). Total: 11 PDF y 14 TXT.

### Obra B (10 documentos, la historia del retraso)

| # | Archivo | Páginas | Contenido clave (debe aparecer textualmente) |
|---|---|---|---|
| 1 | ObraB_Bitacora_Sem06.pdf | 2 | Lluvias de 3 días (8, 9 y 10 de septiembre); se suspende el colado de zapatas del eje 3. |
| 2 | ObraB_Bitacora_Sem07.pdf | 2 | Se inunda la excavación del estribo poniente; 2 días de bombeo; se pierden 4 días efectivos. |
| 3 | ObraB_Bitacora_Sem08.pdf | 2 | El proveedor de concreto premezclado entrega 40% de lo programado por falta de cemento en planta; se reprograman 2 colados. |
| 4 | ObraB_Reporte_Sem08.pdf | 3 | Avance real 37% contra 51% planeado. Causas: lluvia (semanas 6–7) y concreto (semana 8). |
| 5 | ObraB_Oficio_CambioEstribo.txt | 1 | La supervisión ordena aumentar la profundidad de pilas del estribo oriente de 12 m a 15 m por el estudio de mecánica de suelos; 6 días de espera de planos. |
| 6 | ObraB_Bitacora_Sem09.txt | 1 | Frente del estribo oriente detenido esperando planos; se adelanta trabajo en pilas centrales. |
| 7 | ObraB_Bitacora_Sem10.txt | 1 | Solo 4 de 10 fierreros se presentan; se solicita cuadrilla adicional al subcontratista. |
| 8 | ObraB_Bitacora_Sem11.txt | 1 | Llega la cuadrilla completa; se recupera ritmo parcialmente. |
| 9 | ObraB_Reporte_Sem12.pdf | 3 | Avance real 64% contra 85% planeado (desviación de 21 puntos). Plan de recuperación: segundo turno de 6 semanas y segunda olla de concreto. |
| 10 | ObraB_Contrato_Resumen.txt | 1 | Plazo de 17 semanas; penalización de 0.5% del monto por semana de atraso; monto del contrato $48,600,000. |

### Obra A (8 documentos)

| # | Archivo | Páginas | Contenido clave |
|---|---|---|---|
| 11 | ObraA_Bitacora_Sem04.pdf | 2 | Cimentación de las 48 viviendas al 100%; faltante menor de block. |
| 12 | ObraA_Bitacora_Sem08.txt | 1 | Muros de planta baja en 30 viviendas. |
| 13 | ObraA_Reporte_Sem08.pdf | 2 | Avance 49% contra 51%; dentro de tolerancia. |
| 14 | ObraA_Bitacora_Sem10.txt | 1 | Losas de entrepiso en 20 viviendas; revisión de instalaciones hidráulicas. |
| 15 | ObraA_Reporte_Sem12.pdf | 2 | Avance 82% contra 85%. |
| 16 | ObraA_Minuta_Comite.txt | 1 | Acuerdo de cambiar proveedor de ventanas sin impacto en plazo. |
| 17 | ObraA_Contrato_Resumen.txt | 1 | Plazo de 17 semanas; monto $62,400,000. |
| 18 | ObraA_Seguridad_Platica.txt | 1 | Plática de uso de arnés; 0 accidentes. |

### Obra C (7 documentos)

| # | Archivo | Páginas | Contenido clave |
|---|---|---|---|
| 19 | ObraC_Bitacora_Sem05.pdf | 2 | Montaje de columnas metálicas; retraso de 2 días por grúa. |
| 20 | ObraC_Reporte_Sem08.pdf | 2 | Avance 46% contra 51%. |
| 21 | ObraC_Bitacora_Sem09.txt | 1 | Lámina de cubierta recibida completa. |
| 22 | ObraC_Bitacora_Sem11.txt | 1 | Firme de concreto en 60% de la nave. |
| 23 | ObraC_Reporte_Sem12.pdf | 2 | Avance 79% contra 85%; desviación de 6 puntos, dentro de tolerancia. |
| 24 | ObraC_Contrato_Resumen.txt | 1 | Plazo de 17 semanas; monto $35,800,000. |
| 25 | ObraC_Calidad_Pruebas.txt | 1 | Pruebas de resistencia del concreto: 250 kg/cm² a 28 días, cumple. |

### Documento inválido (para probar validaciones)
`ObraB_Plano_Estructural.dwg` → debe rechazarse con "Formato no permitido. Solo .pdf y .txt".

## 5. Respaldo de respuestas (`respaldo_respuestas.json`)

Se usa solo si el modelo no responde a tiempo. Las fuentes deben existir en el dataset.

```json
[
  {
    "pregunta": "¿Por qué se atrasó la obra B?",
    "variantes": ["por que se atraso la obra b", "causas del retraso obra b", "atraso puente periferico"],
    "respuesta": "La obra B se atrasó por cuatro causas: lluvias del 8 al 10 de septiembre que suspendieron el colado de zapatas e inundaron la excavación del estribo poniente (semanas 6 y 7); una entrega de solo 40% del concreto premezclado por falta de cemento en planta (semana 8); el cambio de profundidad de pilas del estribo oriente de 12 a 15 m, con 6 días de espera de planos (semana 9); y una cuadrilla de fierreros incompleta, 4 de 10 (semana 10).",
    "fuentes": [
      { "documento": "ObraB_Bitacora_Sem06.pdf", "pagina": 1 },
      { "documento": "ObraB_Bitacora_Sem08.pdf", "pagina": 1 },
      { "documento": "ObraB_Oficio_CambioEstribo.txt", "pagina": 1 }
    ]
  },
  {
    "pregunta": "¿Cuál es el plan de recuperación de la obra B?",
    "variantes": ["plan de recuperacion obra b", "como se recupera la obra b"],
    "respuesta": "El plan de recuperación de la obra B es un segundo turno durante 6 semanas y una segunda olla de concreto.",
    "fuentes": [{ "documento": "ObraB_Reporte_Sem12.pdf", "pagina": 3 }]
  },
  {
    "pregunta": "¿Cuánto es la penalización por atraso de la obra B?",
    "variantes": ["penalizacion obra b", "multa por atraso obra b"],
    "respuesta": "El contrato de la obra B fija una penalización de 0.5% del monto por cada semana de atraso, sobre un monto de $48,600,000.",
    "fuentes": [{ "documento": "ObraB_Contrato_Resumen.txt", "pagina": 1 }]
  },
  {
    "pregunta": "¿Cómo va la obra C?",
    "variantes": ["avance obra c", "estado de la obra c"],
    "respuesta": "La obra C lleva 79% de avance contra 85% planeado en la semana 12, una desviación de 6 puntos que está dentro de la tolerancia.",
    "fuentes": [{ "documento": "ObraC_Reporte_Sem12.pdf", "pagina": 1 }]
  },
  {
    "pregunta": "¿Pasaron las pruebas de concreto de la obra C?",
    "variantes": ["pruebas de concreto obra c", "resistencia concreto obra c"],
    "respuesta": "Sí. Las pruebas de resistencia del concreto de la obra C dieron 250 kg/cm² a 28 días, que cumple con lo especificado.",
    "fuentes": [{ "documento": "ObraC_Calidad_Pruebas.txt", "pagina": 1 }]
  }
]
```

La coincidencia con el respaldo se hace normalizando el texto (minúsculas, sin acentos, sin signos) y comparando contra `pregunta` y `variantes`.

## 6. Preguntas para la demostración

| Pregunta | Debe citar | Debe mencionar |
|---|---|---|
| ¿Por qué se atrasó la obra B? | Al menos un documento `ObraB_*` | lluvia, concreto, cambio de pilas o fierreros |
| ¿Cuál es el plan de recuperación de la obra B? | ObraB_Reporte_Sem12.pdf | segundo turno |
| ¿Qué temperatura hay en Mérida? (fuera de tema) | — | "No encontré información sobre eso en los documentos cargados" |
