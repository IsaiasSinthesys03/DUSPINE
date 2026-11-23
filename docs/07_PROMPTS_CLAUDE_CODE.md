# 07 – Prompts para Claude Code (en orden)

Cómo usarlos:
- Dar **un prompt por fase**, en este orden. No pasar a la siguiente hasta que la fase cumpla sus criterios.
- Al empezar cada fase nueva, conviene abrir una conversación limpia en Claude Code (el contexto del proyecto se carga solo desde `CLAUDE.md`).
- Si Claude Code propone algo distinto a lo documentado, pedirle que justifique y que actualice el documento correspondiente si se acepta.
- Hacer commit al final de cada fase.

---

## Fase 0 – Reconocimiento (sin cambios)

```text
Lee CLAUDE.md y todos los archivos de docs/ (README, 01 a 07 y modulos/).
No modifiques nada todavía.
Después:
1. Resume en 10 viñetas qué vamos a construir y cuáles son los 3 hitos.
2. Revisa el código actual en src/ y supabase/ y dime qué diferencias encuentras contra docs/03_REFACTORIZACION.md (archivos que el inventario no menciona o que no existen).
3. Lista cualquier contradicción o ambigüedad entre los documentos.
4. Verifica las versiones instaladas: node -v, npm -v, pg_dump --version, ollama list. Reporta lo que falte.
```

## Fase 1 – Refactorización

```text
Ejecuta la refactorización descrita en docs/03_REFACTORIZACION.md.
Reglas:
- Sigue el inventario archivo por archivo (C, R, E). Antes de eliminar, confirma con git grep que ningún archivo conservado lo importa; si alguno lo importa, ajusta ese import.
- Renombra todo a Duspine. Crea scripts/check-name.mjs exactamente como dice §5 y agrega el script "check:name".
- Edita package.json (nombre, dependencias de §4, scripts de §3.1).
- Simplifica src/proxy.ts (sin Subscription Gate, rutas públicas de §3.5).
- Agrega import 'server-only' a src/lib/supabase/admin.ts y pon site_url = "http://localhost:3000" en supabase/config.toml.
- Ajusta .gitignore (.env* con !.env.example, backups/, node_modules) y crea .env.example sin valores.
- Deja src/app/dashboard/page.tsx como tablero vacío con el texto indicado.
- Todavía NO crees la migración ni los módulos M2–M6.
Al terminar ejecuta: npm install, npm run lint, npx tsc --noEmit, npm run build, npm run check:name, y los git grep de §6. Muéstrame los resultados y la lista de archivos eliminados, renombrados y modificados.
```

## Fase 2 – Base de datos

```text
Implementa docs/04_BASE_DE_DATOS.md contra el proyecto de Supabase en la nube (credenciales en .env.local; no me las pidas en el chat):
1. Crea scripts/db-migrate.mjs, scripts/db-backup.mjs, scripts/seed.mjs y scripts/gen-types.mjs según docs/02_ARQUITECTURA.md §6.1, con sus scripts en package.json.
2. Crea supabase/migrations/20261123000000_duspine_base.sql con el SQL de §3 (puedes corregir errores de sintaxis, pero no cambies nombres de tablas, columnas, permisos ni políticas sin preguntarme).
3. Ejecuta npm run db:migrate, npm run db:seed (dos veces, para probar que es idempotente) y npm run gen-types.
4. Crea tests/db/rls.test.ts con las 4 pruebas de §5 (limpiando lo que cree) y agrégalo como "test:db".
5. Mide la latencia a Supabase: 10 consultas simples desde el servidor y reporta mínimo, promedio y máximo en ms.
6. Verifica: inicias sesión como gerente@duspine.test y ves el layout con el menú nuevo.
Muéstrame la salida de db:migrate, db:seed, test:db y la medición de latencia.
```

## Fase 3 – M1 Acceso y navegación

```text
Implementa docs/modulos/M1_ACCESO_Y_NAVEGACION.md completo:
- getCurrentUserContext, hasPermission, requirePermission, requirePagePermission y PermissionError en src/lib/auth/permissions.ts.
- Login con zod, cuentas demo visibles solo en desarrollo.
- Layout del dashboard con el menú nuevo filtrado por permisos, header con breadcrumb y el indicador de estado de Ollama.
- Componente NoPermission.
- Páginas vacías (con su encabezado y requirePagePermission) para carga, documentos, asistente y metricas.
- Lib src/lib/ollama.ts con ollamaEmbed, ollamaChat y los errores tipados de docs/02_ARQUITECTURA.md §5.
Configura Vitest y Playwright. Escribe las pruebas de §7. Verifica los criterios de §6 y dime cuáles pasan.
```

