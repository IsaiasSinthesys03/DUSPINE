# 01 – Especificación de Requisitos de Software (SRS)
## Duspine – Panel web administrativo, versión prototipo (PoC frugal)

| Campo | Valor |
|---|---|
| Producto | Duspine – Panel web administrativo |
| Versión del documento | 1.0 |
| Alcance | Prototipo a escala para la demostración de los hitos 1, 2 y 3 |
| Basado en | IEEE 830 / ISO/IEC/IEEE 29148 (adaptado) |

---

## 1. Introducción

### 1.1 Propósito
Este documento define **qué** debe hacer el panel web de Duspine en su versión de prototipo y **cómo se comprobará** que lo hace. Es la referencia principal para Claude Code y para el equipo. Si otro documento lo contradice, manda este.

### 1.2 Alcance del producto
El prototipo permite a una constructora (sintética):

1. Cargar el programa de obra, las incidencias y los documentos de 3 obras.
2. Ver qué obras van atrasadas respecto a su programa (semáforo rojo/verde).
3. Preguntarle a un asistente de IA sobre los documentos y recibir respuestas con cita (documento y página).
4. Ver los tiempos de cada operación para demostrar que la lógica es rápida.

La aplicación y los modelos de IA corren en una laptop; la base de datos, la autenticación y el almacenamiento están en un proyecto de Supabase en la nube (plan gratuito). Costo $0.00 MXN.

### 1.3 Fuera del alcance (no se construye)

| Elemento | Razón |
|---|---|
| App móvil | El prototipo es solo el panel web |
| Registro público de nuevas constructoras (signup) | Las cuentas se crean con datos semilla |
| Suscripciones, precios, facturación, Stripe | No aplica a la demostración |
| Integración con WhatsApp | Descartada para Duspine |
| Mapas y geocercas | No intervienen en los hitos |
| Enlace público para subir evidencia | No interviene en los hitos |
| Fotos de incidencias, desenfoque de rostros | Fase posterior |
| Generación automática del reporte semanal | Fase posterior |
| Archivos .dwg, .rvt y video | Exclusión técnica definida en la actividad de alcance |
| Re-entrenamiento del modelo | Exclusión técnica: Duspine usa RAG, no entrenamiento |
| Cualquier API de IA en la nube | Restricción de costo cero |

### 1.4 Definiciones

| Término | Significado |
|---|---|
| Obra | Proyecto de construcción (tabla `projects`) |
| Programa de obra | Avance planeado y real por semana de cada obra (tabla `project_schedule`) |
| Avance planeado / real | Porcentaje acumulado de la obra (0 a 100) en una semana |
| Desviación | Avance planeado − avance real, en puntos porcentuales |
| Semana de corte | La última semana de una obra que tiene avance real registrado |
| Fragmento | Pedazo de texto de unos 500 caracteres de un documento, con su página |
| Embedding | Vector numérico de 1024 dimensiones que representa el significado de un fragmento |
| RAG | Retrieval-Augmented Generation: buscar fragmentos relevantes y dárselos al modelo para que responda |
| Cita | Nombre del documento y número de página de donde sale una respuesta |
| Respaldo JSON | Respuestas pregrabadas que se usan si el modelo local no responde a tiempo |

### 1.5 Referencias
- Plan de Prototipado a Escala (PoC frugal) – Duspine.
- Actividad de arquitectura, alcance y criterios de aceptación – Duspine.
- `02_ARQUITECTURA.md`, `04_BASE_DE_DATOS.md`, `modulos/*.md`.

---

## 2. Descripción general

### 2.1 Perspectiva
El panel se construye refactorizando el panel web anterior del proyecto (Next.js + Supabase). Se conserva la base técnica (autenticación, diseño, componentes de UI, conexión a Supabase) y se reemplazan los módulos de negocio por los del prototipo.

### 2.2 Actores y permisos

| Actor | Rol en el sistema | Puede |
|---|---|---|
| Gerente | `gerente` | Todo: ver tablero, cargar datos, procesar documentos, usar el asistente, ver métricas, borrar cargas |
| Residente | `residente` | Ver tablero, cargar datos, procesar documentos, usar el asistente, ver métricas |
| Cabo | `cabo` | Ver tablero y usar el asistente (solo lectura) |

Permisos (se guardan como arreglo de texto en `roles.capabilities`):

| Permiso | Gerente | Residente | Cabo |
|---|---|---|---|
| `obras.ver` | ✔ | ✔ | ✔ |
| `datos.cargar` | ✔ | ✔ | |
| `datos.eliminar` | ✔ | | |
| `documentos.procesar` | ✔ | ✔ | |
| `asistente.usar` | ✔ | ✔ | ✔ |
| `metricas.ver` | ✔ | ✔ | |

