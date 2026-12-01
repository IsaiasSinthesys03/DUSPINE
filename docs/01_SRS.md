# 01 – Especificación de Requisitos de Software (SRS)
## Duspine – Panel web administrativo, versión prototipo (PoC frugal)

| Campo | Valor |
|---|---|
| Producto | Duspine – Panel web administrativo |
| Versión del documento | 2.0 (agrega la operación: Fases 10–17) |
| Alcance | Prototipo a escala para la demostración de los hitos 1, 2 y 3, más las funciones operativas recuperadas del panel anterior |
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

Además, en la operación diaria (Fases 10–17, recuperadas del panel anterior y adaptadas):

5. Administrar obras y asignar el equipo de cada obra (M7).
6. Registrar incidencias desde el panel —el cabo desde su celular—, asignarlas, comentarlas y llevarlas por su flujo de estados; cada incidencia cuenta en el tablero (M8).
7. Adjuntar fotos de evidencia a las incidencias (problema y solución) en un bucket privado (M9).
8. Capturar el avance real semanal con 1 a 5 fotos; ese avance alimenta la regla de riesgo y se ve en una galería por semana (M10, función nueva).
9. Dar de alta usuarios, configurar roles y sus permisos, y editar la organización y el perfil (M11).
10. Ver los cambios en vivo y recibir notificaciones dentro del panel (M12).

La aplicación y los modelos de IA corren en una laptop; la base de datos, la autenticación, el almacenamiento y el tiempo real están en un proyecto de Supabase en la nube (plan gratuito). Costo $0.00 MXN.

### 1.3 Fuera del alcance (no se construye)

| Elemento | Razón |
|---|---|
| App móvil (Flutter) y modo sin conexión | El cabo usa el panel web adaptado a celular (375 px) |
| Registro público de nuevas constructoras (signup) | Las cuentas las crea el gerente (M11) o el seed |
| Invitaciones por correo y envío de correos | Las contraseñas temporales se entregan en persona |
| Suscripciones, precios, facturación, Stripe | No aplica |
| Integración con WhatsApp | Descartada para Duspine |
| Mapas, geocercas y GPS | No aplican; la ubicación en obra es texto |
| Enlace público para subir evidencia sin cuenta | Toda evidencia se sube con sesión |
| Video, audio, cámara en vivo y monitoreo por imágenes | Exclusión de la actividad de alcance (patentes de monitoreo); solo fotos fijas |
| Desenfoque automático de rostros | Se sustituye por el aviso "No fotografíes rostros ni personas" (RF-M9-06) |
| Bloqueo de sesión por dispositivo | No aplica |
| Bitácora digital con cierre diario | Esfuerzo alto; nunca llegó a funcionar en el sistema anterior |
| Notificaciones push o por correo | Solo notificaciones dentro del panel (M12) |
| Incidencias similares por IA | No forma parte de esta etapa |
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
| Origen de una incidencia | `csv` (cargada en Carga de datos, cuenta para el Hito 1) o `panel` (registrada en Incidencias) |
| Captura de avance | Registro del avance real de una obra en una semana, hecho en el panel con fotos; actualiza el programa |
| Evidencia | Foto fija adjunta a una incidencia (problema o solución) o a una captura de avance |
| Equipo de la obra | Usuarios asignados a una obra (`project_members`) |

### 1.5 Referencias
- Plan de Prototipado a Escala (PoC frugal) – Duspine.
- Actividad de arquitectura, alcance y criterios de aceptación – Duspine.
- `02_ARQUITECTURA.md`, `04_BASE_DE_DATOS.md`, `04b_BASE_DE_DATOS_OPERACION.md`, `modulos/*.md`.
- Auditoría del sistema anterior (2026-11-23): código del panel web y de la app móvil anteriores (carpetas de referencia del equipo, fuera del repositorio) y commit `5914715` de este repositorio.

---

## 2. Descripción general

### 2.1 Perspectiva
El panel se construye refactorizando el panel web anterior del proyecto (Next.js + Supabase). Se conserva la base técnica (autenticación, diseño, componentes de UI, conexión a Supabase) y se reemplazan los módulos de negocio por los del prototipo. En las Fases 10–17 se recuperan, adaptadas y renombradas, las funciones operativas del panel anterior (`03_REFACTORIZACION.md` §7).

### 2.2 Actores y permisos

