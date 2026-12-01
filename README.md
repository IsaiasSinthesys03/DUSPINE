# Duspine – panel web

Duspine es una plataforma para constructoras en México. Este repositorio contiene el **panel web administrativo** (prototipo PoC): carga de datos de obra, procesamiento de documentos, semáforo de riesgo por obra, asistente que responde citando documento y página, y métricas de tiempo y costo.

- Next.js 16 en `http://localhost:3000`.
- IA local con Ollama en `http://localhost:11434`: `qwen3:1.7b` (chat) y `qwen3-embedding:0.6b` (embeddings de 1024 dimensiones). Costo $0.00 MXN: no se usan APIs de IA de pago.
- Base de datos (PostgreSQL + pgvector), Auth y Storage en un proyecto de Supabase en la nube (plan gratuito). La demo necesita internet solo para Supabase.
- Todos los datos de la demo son sintéticos.

La especificación completa está en [`docs/`](docs/README.md). La lista para el día de la presentación está en [`docs/CHECKLIST_DEMO.md`](docs/CHECKLIST_DEMO.md).

## 1. Requisitos

| Herramienta | Versión | Verificación |
|---|---|---|
| Node.js | 20.12 o mayor (probado con 24.8) | `node -v` |
| Ollama | probado con 0.40.17 | `ollama --version` |
| Cliente de PostgreSQL (para `pg_dump` de `db:backup`) | 15 o mayor | `pg_dump --version` |
| Microsoft Edge (lo usa Playwright, canal `msedge`) | cualquiera reciente | — |
| Proyecto de Supabase en el plan gratuito | — | el panel de Supabase muestra el proyecto activo |
| RAM libre | ≥ 4 GB para los dos modelos | — |

## 2. Instalación desde cero

1. **Clonar e instalar dependencias**

   ```bash
   git clone https://github.com/IsaiasSinthesys03/DUSPINE.git duspine_web
   cd duspine_web
   npm install
   ```

2. **Ollama y modelos** (instalar Ollama desde ollama.com; en Windows corre como servicio)

   ```bash
   ollama pull qwen3:1.7b
   ollama pull qwen3-embedding:0.6b
   ollama list            # deben aparecer los dos
   ```

   Si Ollama no corre como servicio: `ollama serve`. El modelo alterno `qwen3:4b-instruct-2507-q4_K_M` es opcional ([`docs/06_PRUEBAS_Y_HITOS.md`](docs/06_PRUEBAS_Y_HITOS.md) §4.1).

3. **Supabase** (panel web del proyecto)
   - Authentication → URL Configuration: Site URL `http://localhost:3000`.
   - Authentication → Providers → Email: "Confirm email" desactivado.

4. **Variables de entorno**: copiar `.env.example` a `.env.local` y llenar los valores. `.env.local` no se versiona y nunca se comparte.

   | Variable | De dónde sale |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clave publicable (`sb_publishable_…`) |
   | `SUPABASE_SERVICE_ROLE_KEY` | clave secreta (`sb_secret_…`); solo se usa en el servidor |
   | `DATABASE_URL` | Project Settings → Database → cadena de conexión (pooler, modo sesión) |
   | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID` | token personal y ref del proyecto (solo para `gen-types`) |
   | `OLLAMA_BASE_URL` | `http://localhost:11434` |
   | `OLLAMA_CHAT_MODEL` | `qwen3:1.7b` |
   | `OLLAMA_EMBED_MODEL` | `qwen3-embedding:0.6b` |
   | `ASSISTANT_TIMEOUT_MS` | `90000` (después se usa la respuesta de respaldo) |
   | `RISK_THRESHOLD` | `10` (puntos de desviación para marcar una obra en riesgo) |

5. **Base de datos**

   ```bash
   npm run db:migrate     # aplica supabase/migrations/ (tablas, RLS, pgvector, funciones)
   npm run db:seed        # organización, roles, 3 usuarios y 3 obras (idempotente)
   ```

6. **Verificar**

   ```bash
   npm run test           # pruebas unitarias
   npm run test:db        # RLS y permisos contra la base
   npm run check:name     # 0 apariciones del nombre anterior
   ```

> El plan gratuito de Supabase pausa el proyecto tras 7 días sin actividad: reactivarlo desde el panel antes de trabajar.

## 3. Arranque

La demo se presenta en **modo producción** (sin recompilaciones ni recargas en caliente):

```bash
npm run build          # una vez, después de cada cambio de código
npm start              # http://localhost:3000
```

Para desarrollar: `npm run dev` (compila cada ruta en su primera visita y recarga las pestañas abiertas).

| Correo | Rol | Ve |
|---|---|---|
| `gerente@duspine.test` | Gerente | todo, incluidos equipo, roles y configuración |
| `residente@duspine.test` | Residente | carga datos, procesa documentos, gestiona incidencias (con costos), captura avance, pregunta y ve métricas |
| `cabo@duspine.test` | Cabo | tablero, obras e incidencias de sus obras; registra y comenta incidencias; asistente |

Contraseña de los tres: `Duspine2026!` (usuarios de prueba creados por `db:seed`).
### Menú, roles y permisos