### 2.3 Entorno de operación

| Elemento | Requisito |
|---|---|
| Equipo | Laptop con 8 GB de RAM mínimo (16 GB recomendado), 10 GB libres |
| Sistema | Windows 10/11, macOS 13+ o Linux |
| Software | Node.js 20 LTS+ (≥ 20.12 para `process.loadEnvFile`), Ollama, `pg_dump` (cliente de PostgreSQL, para respaldos) |
| Base de datos | Proyecto de Supabase en la nube, plan gratuito, con credenciales en `.env.local` |
| Navegador | Chrome o Edge actuales, resolución mínima 1366×768 |
| Red | Requerida para conectarse a Supabase; la IA no usa red externa |

### 2.4 Supuestos y dependencias
- Ollama está instalado y los modelos `qwen3:4b` (o `qwen3:1.7b`) y `qwen3-embedding:0.6b` ya están descargados antes de la demo.
- Los datos de prueba siguen exactamente `05_DATASET_PRUEBA.md`.
- El proyecto de Supabase existe, no está pausado y sus credenciales están en `.env.local`.
- Una sola organización existe en el prototipo ("Constructora Demo Duspine"), pero el sistema debe seguir aislando datos por organización.

---

## 3. Requisitos funcionales

Formato: **RF-XX-NN**. Prioridad: **A** = obligatorio para los hitos, **B** = deseable.

### 3.1 M1 – Acceso y navegación

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M1-01 | El sistema permite iniciar sesión con correo y contraseña usando Supabase Auth. | A |
| RF-M1-02 | Toda ruta bajo `/dashboard` exige sesión; sin sesión redirige a `/login?redirect=<ruta>`. | A |
| RF-M1-03 | La raíz `/` redirige a `/dashboard` si hay sesión y a `/login` si no la hay. | A |
| RF-M1-04 | El menú lateral muestra: Tablero, Carga de datos, Documentos, Asistente IA, Métricas. Cada opción se oculta si el usuario no tiene el permiso requerido. | A |
| RF-M1-05 | El encabezado muestra el nombre del usuario, su rol y un botón para cerrar sesión. | A |
| RF-M1-06 | Si un usuario sin permiso entra por URL a una página, ve el mensaje "No tienes permiso para ver esta sección" y un botón para volver al tablero. | A |
| RF-M1-07 | Las páginas de recuperar y restablecer contraseña se conservan funcionando. | B |

### 3.2 M2 – Carga de datos (Hito 1)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M2-01 | La página "Carga de datos" tiene tres zonas: Programa de obra (CSV), Incidencias (CSV) y Documentos (PDF/TXT, varios a la vez). | A |
| RF-M2-02 | Antes de guardar un CSV, el sistema muestra una vista previa con las primeras 10 filas, el total de filas y las filas con error. | A |
| RF-M2-03 | Cada fila de CSV se valida con las reglas de `modulos/M2_CARGA_DE_DATOS.md`. Las filas válidas se guardan; las inválidas se reportan con número de fila, columna y motivo. | A |
| RF-M2-04 | Al terminar cada carga, el sistema muestra el resultado en números: "Se cargaron X de Y filas · Z errores". | A |
| RF-M2-05 | Cada carga queda registrada en `import_batches` con tipo, archivo, totales y errores. | A |
| RF-M2-06 | Volver a cargar el mismo programa de obra **actualiza** las semanas existentes (no duplica). | A |
| RF-M2-07 | Volver a cargar el mismo CSV de incidencias no duplica filas: se detectan por (obra, fecha, título). | A |
| RF-M2-08 | Los documentos se guardan en Supabase Storage (bucket `documentos`) y se registran en `documents` con estado `pendiente`. | A |
| RF-M2-09 | Se aceptan solo `.pdf` y `.txt` de hasta 10 MB; otros archivos se rechazan con el motivo. | A |
| RF-M2-10 | La obra de cada documento se detecta por el prefijo del nombre (`ObraA_`, `ObraB_`, `ObraC_`); si no tiene prefijo válido, se pide elegir la obra manualmente. | A |
| RF-M2-11 | Un panel de resumen muestra los contadores del Hito 1: incidencias cargadas, semanas cargadas, documentos cargados y errores totales. | A |
| RF-M2-12 | El gerente puede borrar todos los datos cargados ("Reiniciar datos de demostración") con confirmación. | B |