| Actor | Rol en el sistema | Puede |
|---|---|---|
| Gerente | `gerente` | Todo, incluida la administración de obras, equipo, roles y organización |
| Residente | `residente` | Ver tablero, cargar datos, procesar documentos, usar el asistente, ver métricas, registrar y gestionar incidencias, capturar avance |
| Cabo | `cabo` | Ver tablero, obras e incidencias, usar el asistente, **registrar** incidencias en las obras donde es miembro, subir fotos del problema, subir la solución de lo que tenga asignado y comentar |
| Rol personalizado | definido por el gerente | Las capacidades que se le asignen (M11) |

Permisos (se guardan como arreglo de texto en `roles.capabilities`; catálogo en `lib/auth/capabilities.ts`):

| Permiso | Gerente | Residente | Cabo |
|---|---|---|---|
| `obras.ver` | ✔ | ✔ | ✔ |
| `obras.editar` | ✔ | | |
| `datos.cargar` | ✔ | ✔ | |
| `datos.eliminar` | ✔ | | |
| `documentos.procesar` | ✔ | ✔ | |
| `asistente.usar` | ✔ | ✔ | ✔ |
| `metricas.ver` | ✔ | ✔ | |
| `incidencias.registrar` | ✔ | ✔ | ✔ |
| `incidencias.gestionar` | ✔ | ✔ | |
| `incidencias.costos` | ✔ | ✔ | |
| `incidencias.comentar` | ✔ | ✔ | ✔ |
| `avance.capturar` | ✔ | ✔ | |
| `equipo.gestionar` | ✔ | | |
| `roles.gestionar` | ✔ | | |
| `config.editar` | ✔ | | |

### 2.3 Entorno de operación

| Elemento | Requisito |
|---|---|
| Equipo | Laptop con 8 GB de RAM mínimo (16 GB recomendado), 10 GB libres |
| Sistema | Windows 10/11, macOS 13+ o Linux |
| Software | Node.js 20 LTS+ (≥ 20.12 para `process.loadEnvFile`), Ollama, `pg_dump` (cliente de PostgreSQL, para respaldos) |
| Base de datos | Proyecto de Supabase en la nube, plan gratuito, con credenciales en `.env.local` |
| Navegador | Chrome o Edge actuales, resolución mínima 1366×768; en celular, Chrome (Android) o Safari (iOS) actuales desde 375 px de ancho para Incidencias y Avance |
| Red | Requerida para conectarse a Supabase; la IA no usa red externa |

### 2.4 Supuestos y dependencias
- Ollama está instalado y los modelos `qwen3:1.7b` y `qwen3-embedding:0.6b` ya están descargados antes de la demo.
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
| RF-M5-02 | Al preguntar, el sistema genera el embedding de la pregunta y busca los **6 fragmentos más parecidos** (similitud coseno) de la organización, filtrando por obra si se eligió; conserva los que estén a ≤ 0.12 de similitud del mejor y amplía los 2 mejores con el fragmento anterior y el siguiente del mismo documento (fase 19, `modulos/M5_ASISTENTE_IA.md` §3.1). | A |
| RF-M5-03 | Los fragmentos se envían a Ollama (`qwen3:1.7b`) con el prompt de sistema de `modulos/M5_ASISTENTE_IA.md`. El modelo debe responder solo con esa información. | A |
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

> **Prioridad en §3.7–3.12 (operación):** **O** = obligatorio para la operación, **B** = deseable. Ningún requisito de operación puede romper los criterios de §5 (`tests/e2e/demo.spec.ts`).

### 3.7 M7 – Obras y equipo por obra (Fase 11)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M7-01 | La página "Obras" lista las obras con clave, nombre, fase, semáforo (de la regla de M4), incidencias abiertas y tamaño del equipo, con búsqueda y filtros por estado (activas/inactivas) y fase. | O |
| RF-M7-02 | Con `obras.editar` se crea una obra con clave (1–8 `A–Z0–9`, única), nombre, ubicación, fechas, fase y presupuesto de contingencia, validados con zod. | O |
| RF-M7-03 | Se editan todos los datos de la obra excepto la clave. | O |
| RF-M7-04 | Una obra se desactiva y reactiva; las inactivas no aparecen en el tablero, la carga de datos ni el asistente. No se borran obras. | O |
| RF-M7-05 | El detalle de la obra tiene pestañas Resumen, Incidencias, Avance y Equipo. | O |
| RF-M7-06 | El encabezado del detalle muestra contingencia, costo estimado en riesgo (incidencias abiertas), costo real ejercido (cerradas) y disponible. | B |
| RF-M7-07 | Con `equipo.gestionar` se asignan y quitan personas de la obra; no se quita a quien tiene incidencias asignadas abiertas en ella. | O |
| RF-M7-08 | La lista de obras se ve como tarjetas en 375 px. | B |

