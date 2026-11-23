# CLAUDE.md – Duspine (panel web, prototipo PoC)

> Este archivo va en la raíz de `duspine_web/`. Léelo completo al empezar cada sesión. La especificación detallada está en `docs/`.

## 1. Qué es Duspine

Duspine es una plataforma SaaS para constructoras en México. Tiene una app móvil para reportar incidencias en obra y un **panel web administrativo** para la gerencia. Su capa de IA:

1. Lee los documentos de cada obra (bitácoras, reportes semanales, contratos).
2. Responde preguntas **citando el documento y la página** de donde sale la respuesta.
3. Compara el avance real contra el planeado y marca las obras en riesgo.
4. Redacta reportes de avance (fuera del alcance de este prototipo).

El cliente ancla y fuente de datos de referencia es la constructora **CICSA**. En el prototipo **no se usan datos reales de CICSA**: todo es sintético.

## 2. Qué estamos construyendo ahora

El **prototipo frugal (PoC)** del panel web, para demostrar en clase 3 hitos:

| Hito | Qué demuestra | Condición binaria |
|---|---|---|
| 1. Entrada | Carga de datos estructurados y documentos | 50/50 incidencias, 36/36 semanas, 25/25 documentos, 0 errores |
| 2. Procesamiento | La lógica corre rápido en local | Regla de riesgo < 200 ms y búsqueda de fragmentos < 200 ms, medidas y mostradas en pantalla |
| 3. Salida | La interfaz reacciona | Obra B en rojo, A y C en verde; el chat responde citando documento y página reales |

Restricciones **no negociables**:

- **Costo $0.00 MXN.** Prohibido usar APIs de IA de pago o capas gratuitas en la nube (OpenAI, Anthropic, Gemini, Hugging Face Inference, etc.).
- **IA local, base en la nube gratuita:** Next.js en `localhost:3000` y Ollama en `localhost:11434`. La base de datos, Auth y Storage están en un proyecto de **Supabase en la nube (plan gratuito)**. La demo necesita internet solo para Supabase; ningún dato se envía a APIs de IA.
- **Credenciales:** viven en `.env.local` (no se versiona). Nunca se piden ni se pegan en el chat; los scripts las leen de ese archivo.
- **Solo el panel web.** No tocar ni crear la app móvil.

## 3. Regla de nombre (muy importante)

El proyecto se llamaba antes de otra forma. **El nombre anterior no puede aparecer en ningún archivo, texto, comentario, variable, título, metadato, nombre de paquete ni commit.** Todo se llama **Duspine**. La lista exacta de lugares a corregir está en `docs/03_REFACTORIZACION.md`. Antes de cada commit ejecuta:

```bash
npm run check:name   # debe imprimir 0 coincidencias
```

## 4. Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript estricto |
| UI | Tailwind CSS v4, shadcn/ui (Radix), lucide-react, sonner (toasts), recharts |
| Formularios y validación | react-hook-form + zod |
| Datos | Supabase en la nube, plan gratuito (PostgreSQL + pgvector), `@supabase/ssr`, `@supabase/supabase-js`; migraciones con `pg` (`scripts/db-migrate.mjs`), sin Supabase CLI ni Docker |
| IA | Ollama local: `qwen3:1.7b` (chat, con `think: false`), `qwen3-embedding:0.6b` (embeddings, 1024 dimensiones) |
| Lectura de archivos | `unpdf` (PDF), `papaparse` (CSV) |
| Pruebas | Vitest (unitarias), Playwright (flujo de la demo) |

## 5. Comandos

```bash
npm run db:migrate          # aplica las migraciones pendientes de supabase/migrations/ (usa DATABASE_URL)
npm run db:seed             # organización, roles, 3 usuarios y 3 obras (idempotente)
npm run db:backup           # pg_dump a backups/AAAA-MM-DD_HHmm.sql
npm run gen-types           # regenera src/types/supabase.ts desde la base en la nube
npm run dev                 # panel en http://localhost:3000
npm run test                # Vitest
npm run test:e2e            # Playwright (flujo de la demo)
npm run test:db             # pruebas de RLS y permisos contra la base
npm run check:name          # verifica que no exista el nombre anterior
ollama serve                # servidor de modelos (si no corre como servicio)
ollama pull qwen3:1.7b
ollama pull qwen3-embedding:0.6b
```

Usuarios semilla (contraseña `Duspine2026!` para los tres):

| Correo | Rol |
|---|---|
| gerente@duspine.test | Gerente (todos los permisos) |
| residente@duspine.test | Residente (carga datos y pregunta) |
| cabo@duspine.test | Cabo (solo consulta) |

## 6. Mapa del código (estado objetivo)