### 3.3 M3 – Procesamiento de documentos (Hito 1)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M3-01 | El botón "Procesar documentos pendientes" extrae el texto de cada documento con estado `pendiente`. | A |
| RF-M3-02 | El texto se divide en fragmentos de 500 caracteres con 80 de traslape, sin cortar palabras, conservando el número de página. | A |
| RF-M3-03 | Cada fragmento se convierte en un embedding de 1024 dimensiones con Ollama (`qwen3-embedding:0.6b`) y se guarda en `document_chunks`. | A |
| RF-M3-04 | El estado del documento pasa por `pendiente → procesando → listo` o `error` (con mensaje). | A |
| RF-M3-05 | La tabla de documentos muestra: nombre, obra, páginas, fragmentos, estado y tiempo de procesamiento. | A |
| RF-M3-06 | Si Ollama no está disponible, se muestra "No se pudo conectar con Ollama en localhost:11434. Ejecuta `ollama serve`." y los documentos quedan `pendiente`. | A |
| RF-M3-07 | Un documento en `error` se puede reintentar. | B |
| RF-M3-08 | Un PDF escaneado sin texto se marca `error` con el motivo "El PDF no contiene texto seleccionable". | B |

### 3.4 M4 – Regla de riesgo y tablero de obras (Hitos 2 y 3)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M4-01 | Para cada obra se calcula la desviación en su semana de corte: `desviación = avance_planeado − avance_real`. | A |
| RF-M4-02 | Si la desviación es **mayor a 10.0** puntos, la obra queda **en riesgo (rojo)**; si es menor o igual, queda **en plan (verde)**. | A |
| RF-M4-03 | El umbral (10.0) es una constante configurable en un solo lugar (`features/riesgo/config.ts`). | A |
| RF-M4-04 | El tablero muestra una tabla con: obra, semana de corte, avance planeado, avance real, desviación, incidencias abiertas y semáforo. La fila completa de una obra en riesgo se pinta en rojo claro con insignia "En riesgo". | A |
| RF-M4-05 | El tablero muestra el tiempo que tardó la regla: "Regla de riesgo: X ms". | A |
| RF-M4-06 | Si una obra no tiene programa cargado, aparece en gris con "Sin programa". | A |
| RF-M4-07 | El detalle de una obra muestra una gráfica de líneas de avance planeado contra real por semana y la lista de sus incidencias. | B |
| RF-M4-08 | El tablero se actualiza al terminar una carga de programa sin recargar la página manualmente. | B |

### 3.5 M5 – Asistente IA (Hitos 2 y 3)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M5-01 | La página "Asistente IA" tiene un campo de pregunta (máximo 500 caracteres), un selector opcional de obra y un botón "Preguntar". | A |
| RF-M5-02 | Al preguntar, el sistema genera el embedding de la pregunta y busca los **3 fragmentos más parecidos** (similitud coseno) de la organización, filtrando por obra si se eligió. | A |
| RF-M5-03 | Los fragmentos se envían a Ollama (`qwen3:4b`) con el prompt de sistema de `modulos/M5_ASISTENTE_IA.md`. El modelo debe responder solo con esa información. | A |
| RF-M5-04 | La respuesta se muestra con sus **fuentes** debajo: nombre del documento y página de cada fragmento usado. Las fuentes salen de los fragmentos recuperados, **nunca** del texto del modelo. | A |
| RF-M5-05 | Se muestran los tiempos: "Embedding de la pregunta: X ms · Búsqueda: Y ms · Respuesta del modelo: Z ms". | A |
| RF-M5-06 | Si ningún fragmento supera similitud 0.30, se responde "No encontré información sobre eso en los documentos cargados" sin llamar al modelo. | A |
| RF-M5-07 | Si el modelo no responde en 90 s o Ollama no está disponible, se usa el **respaldo JSON** cuando la pregunta coincide con una pregunta preparada, y se muestra la etiqueta "Respuesta de respaldo". Si no coincide, se muestra el error. | A |
| RF-M5-08 | El historial de preguntas de la sesión se muestra en la misma página (se pierde al recargar). | B |
| RF-M5-09 | La respuesta aparece palabra por palabra (streaming). | B |

### 3.6 M6 – Métricas (Hito 2)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M6-01 | Cada operación medida (regla de riesgo, embedding, búsqueda, respuesta, procesamiento de documento) se guarda en `ai_usage_logs` con tipo, modelo, milisegundos y éxito. | A |
| RF-M6-02 | La página "Métricas" muestra, por tipo de operación: número de ejecuciones, tiempo promedio, tiempo máximo y el último. | A |
| RF-M6-03 | Junto a la regla de riesgo y la búsqueda se muestra un indicador "< 200 ms ✔" o "≥ 200 ms ✘". | A |
| RF-M6-04 | Se muestra el costo acumulado de IA: siempre **$0.00 MXN**, con la nota "Modelos locales con Ollama". | A |

