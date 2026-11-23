# Duspine – Documentación para construir el prototipo con Claude Code

Esta carpeta contiene todo lo que Claude Code necesita para construir el **panel web administrativo de Duspine** en su versión de **prototipo (PoC frugal)**: el que se presenta en clase para cumplir los 3 hitos del *Plan de Prototipado a Escala*.

El panel nuevo (`duspine_web`) nace de refactorizar el panel web anterior del proyecto. La aplicación y la IA corren en una laptop; la base de datos está en un proyecto de Supabase en la nube (plan gratuito). Costo $0.00 MXN.

## Qué hay en cada archivo

| Archivo | Para qué sirve | Quién lo lee |
|---|---|---|
| `CLAUDE.md` | Contexto permanente del proyecto: qué es Duspine, reglas, comandos y mapa del código. **Se copia a la raíz de `duspine_web`.** | Claude Code, en cada sesión |
| `01_SRS.md` | Especificación de requisitos: alcance, actores, requisitos funcionales (RF) y no funcionales (RNF), criterios de aceptación | Equipo y Claude Code |
| `02_ARQUITECTURA.md` | Stack, estructura de carpetas, flujo de datos, integración con Ollama, decisiones técnicas | Claude Code |
| `03_REFACTORIZACION.md` | Inventario archivo por archivo del panel anterior: qué se conserva, qué se renombra y qué se elimina | Claude Code (fase 1) |
| `04_BASE_DE_DATOS.md` | Modelo de datos completo, migración SQL, seguridad por fila (RLS), funciones y datos semilla | Claude Code (fase 2) |
| `04b_BASE_DE_DATOS_OPERACION.md` | Esquema de la operación: tablas, triggers, RLS, bucket `evidencias`, Realtime y capacidades nuevas | Claude Code (fase 10) |
| `modulos/M1_...` a `modulos/M6_...` | Especificación detallada de cada módulo: pantallas, funciones, validaciones, errores y pruebas | Claude Code (fases 3 a 8) |
| `modulos/M7_...` a `modulos/M12_...` | Módulos de operación: obras y equipo, incidencias, fotos, avance semanal, usuarios y roles, tiempo real | Claude Code (fases 11 a 16) |
| `05_DATASET_PRUEBA.md` | Especificación exacta de los datos sintéticos: 3 obras, 2 CSV y 25 documentos | Equipo |
| `06_PRUEBAS_Y_HITOS.md` | Cómo se comprueba cada hito, pruebas automáticas y guion de la demostración | Equipo y Claude Code |
| `07_PROMPTS_CLAUDE_CODE.md` | Los prompts, en orden, que se le dan a Claude Code fase por fase | Equipo |
| `CHECKLIST_DEMO.md` | Lista corta para el día de la presentación: qué abrir, reinicio, calentamiento y qué hacer si algo falla | Equipo |

## Cómo usar esta documentación

1. Copiar la carpeta del panel web anterior a una carpeta nueva llamada `duspine_web` **sin la carpeta `.git`** (historial nuevo).
2. Copiar esta carpeta `duspine_docs` **dentro** de `duspine_web` como `duspine_web/docs/`.
3. Copiar `CLAUDE.md` a la raíz de `duspine_web`.
4. Abrir Claude Code en `duspine_web`.
5. Darle los prompts de `07_PROMPTS_CLAUDE_CODE.md` **uno por uno**, revisando el resultado de cada fase antes de pasar a la siguiente.

## Orden de construcción

| Fase | Qué se construye | Documento principal | Hito |
|---|---|---|---|
| 0 | Preparar el entorno (Node, Ollama, proyecto de Supabase en la nube) | `02_ARQUITECTURA.md` §7 | — |
| 1 | Refactorización: renombrar, limpiar y dejar arrancando | `03_REFACTORIZACION.md` | — |
| 2 | Base de datos en Supabase (nube): migración, datos semilla y respaldos | `04_BASE_DE_DATOS.md` | — |
| 3 | Acceso y navegación del panel | `modulos/M1_ACCESO_Y_NAVEGACION.md` | — |
| 4 | Carga de datos (CSV + documentos) | `modulos/M2_CARGA_DE_DATOS.md` | Hito 1 |
| 5 | Procesamiento de documentos (fragmentos y embeddings) | `modulos/M3_PROCESAMIENTO_DOCUMENTOS.md` | Hito 1 |
| 6 | Regla de riesgo y tablero de obras | `modulos/M4_TABLERO_Y_RIESGO.md` | Hitos 2 y 3 |
| 7 | Asistente IA (preguntas con cita) | `modulos/M5_ASISTENTE_IA.md` | Hitos 2 y 3 |
| 8 | Medición de tiempos y bitácora de uso | `modulos/M6_METRICAS.md` | Hito 2 |
| 9 | Pruebas finales y ensayo de la demostración | `06_PRUEBAS_Y_HITOS.md` | Los 3 |
| 10 | Base de datos y permisos de operación | `04b_BASE_DE_DATOS_OPERACION.md` | Operación |
| 11 | Obras y equipo por obra | `modulos/M7_OBRAS_Y_EQUIPO.md` | Operación |
| 12 | Incidencias operativas | `modulos/M8_INCIDENCIAS.md` | Operación |
| 13 | Evidencia con fotos | `modulos/M9_EVIDENCIA_FOTOS.md` | Operación |
| 14 | Avance semanal con fotos (nuevo) | `modulos/M10_AVANCE_SEMANAL.md` | Operación |
| 15 | Usuarios, roles y configuración | `modulos/M11_USUARIOS_ROLES_CONFIG.md` | Operación |
| 16 | Tiempo real y notificaciones | `modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md` | Operación |
| 17 | Regresión de operación y documentación | `01_SRS.md` §5.1 | Todos |

## Decisiones tomadas (resumen)

- **Stack:** Next.js 16 (App Router) + TypeScript + Tailwind v4 + shadcn/ui + Supabase en la nube, plan gratuito (PostgreSQL + pgvector). Sin Docker ni Supabase CLI: las migraciones se aplican con `pg` (`npm run db:migrate`).
- **IA local con Ollama:** `qwen3:1.7b` responde con `think: false` (alterno: `qwen3:4b-instruct-2507-q4_K_M`, más lento); `qwen3-embedding:0.6b` genera los embeddings (alternativa: `bge-m3`). Ambos modelos de embeddings producen vectores de **1024 dimensiones**.
- **Sin APIs de IA de pago ni capas gratuitas de IA en la nube.** Los modelos corren en `localhost` con Ollama; solo la base de datos está en la nube.
- **Sin app móvil en el prototipo.** Solo el panel web.
- **Lectura de PDF en Node (`unpdf`)** en lugar de un script de Python, para tener un solo entorno de ejecución.

> **Ajuste pendiente en el reporte del prototipo:** el *Plan de Prototipado a Escala* dice que se reutiliza el panel existente y que los PDF se leen con `pypdf` (Python). Con estas decisiones, conviene actualizar dos frases: "refactorizamos el panel web anterior para crear el panel de Duspine" y "lectura de PDF: unpdf (Node.js), licencia MIT". Si el plan dice que la demo es sin internet, cambiarlo por "la demo usa internet solo para la base de datos (plan gratuito de Supabase en la nube); la IA corre local con Ollama y ningún dato se envía a APIs de IA". Si el plan dice que los tiempos de < 200 ms incluyen la red, aclarar que miden la lógica (regla y búsqueda en PostgreSQL) y que la red se reporta aparte (`02_ARQUITECTURA.md` §4.5).