### 3.8 M8 – Incidencias operativas (Fase 12)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M8-01 | La página "Incidencias" lista las incidencias de todas las obras con folio, fecha, obra, título, prioridad, estado, asignado y origen, con filtros (obra, estado, prioridad, asignado, "Solo mías") guardados en la URL y paginación de 25. | O |
| RF-M8-02 | Con `incidencias.registrar` se registra una incidencia (obra, categoría, prioridad, título, descripción, fecha, ubicación y 0–5 fotos del problema) con `source = 'panel'`; el folio lo asigna la base. | O |
| RF-M8-03 | El formulario de registro funciona en 375 px de ancho sin desplazamiento horizontal, con controles de al menos 44 px de alto. | O |
| RF-M8-04 | El cabo solo registra incidencias en obras donde es miembro del equipo. | O |
| RF-M8-05 | Los estados son Abierta, En revisión, Cerrada y Rechazada, con las transiciones de `modulos/M8_INCIDENCIAS.md` §3.2, validadas en el servidor y en la base. | O |
| RF-M8-06 | Rechazar, devolver a Abierta y reabrir exigen motivo (5–500 caracteres); enviar a revisión exige al menos una foto de solución; cerrar permite capturar el costo real. | O |
| RF-M8-07 | Con `incidencias.gestionar` se asigna o reasigna la incidencia a un miembro del equipo de la obra. | O |
| RF-M8-08 | Con `incidencias.comentar` se agregan comentarios (1–1000 caracteres) que no se editan ni se borran. | O |
| RF-M8-09 | El detalle muestra el historial de la incidencia (creación, estados con motivo, asignaciones, costos, ediciones, fotos y comentarios) con actor y hora. | O |
| RF-M8-10 | Toda incidencia Abierta o En revisión cuenta en "Incidencias abiertas" del tablero, sin importar su origen; Cerrada y Rechazada no cuentan. | O |
| RF-M8-11 | El tablero muestra las 5 incidencias críticas abiertas más recientes con enlace a su detalle. | B |
| RF-M8-12 | Los costos (estimado y real) y sus totales solo los ve y edita quien tiene `incidencias.costos` (desde la Fase 15; antes `incidencias.gestionar`). | O |

### 3.9 M9 – Evidencia con fotos (Fase 13)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M9-01 | Las fotos se guardan en el bucket **privado** `evidencias`, en la carpeta de la organización y la obra, y se muestran con URLs firmadas de 10 minutos. | O |
| RF-M9-02 | Se aceptan JPG, PNG y WEBP; el navegador las comprime a JPG con lado mayor de 1600 px y ≤ 5 MB antes de subirlas. | O |
| RF-M9-03 | La recompresión elimina los metadatos EXIF (incluida la ubicación GPS). | O |
| RF-M9-04 | Una incidencia admite hasta 5 fotos del problema y 5 de la solución. | O |
| RF-M9-05 | La foto se toma con la cámara del celular o se elige de la galería; no hay video, audio ni cámara en vivo. | O |
| RF-M9-06 | Donde se suben fotos se muestra siempre el aviso "No fotografíes rostros ni personas." | O |
| RF-M9-07 | Si el registro de la foto falla después de subirla, el archivo se borra del bucket. | O |
| RF-M9-08 | Las fotos se ven en miniatura y en un visor a tamaño completo con autor y fecha. | B |

### 3.10 M10 – Avance semanal con fotos (Fase 14, función nueva)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M10-01 | Con `avance.capturar` se registra el avance real (0–100) de una obra en una semana de su programa, con nota opcional y **de 1 a 5 fotos**. | O |
| RF-M10-02 | La captura actualiza `project_schedule.actual_progress` de esa obra y semana; la regla de riesgo de M4 la usa sin modificarse. | O |
| RF-M10-03 | Solo se capturan semanas que existen en el programa; no se crean semanas desde el panel. | O |
| RF-M10-04 | Antes de guardar se muestra la desviación y el estado que resultarían; se advierte si el avance baja respecto a la semana anterior o sube más de 15 puntos. | B |
| RF-M10-05 | Cada captura se conserva en el historial (avance anterior, nuevo, autor y fecha); una corrección es una captura nueva. | O |
| RF-M10-06 | El detalle de la obra muestra una galería de fotos de avance agrupada por semana, con avance, autor, nota y fotos. | O |
| RF-M10-07 | El formulario de captura funciona en 375 px. | O |
| RF-M10-08 | Volver a cargar el programa por CSV **no** sobrescribe el avance real de las semanas capturadas en el panel; sí actualiza el avance planeado. El resultado agrega "Se conservaron X semanas capturadas en el panel" cuando X > 0. | O |