```text
src/
├── app/
│   ├── login/                      # acceso
│   ├── dashboard/
│   │   ├── page.tsx                # Tablero de obras con semáforo (M4)
│   │   ├── carga/page.tsx          # Carga de datos (M2)
│   │   ├── documentos/page.tsx     # Documentos y su procesamiento (M3)
│   │   ├── asistente/page.tsx      # Chat con citas (M5)
│   │   ├── metricas/page.tsx       # Tiempos y bitácora de uso (M6)
│   │   └── obras/[id]/page.tsx     # Detalle de obra: curva planeado vs real + incidencias
│   └── api/                        # solo si un Server Action no alcanza (p. ej. streaming del chat)
├── features/                       # lógica por módulo
│   ├── obras/        (queries.ts: lista y detalle de obras)
│   ├── carga/        (parsers, validaciones zod, acciones)
│   ├── documentos/   (extracción, fragmentación, embeddings)
│   ├── riesgo/       (regla de riesgo, pura y testeable)
│   ├── asistente/    (búsqueda, prompt, respuesta, respaldo JSON)
│   └── metricas/     (medición de tiempos, registro de uso)
├── lib/
│   ├── supabase/     (server.ts, client.ts, admin.ts con 'server-only')
│   ├── auth/         (permissions.ts: getCurrentUserContext, hasPermission, requirePermission)
│   ├── ollama.ts     (cliente HTTP a localhost:11434)
│   └── timing.ts     (medición con performance.now())
├── components/
│   ├── ui/           # shadcn, se conserva
│   └── layout/       # sidebar, header, breadcrumb, no-permission
└── types/supabase.ts # generado, no editar a mano
```

## 7. Convenciones

- **Idioma:** toda la interfaz, mensajes de error y comentarios en **español de México**. Nombres de variables y funciones en inglés (`evaluateRisk`, `parseIncidentsCsv`).
- **Datos:** el acceso a la base va en Server Components o Server Actions con el cliente de `lib/supabase/server.ts`. El cliente `admin` (service role) solo se usa en código de servidor (procesamiento de documentos, reinicio de datos y `scripts/seed.mjs`); nunca se importa en un componente de cliente.
- **Migraciones:** cada cambio de esquema es un archivo nuevo en `supabase/migrations/` aplicado con `npm run db:migrate`. Antes de una migración que altere datos, `npm run db:backup`.
- **Seguridad:** toda tabla nueva tiene `organization_id` y RLS activada. Nunca desactives RLS para "que funcione".
- **Validación:** todo dato que entra (CSV, formularios, preguntas) se valida con zod antes de tocar la base.
- **Lógica pura y testeable:** la regla de riesgo, los parsers de CSV y el fragmentador de texto son funciones puras en `features/*` con pruebas en Vitest.
- **Sin adjetivos en la UI:** los mensajes dicen números ("Se cargaron 50 de 50 incidencias") en lugar de "¡Carga exitosa!".
- **Commits:** en español, formato `tipo(módulo): descripción` (p. ej. `feat(carga): validar programa de obra`).
- **No inventes datos de negocio.** Si algo no está en `docs/`, pregunta antes de decidir.

## 8. Cómo trabajar

1. Lee el documento del módulo en `docs/modulos/` antes de escribir código.
2. Implementa en el orden de `docs/07_PROMPTS_CLAUDE_CODE.md`.
3. Al terminar cada módulo, ejecuta sus pruebas y los criterios de aceptación del documento, y reporta cuáles pasan.
4. Si un requisito es ambiguo o contradice otro documento, **detente y pregunta**. Orden de prioridad: `01_SRS.md` > documento del módulo > `02_ARQUITECTURA.md` > este archivo.

## 9. Operación (Fases 10–17)

Después de los hitos se recuperan las funciones operativas del panel anterior (M7–M12, `01_SRS.md` §3.7–3.12; esquema en `docs/04b_BASE_DE_DATOS_OPERACION.md`). Reglas que no se rompen:

- **Los 3 hitos siguen pasando.** `tests/e2e/demo.spec.ts` debe pasar al final de cada fase. No se modifica `evaluateRisk`, `match_document_chunks_timed` ni el formato de los CSV de `data/demo/`.
- **El Hito 1 cuenta solo `source = 'csv'`.** Las incidencias registradas en el panel (`source = 'panel'`) cuentan en el tablero de riesgo, pero no en "50 de 50". Desde el panel nunca se crean filas de `project_schedule` (solo se actualiza `actual_progress` mediante capturas de avance), así que "36 de 36" no cambia.
- **El reinicio de datos limpia lo nuevo.** "Reiniciar datos de demostración" borra también `progress_captures`, `progress_photos`, `notifications`, `incident_events`, `incident_comments`, `incident_photos` y la carpeta de la organización en el bucket `evidencias`. Conserva obras, usuarios, roles y `project_members`.
- **El avance capturado alimenta la regla sin cambiarla:** el trigger de `progress_captures` actualiza `project_schedule.actual_progress`.
- **Fotos:** solo fotos fijas en el bucket privado `evidencias`, URLs firmadas, sin EXIF, con el aviso "No fotografíes rostros ni personas." visible al subir. Sin video, audio, cámara en vivo ni monitoreo.
- **Celular:** registrar incidencia y capturar avance funcionan en 375 px de ancho. No hay app móvil.
- **Reutilización:** el código viejo se lee con `git show 5914715:<ruta>` y se reescribe con el nombre nuevo de `docs/03_REFACTORIZACION.md` §7.2. Siguen prohibidos en `src/`: `subscription_status`, `whatsapp`, `geoapify`, `stripe`, `public_token`, `panic`.
- **Reglas en la base:** transiciones de estado, columnas que solo cambia quien gestiona y límites de fotos se validan con triggers (además del servidor). No se desactivan para "que funcione".
- **E2E de operación:** usan datos temporales (obras `Z8`/`Z9`, usuarios `e2e+…@duspine.test`) o dejan lo creado en un estado que no cuenta en el tablero; corren antes de `demo.spec.ts`.
