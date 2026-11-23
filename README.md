# Duspine – panel web

Duspine es una plataforma para constructoras en México. Este repositorio contiene el **panel web administrativo** (prototipo PoC): carga de datos de obra, procesamiento de documentos, semáforo de riesgo por obra y un asistente que responde citando documento y página.

- Next.js 16 en `http://localhost:3000`.
- IA local con Ollama en `http://localhost:11434` (`qwen3:4b` y `qwen3-embedding:0.6b`). Costo $0.00 MXN: no se usan APIs de IA de pago.
- Base de datos, Auth y Storage en un proyecto de Supabase en la nube (plan gratuito).
- Todos los datos de la demo son sintéticos.

La especificación completa está en [`docs/`](docs/README.md).

## Requisitos

| Herramienta | Verificación |
|---|---|
| Node.js 20 LTS (≥ 20.12) | `node -v` |
| Ollama | `ollama --version` |
| Cliente de PostgreSQL (para `pg_dump`) | `pg_dump --version` |
| Proyecto de Supabase (plan gratuito) | el panel muestra el proyecto |

## Arranque

| Paso | Comando o acción | Verificación |
|---|---|---|
| 1 | `ollama pull qwen3:4b` (o `qwen3:1.7b` en equipos de 8 GB) | `ollama list` lo muestra |
| 2 | `ollama pull qwen3-embedding:0.6b` | `ollama list` lo muestra |
| 3 | En el panel de Supabase → Authentication: Site URL `http://localhost:3000` y "Confirm email" desactivado | — |
| 4 | Copiar `.env.example` a `.env.local` y llenar los valores | — |
| 5 | `npm install` | sin errores |
| 6 | `npm run db:migrate` y `npm run db:seed` | imprime migraciones aplicadas y usuarios creados |
| 7 | `npm run dev` y entrar como `gerente@duspine.test` | se ve el tablero |

> El plan gratuito de Supabase pausa el proyecto tras 7 días sin actividad: reactivarlo desde el panel antes de trabajar.

## Comandos

```bash
npm run dev          # panel en http://localhost:3000
npm run build        # compilación de producción
npm run lint         # ESLint
npm run test         # Vitest
npm run test:e2e     # Playwright
npm run test:db      # pruebas de RLS contra la base
npm run check:name   # verificación de nombre del proyecto
npm run db:migrate   # aplica migraciones de supabase/migrations/
npm run db:seed      # datos semilla
npm run db:backup    # respaldo en backups/
npm run gen-types    # regenera src/types/supabase.ts
```