El menú lateral se arma con las capacidades del rol (`src/lib/auth/capabilities.ts`); un rol personalizado creado en Configuración cambia el menú y los permisos reales (la base los valida con RLS y triggers).

| Menú | Se ve con | Gerente | Residente | Cabo |
|---|---|:-:|:-:|:-:|
| Tablero, Obras, Incidencias | `obras.ver` | ✔ | ✔ | ✔ (solo sus obras) |
| Avance | `avance.capturar` | ✔ | ✔ | — |
| Carga de datos | `datos.cargar` | ✔ | ✔ | — |
| Documentos | `documentos.procesar` | ✔ | ✔ | — |
| Asistente IA | `asistente.usar` | ✔ | ✔ | ✔ |
| Métricas | `metricas.ver` | ✔ | ✔ | — |
| Equipo | `equipo.gestionar` | ✔ | — | — |
| Configuración | `roles.gestionar` o `config.editar` | ✔ | — | — |

Otras capacidades sin menú propio: `obras.editar` (gerente), `incidencias.registrar` y `incidencias.comentar` (los tres), `incidencias.gestionar` e `incidencias.costos` (gerente y residente), `datos.eliminar` (gerente). Todos tienen la campana de notificaciones y "Mi perfil".

La insignia del encabezado indica el estado de Ollama: "IA local activa", "Falta modelo" u "Ollama apagado".

## 4. Guion de la demostración (≈ 5 minutos)

Preparación: [`docs/CHECKLIST_DEMO.md`](docs/CHECKLIST_DEMO.md). Detalle y criterios: [`docs/06_PRUEBAS_Y_HITOS.md`](docs/06_PRUEBAS_Y_HITOS.md).

| Min | Acción | Qué se dice | Hito |
|---|---|---|---|
| 0:00 | Mostrar Ollama corriendo (`ollama ps`) | "La IA corre local con Ollama; internet solo se usa para la base en Supabase. Costo $0." | Costo $0 |
| 0:30 | Iniciar sesión como gerente | "Tres roles: gerente, residente y cabo." | — |
| 1:00 | Carga de datos: `programa_obra.csv`, `incidencias.csv` y los 25 documentos de `data/demo/documentos/` | "El sistema valida cada fila y dice cuántas cargó." | 1 |
| 2:00 | Documentos → "Procesar documentos pendientes" | "Cada documento se divide en fragmentos y se convierte en vectores con un modelo local." | 1 |
| 2:45 | Volver a Carga de datos: "✔ Cumple" | "36 de 36, 50 de 50, 25 de 25, 0 errores." | 1 ✔ |
| 3:00 | Tablero | "La obra B va 21 puntos abajo del plan: rojo. La regla tardó X ms; la red a la nube se mide aparte." | 2 ✔ y 3 ✔ |
| 3:45 | Asistente: "¿Por qué se atrasó la obra B?" | "La búsqueda tardó X ms dentro de la base; la respuesta cita la bitácora y la página." | 2 ✔ y 3 ✔ |
| 4:30 | Métricas | "Regla y búsqueda promedian menos de 200 ms; la red hacia Supabase va aparte, sin meta. Costo $0.00." | 2 ✔ |

Si el modelo tarda más de 90 s, el asistente muestra la respuesta de respaldo (`data/demo/respaldo_respuestas.json`) con su insignia: es el mecanismo previsto.

## 5. Comandos

```bash
npm run build          # compilación de producción
npm start              # panel en modo producción en http://localhost:3000 (así se presenta la demo)
npm run dev            # panel en modo desarrollo
npm run lint           # ESLint
npx tsc --noEmit       # tipos
npm run test           # Vitest (agrega -- --coverage para cobertura)
npm run test:db        # pruebas de RLS contra la base
npm run test:e2e       # Playwright: datos → lectura → demo (deja la demo cargada)
npm run check:name     # verificación de nombre del proyecto
npm run db:migrate     # aplica migraciones de supabase/migrations/
npm run db:seed        # datos semilla
npm run db:backup      # respaldo en backups/ (no se versiona)
npm run gen-types      # regenera src/types/supabase.ts
```

Notas de `test:e2e`:
- **Corre contra producción**: Playwright ejecuta `npm run build && npm run start` (o reutiliza el servidor que ya esté en el puerto 3000). Con `E2E_SERVER=dev` usa `npm run dev`; `calentar.spec.ts` compila antes todas las rutas para ese caso.
- **Reinicia la base**: `carga.spec.ts`, `documentos.spec.ts` y `demo.spec.ts` usan "Reiniciar datos de demostración". Al final queda la demo completa (36/36, 50/50, 25 listos) y `ai_usage_logs` solo con los registros de `demo.spec.ts`.
- Las preguntas con el modelo de `asistente.spec.ts` corren solo con `OLLAMA_E2E=1`; la prueba del respaldo, con `FALLBACK_E2E=1` y un `OLLAMA_CHAT_MODEL` inexistente.
- Un archivo suelto sin dependencias: `npx playwright test tests/e2e/tablero.spec.ts --no-deps`.