## Fase 4 – M2 Carga de datos

```text
Antes de programar, crea el dataset de prueba en data/demo/ siguiendo docs/05_DATASET_PRUEBA.md al pie de la letra:
- programa_obra.csv (los 36 valores exactos de la tabla de §2) y programa_obra_con_errores.csv.
- incidencias.csv (50 filas con la distribución exacta de §3; las de la obra B cuentan la historia del retraso) e incidencias_con_errores.csv.
- respaldo_respuestas.json (§5).
Los 25 documentos los generas en la Fase 5.

Luego implementa docs/modulos/M2_CARGA_DE_DATOS.md completo (interfaz, validaciones de §3, funciones de §4, historial y reinicio).
Nota: resetDemoData borra ai_usage_logs y objetos de Storage; usa el cliente admin solo después de requirePermission('datos.eliminar').
Escribe las pruebas unitarias de §6 y verifica los criterios de §5 con los archivos del dataset. Muéstrame los resultados.
```

## Fase 5 – M3 Procesamiento de documentos

```text
1. Genera los 25 documentos de docs/05_DATASET_PRUEBA.md §4 en data/demo/documentos/:
   - Los .txt como texto plano UTF-8.
   - Los .pdf con texto seleccionable y el número de páginas indicado (crea un script scripts/build-demo-pdfs.mjs con pdf-lib como dependencia de desarrollo; separa páginas explícitamente).
   - Cada documento debe tener entre 150 y 400 palabras por página, redactado como bitácora o reporte de obra real, e incluir textualmente el "contenido clave" de su fila.
   - Crea también el archivo inválido ObraB_Plano_Estructural.dwg (cualquier contenido) y un PDF sin texto (solo una imagen o vacío) llamado ObraC_Escaneado.pdf para probar errores; estos dos NO cuentan dentro de los 25.
2. Implementa docs/modulos/M3_PROCESAMIENTO_DOCUMENTOS.md completo.
3. Escribe las pruebas de §6 (con fixtures en tests/fixtures/).
4. Con Ollama encendido, sube y procesa los 25 documentos y dime: total de fragmentos, tiempo total y por documento, y si algún documento quedó en error.
```

## Fase 6 – M4 Tablero y regla de riesgo

```text
Implementa docs/modulos/M4_TABLERO_Y_RIESGO.md completo:
- evaluateRisk puro con las pruebas de la tabla de §6 (todas deben pasar).
- getProjectRiskBoard y getProjectDetail.
- Tablero con semáforo, KPIs, tiempo de la regla e insignia < 200 ms.
- Detalle de obra con gráfica (franja de semanas sobre el umbral), programa e incidencias.
Con el dataset cargado, verifica los criterios de §5. Recarga el tablero 10 veces y dime los 10 tiempos de la regla (solo el cálculo) y, aparte, los 10 tiempos de red `network_roundtrip` (docs/02_ARQUITECTURA.md §4.5).
```

## Fase 7 – M5 Asistente IA

```text
Implementa docs/modulos/M5_ASISTENTE_IA.md completo:
- askAssistant con los 9 pasos de §3.1 (mide embedding, búsqueda y modelo por separado).
- Prompt de sistema EXACTO de §3.3 y buildUserPrompt.
- Respaldo con normalize y findFallback.
- Interfaz con sugerencias, fuentes con "ver fragmento", marcadores [1] [2] [3] enlazados, tiempos e insignia de respaldo.
Prueba con Ollama encendido las 3 preguntas de docs/05_DATASET_PRUEBA.md §6 y muéstrame respuesta, fuentes y tiempos de cada una. Después haz 5 preguntas y reporta cada tiempo de búsqueda (`search_ms`, medido en PostgreSQL) y el promedio, y aparte el tiempo de red `network_roundtrip` de cada una (docs/02_ARQUITECTURA.md §4.5). Después apaga Ollama (o usa un modelo inexistente en .env.local) y prueba el respaldo.
```

## Fase 8 – M6 Métricas