### 3.11 M11 – Usuarios, roles y configuración (Fase 15)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M11-01 | Con `equipo.gestionar` se da de alta un usuario (nombre, correo, rol, obras) con contraseña temporal que se muestra una sola vez; debe cambiarla al primer inicio de sesión. | O |
| RF-M11-02 | Se cambia el rol de un usuario y sus obras. | O |
| RF-M11-03 | Se desactiva y reactiva un usuario; uno desactivado no puede iniciar sesión. Nadie puede desactivarse a sí mismo. | O |
| RF-M11-04 | Con `roles.gestionar` se crean, editan y borran roles personalizados con capacidades del catálogo; un rol en uso o del sistema no se borra. | O |
| RF-M11-05 | El rol Gerente siempre conserva `roles.gestionar` y `equipo.gestionar`. | O |
| RF-M11-06 | El editor de roles muestra la vista previa del menú que verá el rol. | B |
| RF-M11-07 | Con `config.editar` se cambia el nombre de la organización. | B |
| RF-M11-08 | Cada usuario edita su nombre, teléfono y contraseña en "Mi perfil". | O |
| RF-M11-09 | El menú lateral se arma desde las capacidades del usuario, también para roles personalizados. | O |

### 3.12 M12 – Tiempo real y notificaciones (Fase 16)

| ID | Requisito | Prioridad |
|---|---|---|
| RF-M12-01 | El tablero, la lista y el detalle de incidencias y el detalle de obra (con la galería de avance) muestran la banda "Hay cambios nuevos · Actualizar" (Supabase Realtime) en ≤ 3 s después de un cambio; el botón recarga la página con los datos nuevos. La campana de notificaciones se actualiza sola. (Decisión de la Fase 17: en modo producción el refresco automático no siempre se aplicaba; `modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md` §2.) | O |
| RF-M12-02 | Se crea una notificación en el panel al asignar una incidencia (para el asignado), al cambiar su estado y al comentarla (para creador, asignado y quienes comentaron), nunca para quien hizo el cambio. | O |
| RF-M12-03 | La campana del encabezado muestra las no leídas; clic marca como leída y abre la incidencia; "Marcar todas como leídas". | O |
| RF-M12-04 | Cada usuario solo recibe y ve sus notificaciones y los cambios de su organización. | O |
| RF-M12-05 | El encabezado indica "En vivo" o "Sin actualización en vivo" según la conexión de Realtime. | B |
| RF-M12-06 | Las notificaciones de más de 90 días se eliminan. | B |

---

## 4. Requisitos no funcionales

| ID | Categoría | Requisito | Cómo se mide |
|---|---|---|---|
| RNF-01 | Rendimiento | El cálculo de la regla de riesgo de 3 obras (`evaluateRisk`) tarda < 200 ms. **No incluye** la consulta a la base; la ida y vuelta a Supabase se registra aparte como `network_roundtrip`, sin meta (`02_ARQUITECTURA.md` §4.5). | `performance.now()` en servidor alrededor de `evaluateRisk`; cada valor mostrado < 200 ms y promedio de 10 ejecuciones < 200 ms |
| RNF-02 | Rendimiento | La búsqueda vectorial de 6 fragmentos tarda < 200 ms **dentro de PostgreSQL** (la consulta de fragmentos vecinos se mide aparte y no cuenta para la meta). **No incluye** la latencia de red; la ida y vuelta de la RPC se registra aparte como `network_roundtrip`, sin meta (`02_ARQUITECTURA.md` §4.5). | `search_ms` devuelto por `match_document_chunks_timed` (medido con `clock_timestamp()`); cada valor mostrado < 200 ms y promedio de 5 preguntas < 200 ms |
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
| RNF-13 | Compatibilidad de hitos | Las funciones de operación no cambian los resultados de los hitos: el Hito 1 cuenta solo incidencias con `source = 'csv'`, el reinicio de datos limpia también lo nuevo y `tests/e2e/demo.spec.ts` pasa al final de cada fase. | `npm run test:e2e` |
| RNF-14 | Usabilidad móvil | Registrar incidencia y capturar avance funcionan en 375 px de ancho sin desplazamiento horizontal. | Playwright con viewport 375×812 |
| RNF-15 | Privacidad | Las fotos están en un bucket privado, sin EXIF y con el aviso de no fotografiar personas. | Prueba de Storage sin sesión y revisión de un archivo descargado |
| RNF-16 | Seguridad | Las reglas de estado, permisos por columna y límites de fotos se validan en la base (triggers) además del servidor. | `npm run test:db` |