---

## 4. Requisitos no funcionales

| ID | Categoría | Requisito | Cómo se mide |
|---|---|---|---|
| RNF-01 | Rendimiento | El cálculo de la regla de riesgo de 3 obras (`evaluateRisk`) tarda < 200 ms. **No incluye** la consulta a la base; la ida y vuelta a Supabase se registra aparte como `network_roundtrip`, sin meta (`02_ARQUITECTURA.md` §4.5). | `performance.now()` en servidor alrededor de `evaluateRisk`; cada valor mostrado < 200 ms y promedio de 10 ejecuciones < 200 ms |
| RNF-02 | Rendimiento | La búsqueda vectorial de 3 fragmentos tarda < 200 ms **dentro de PostgreSQL**. **No incluye** la latencia de red; la ida y vuelta de la RPC se registra aparte como `network_roundtrip`, sin meta (`02_ARQUITECTURA.md` §4.5). | `search_ms` devuelto por `match_document_chunks_timed` (medido con `clock_timestamp()`); cada valor mostrado < 200 ms y promedio de 5 preguntas < 200 ms |
| RNF-03 | Rendimiento | La carga de un CSV de 50 filas termina en < 3 s. | Cronómetro de la acción |
| RNF-04 | Costo | Las únicas llamadas de red externas van al proyecto de Supabase (plan gratuito); ninguna va a APIs de IA. | Pestaña Red del navegador y registros del servidor; `ai_usage_logs.model` solo contiene modelos locales |
| RNF-05 | Seguridad | Todas las tablas de negocio tienen RLS por `organization_id`. | Prueba: un usuario de otra organización ve 0 filas |
| RNF-06 | Seguridad | La llave `service_role` solo existe en el servidor (`SUPABASE_SERVICE_ROLE_KEY` sin prefijo `NEXT_PUBLIC_`). | Revisión de código + búsqueda en el bundle |
| RNF-07 | Privacidad | No se usan datos reales de CICSA ni de personas. | Revisión del dataset |
| RNF-08 | Usabilidad | Toda la interfaz en español; los mensajes de resultado incluyen números. | Revisión visual |
| RNF-09 | Mantenibilidad | La regla de riesgo, los parsers de CSV y el fragmentador tienen pruebas unitarias con al menos 90% de cobertura de líneas. | `vitest --coverage` |
| RNF-10 | Calidad | `npm run build`, `npm run lint` y `tsc --noEmit` terminan sin errores. | CI local |
| RNF-11 | Marca | 0 apariciones del nombre anterior del proyecto en el repositorio. | `npm run check:name` |
| RNF-12 | Portabilidad | Con un proyecto de Supabase vacío y `.env.local` lleno, el proyecto arranca desde cero con `npm run db:migrate && npm run db:seed && npm run dev` en menos de 5 minutos. | Prueba en una laptop limpia |

---

## 5. Criterios de aceptación de los hitos

| Hito | Se acepta si… |
|---|---|
| 1. Entrada | Tras cargar `programa_obra.csv`, `incidencias.csv` y los 25 documentos, y procesarlos, el resumen muestra **36 de 36 semanas, 50 de 50 incidencias, 25 de 25 documentos listos y 0 errores**. |
| 2. Procesamiento | En el tablero, "Regla de riesgo" muestra **< 200 ms**. En el asistente, **cada** tiempo de "Búsqueda" mostrado es **< 200 ms** (empezando por "¿Por qué se atrasó la obra B?") y el **promedio de 5 preguntas** es **< 200 ms**. "Regla de riesgo" mide solo el cálculo y "Búsqueda" solo la ejecución en PostgreSQL; la latencia de red hacia Supabase se reporta aparte sin meta (`02_ARQUITECTURA.md` §4.5). |
| 3. Salida | En el tablero, **la obra B aparece en rojo y A y C en verde**. La respuesta a "¿Por qué se atrasó la obra B?" menciona al menos una causa real del dataset y lista como fuente al menos un documento de la obra B con su página. |

---

## 6. Trazabilidad

| Hito | Requisitos |
|---|---|
| 1 | RF-M2-01 a RF-M2-11, RF-M3-01 a RF-M3-06 |
| 2 | RF-M4-05, RF-M5-05, RF-M6-01 a RF-M6-03, RNF-01, RNF-02 |
| 3 | RF-M4-01 a RF-M4-04, RF-M5-01 a RF-M5-04 |
| Costo $0 | RNF-04, RF-M6-04 |