```text
Implementa docs/modulos/M6_METRICAS.md completo: timed(), logUsage() (asegúrate de que ya se use en M3, M4 y M5), página de métricas con tabla, gráfica con línea de meta en 200 ms, filtro de rango, exportar CSV y tarjeta de costo $0.00.
Verifica los criterios de §5.
```

## Fase 9 – Pruebas finales y ensayo

```text
Sigue docs/06_PRUEBAS_Y_HITOS.md:
1. Implementa tests/e2e/demo.spec.ts con los 11 pasos de §2.
2. Ejecuta todo: npm run lint, npx tsc --noEmit, npm run build, npm run test -- --coverage, npm run test:db, npm run test:e2e, npm run check:name.
3. Corrige lo que falle.
4. Entrégame un reporte con: resultado de cada comando, cobertura por carpeta, tiempos medidos de la regla y la búsqueda, y la lista de criterios de aceptación de 01_SRS.md §5 con ✔ o ✘.
5. Actualiza README.md con las instrucciones de arranque desde cero y el guion de la demo.
```

---

# Operación (Fases 10–17)

Reglas para todas estas fases (también están en `CLAUDE.md` §9):
- Antes de empezar cada fase: `npm run db:backup`. Al terminar: lint, `tsc`, build, test, test:db, `test:e2e` (incluye `demo.spec.ts`) y `check:name`.
- El código viejo se lee con `git show 5914715:<ruta>` y se reescribe con el nombre nuevo de `03_REFACTORIZACION.md` §7.2. Nunca se copia el nombre anterior.
- Las E2E nuevas usan datos temporales (obras `Z8`/`Z9`, usuarios `e2e+…@duspine.test`) o dejan lo que crean en un estado que no cuenta en el tablero; no modifican A, B ni C salvo después de un reinicio.
- Mostrar resultados antes de cada commit.

## Fase 10 – Base de datos y permisos de operación

```text
Implementa docs/04b_BASE_DE_DATOS_OPERACION.md:
1. npm run db:backup.
2. Crea las 3 migraciones de §0 con el SQL de §2, §3 y §4 y aplícalas con npm run db:migrate.
3. Actualiza scripts/seed.mjs con las capacidades de §5 y asigna los 3 usuarios a las 3 obras en project_members (idempotente). Ejecuta npm run db:seed.
4. npm run gen-types; amplía el tipo Capability en lib/auth/capabilities.ts.
5. Haz los cambios de código de §6: getHitoUnoSummary cuenta source='csv'; resetDemoData limpia notifications, progress_captures y la carpeta de evidencias; las cargas por CSV escriben source='csv' y actual_source='csv'.
6. Agrega a tests/db los casos de §7.
7. Ejecuta todo y confirma que demo.spec.ts sigue pasando (B en rojo, 50/50, 36/36).
Reporta: migraciones aplicadas, resultado de test:db caso por caso y de demo.spec.ts. No hagas commit hasta que lo revise.
```

## Fase 11 – M7 Obras y equipo por obra

```text
Implementa docs/modulos/M7_OBRAS_Y_EQUIPO.md completo, reutilizando lo indicado en 03_REFACTORIZACION.md §7.2 para la Fase 11:
lista de obras, alta y edición, desactivar/reactivar, detalle con pestañas (Resumen = lo actual de M4), tarjetas de costos y pestaña Equipo. Agrega "Obras" al menú.
Pruebas unitarias de §6, E2E con la obra temporal Z9 y verifica los criterios de §5 (incluida la vista en 375 px con captura de pantalla).
```

## Fase 12 – M8 Incidencias operativas

```text
Implementa docs/modulos/M8_INCIDENCIAS.md completo:
transitions.ts y schemas.ts puros con pruebas; lista con filtros en la URL; registro en página propia pensado para 375 px (sin fotos todavía: deja el espacio del PhotoPicker); detalle con asignación, cambio de estado con motivo, costos, comentarios e historial; bloque de críticas abiertas en el tablero; ítem "Incidencias" en el menú.
La regla "enviar a revisión exige foto de solución" se prueba en test:db insertando la fila de foto directamente; la UI de fotos llega en la Fase 13.
Verifica §6 (excepto lo de fotos) con E2E: cabo en viewport 375×812 registra en B y el tablero sube en 1; el residente la rechaza con motivo "Prueba E2E" al final. Confirma que el Hito 1 sigue en 50/50.
```

## Fase 13 – M9 Evidencia con fotos