---

## 5. Criterios de aceptación de los hitos

| Hito | Se acepta si… |
|---|---|
| 1. Entrada | Tras cargar `programa_obra.csv`, `incidencias.csv` y los 25 documentos, y procesarlos, el resumen muestra **36 de 36 semanas, 50 de 50 incidencias, 25 de 25 documentos listos y 0 errores**. |
| 2. Procesamiento | En el tablero, "Regla de riesgo" muestra **< 200 ms**. En el asistente, **cada** tiempo de "Búsqueda" mostrado es **< 200 ms** (empezando por "¿Por qué se atrasó la obra B?") y el **promedio de 5 preguntas** es **< 200 ms**. "Regla de riesgo" mide solo el cálculo y "Búsqueda" solo la ejecución en PostgreSQL; la latencia de red hacia Supabase se reporta aparte sin meta (`02_ARQUITECTURA.md` §4.5). |
| 3. Salida | En el tablero, **la obra B aparece en rojo y A y C en verde**. La respuesta a "¿Por qué se atrasó la obra B?" menciona al menos una causa real del dataset y lista como fuente al menos un documento de la obra B con su página. |

### 5.1 Criterios de aceptación de la operación

| Área | Se acepta si… |
|---|---|
| Incidencias en el tablero | El cabo registra desde 375 px una incidencia en B; el tablero abierto muestra "Hay cambios nuevos" en ≤ 3 s y al actualizar "Incidencias abiertas" de B sube en 1; al cerrarla o rechazarla baja en 1. El Hito 1 sigue en 50/50. |
| Avance en la regla | Una captura de avance con fotos cambia la semana de corte y el semáforo de la obra con la misma regla de M4. El Hito 1 sigue en 36/36. |
| Flujo de incidencias | Asignar → foto de solución → En revisión → Cerrada, con historial y notificaciones a los participantes. |
| Permisos | Cada rol ve y hace solo lo de §2.2; un rol personalizado cambia el menú. |
| Regresión | `demo.spec.ts` pasa al final de cada fase. |

---

## 6. Trazabilidad

| Hito | Requisitos |
|---|---|
| 1 | RF-M2-01 a RF-M2-11, RF-M3-01 a RF-M3-06 |
| 2 | RF-M4-05, RF-M5-05, RF-M6-01 a RF-M6-03, RNF-01, RNF-02 |
| 3 | RF-M4-01 a RF-M4-04, RF-M5-01 a RF-M5-04 |
| Costo $0 | RNF-04, RF-M6-04 |
| Operación: incidencias en el tablero | RF-M8-02 a RF-M8-04, RF-M8-10, RF-M12-01, RNF-13, RNF-14 |
| Operación: avance en la regla | RF-M10-01 a RF-M10-03, RF-M10-06, RNF-13 |
| Operación: evidencia | RF-M9-01 a RF-M9-07, RNF-15 |
| Operación: administración | RF-M7-01 a RF-M7-07, RF-M11-01 a RF-M11-09 |
| Operación: tiempo real | RF-M12-01 a RF-M12-04 |

| Fase | Módulo | Requisitos |
|---|---|---|
| 10 | Base de datos y permisos (`04b_BASE_DE_DATOS_OPERACION.md`) | RNF-13, RNF-16 |
| 11 | M7 | RF-M7-* |
| 12 | M8 | RF-M8-* |
| 13 | M9 | RF-M9-* |
| 14 | M10 | RF-M10-* |
| 15 | M11 | RF-M11-* |
| 16 | M12 | RF-M12-* |
| 17 | Regresión y documentación | §5 y §5.1 |