```text
Implementa docs/modulos/M9_EVIDENCIA_FOTOS.md:
compress.ts y paths.ts con pruebas; PhotoPicker con el aviso "No fotografíes rostros ni personas." siempre visible; subida desde el navegador al bucket evidencias; registro de la fila y borrado del objeto si falla; URLs firmadas de 10 min; visor.
Conéctalo en M8: fotos del problema al registrar, fotos de solución en el detalle, y el botón "Enviar a revisión" solo con foto de solución.
Crea tests/fixtures/foto_obra.jpg sintética (sin personas, generada por script). Verifica §5: tamaño ≤ 5 MB y 1600 px, sin EXIF, acceso sin sesión denegado, otra organización denegada.
```

## Fase 14 – M10 Avance semanal con fotos

```text
Implementa docs/modulos/M10_AVANCE_SEMANAL.md (función nueva):
schemas.ts, preview.ts (usa evaluateRisk sin modificarla) y gallery.ts con pruebas; página /dashboard/avance para 375 px con 1 a 5 fotos obligatorias; RPC capture_progress; galería por semana en la pestaña Avance del detalle de obra; prueba de que recargar el CSV conserva las semanas capturadas (la lógica ya existe desde la Fase 10).
E2E con la obra temporal Z8 (programa de 4 semanas creado en la prueba): capturar y ver cambiar el semáforo; desactivar Z8 al final.
Confirma que evaluateRisk no cambió (git diff vacío en features/riesgo/evaluate-risk.ts), que el Hito 1 sigue en 36/36 y que demo.spec.ts pasa.
```

## Fase 15 – M11 Usuarios, roles y configuración

```text
Implementa docs/modulos/M11_USUARIOS_ROLES_CONFIG.md:
catálogo de capacidades y menuFor(); equipo (alta con contraseña temporal mostrada una vez, cambio de rol, obras, desactivar/reactivar); cambio obligatorio de contraseña en el primer inicio (proxy); roles con el asistente de 3 pasos; organización; mi perfil.
El cliente admin solo en features/equipo/actions.ts después de requirePermission('equipo.gestionar').
E2E con un usuario temporal e2e+<fecha>@duspine.test que queda desactivado al final. Los 3 usuarios semilla no cambian de contraseña.
```

## Fase 16 – M12 Tiempo real y notificaciones

```text
Implementa docs/modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md:
useRealtimeRefresh con agrupación (createBatcher puro con pruebas) en tablero, lista y detalle de incidencias y galería de avance; indicador "En vivo"; campana con no leídas, lista, marcar como leída y página /dashboard/notificaciones.
E2E con dos contextos (gerente y cabo): asignación → campana del cabo en 1; registro del cabo → tablero del gerente cambia sin recargar en ≤ 3 s.
Verifica que la regla sigue < 200 ms en el tablero con refrescos en vivo.
```

## Fase 17 – Regresión de operación y documentación

```text
1. Ejecuta todo: lint, tsc, build, test --coverage, test:db, test:e2e completo (datos → lectura → operación → demo) y check:name. Corrige lo que falle.
2. Ajusta playwright.config.ts para que las E2E de operación corran antes de demo.spec.ts y la base termine con la demo completa cargada.
3. Reporta: resultado de cada comando, cobertura por carpeta, criterios de 01_SRS.md §5 y §5.1 con ✔/✘ y evidencia, y RF-M7 a RF-M12 con ✔/✘.
4. Actualiza README.md (menú nuevo, roles y permisos), docs/06_PRUEBAS_Y_HITOS.md y docs/CHECKLIST_DEMO.md (cómo mostrar la operación en la demo sin afectar los hitos).
Muéstrame el reporte antes del commit.
```

---

## Prompts útiles en cualquier momento

**Cuando algo falla:**
```text
Esto falla: <pega el error>. Antes de cambiar código, explica la causa probable y qué archivo vas a tocar. No desactives RLS ni validaciones para resolverlo.
```

**Para revisar una fase:**
```text
Revisa la fase <N> contra su documento en docs/. Lista cada requisito y criterio de aceptación con ✔ / ✘ y la evidencia (archivo y línea, o salida de comando). No cambies nada.
```

**Si Claude Code se desvía del alcance:**
```text
Eso está fuera del alcance del prototipo según docs/01_SRS.md §1.3. Revierte ese cambio y continúa con lo documentado.
```
