# Checklist del día de la demo

Lista corta para la presentación. El guion completo está en [`06_PRUEBAS_Y_HITOS.md`](06_PRUEBAS_Y_HITOS.md) §4.

## 1. Antes de salir (30 min antes)

- [ ] Laptop conectada a corriente, modo "Alto rendimiento", notificaciones en "No molestar".
- [ ] Suspensión y apagado de pantalla en **Nunca** mientras esté conectada (una suspensión a mitad del procesamiento de documentos lo interrumpe).
- [ ] Internet probado y hotspot del celular listo como respaldo.
- [ ] El proyecto de Supabase está activo (el panel no dice "Paused").

## 2. Qué abrir, en este orden

1. **Terminal 1:** `ollama list` → deben aparecer `qwen3:1.7b` y `qwen3-embedding:0.6b`. Si Ollama no responde: `ollama serve`.
2. **Terminal 2:** en `duspine_web/`, `npm run build` (si hubo cambios desde la última compilación) y después `npm start` → esperar "Ready". La demo se presenta en modo producción, **no** con `npm run dev`.
3. **Navegador** (pantalla completa, zoom 110%): `http://localhost:3000/login`. La insignia del encabezado debe decir "IA local activa".
4. **Explorador de archivos** abierto en `data/demo/` (los 2 CSV y la carpeta `documentos/`).

## 3. Reiniciar los datos y las métricas

"Reiniciar datos de demostración" borra programa, incidencias, documentos **y** la bitácora de métricas (`ai_usage_logs`). Así la página de Métricas solo muestra lo de la demo en vivo.

1. `npm run db:backup` (opcional, por seguridad).
2. Entrar como `gerente@duspine.test` → Carga de datos → "Reiniciar datos de demostración" → escribir `REINICIAR`.
3. El resumen debe decir 0/36, 0/50 y 0 documentos.

## 4. Calentar el modelo (5 min antes)

La primera llamada carga el modelo en memoria y tarda más. Se queda cargado 30 min (`keep_alive`).

```bash
ollama run qwen3:1.7b "hola" --think=false
ollama ps            # debe listar qwen3:1.7b
```

Si ya hay documentos procesados, basta con una pregunta cualquiera en el Asistente. Después del calentamiento, **reinicia los datos** (paso 3) para que las métricas empiecen limpias.

### 4.1 Búsquedas justo después de procesar documentos

- **La primera búsqueda ya se calienta sola**: al terminar "Procesar documentos pendientes", el sistema hace una búsqueda de calentamiento (M3). Antes la primera pregunta medía 86–501 ms; con el calentamiento, 12–52 ms en 3 corridas.
- **Riesgo que sigue abierto**: en 1 de 3 corridas, una búsqueda midió 343 ms unos 90 s después de terminar el procesamiento (meta: < 200 ms). La causa no está confirmada.
- Mientras no se resuelva: después de procesar, deja pasar 2–3 minutos antes de las preguntas del asistente (por ejemplo, muestra el resumen "✔ Cumple" y el tablero primero, como en el guion). Si una búsqueda sale ≥ 200 ms, repite la pregunta y explica que la base está en el plan gratuito en la nube.

## 5. Si algo falla

| Problema | Qué se ve | Qué hacer |
|---|---|---|
| Se cae internet | Errores al entrar o al cargar | Conectar al hotspot y recargar. Supabase está en la nube: sin internet no hay base. La IA sigue local. |
| Supabase pausado | No se puede iniciar sesión | Reactivar el proyecto en el panel de Supabase (tarda 1–2 min). |
| Ollama apagado | Insignia "Ollama apagado" | `ollama serve` en una terminal y recargar la página. |
| Falta un modelo | Insignia "Falta modelo" | `ollama pull qwen3:1.7b` o `ollama pull qwen3-embedding:0.6b`. |
| El modelo tarda más de 90 s | Insignia "Respuesta de respaldo" | Es el mecanismo previsto: la respuesta sale de `respaldo_respuestas.json` con sus fuentes. Seguir con el guion. |
| El procesamiento de documentos se interrumpe | Aviso rojo "Se interrumpió la conexión con el servidor…" o documentos en "Interrumpido" | Presionar otra vez **"Procesar documentos pendientes"**: continúa donde se quedó y no duplica fragmentos (los ya listos no se repiten). Un documento queda "Interrumpido" si lleva más de 3 min en "Procesando"; también tiene botón "Reintentar". Los que queden en "Error" muestran el motivo debajo del nombre. |
| La laptop entra en espera durante la demo | La pantalla se apaga a mitad del procesamiento | Prevención: modo "Alto rendimiento", pantalla y suspensión en **Nunca** mientras esté conectada (Configuración → Sistema → Inicio/apagado y batería). Si pasa, despertar la laptop y aplicar la fila anterior. |
| Respuestas pobres de `qwen3:1.7b` | Respuesta sin cifras | Cambiar al modelo alterno según `06_PRUEBAS_Y_HITOS.md` §4.1 (tarda 2–3 veces más). |

## 6. Mostrar la operación sin afectar los hitos (opcional, después del minuto 5)

Primero se muestran los 3 hitos completos. La operación va después, porque algunas acciones cambian lo que se ve en el tablero.

| Qué mostrar | Cómo | Efecto en los hitos |
|---|---|---|
| Tiempo real y campana | Dos ventanas: gerente en el Tablero y cabo (`cabo@duspine.test`) en otra ventana a 375 px. El cabo registra una incidencia en **A** (Incidencias → Registrar). | En ≤ 3 s aparece arriba la banda "Hay cambios nuevos · Actualizar"; al pulsar **Actualizar**, el contador de A sube en 1. Decir: "el sistema avisa en vivo y el usuario decide cuándo actualizar". El Hito 1 sigue en 50/50 (solo cuenta `source = 'csv'`). A sigue en verde: el semáforo depende del avance, no de las incidencias. |
| Flujo de estados | Como gerente: asignar al cabo, comentar y **Rechazar** con motivo. | La campana del cabo sube sola (en vivo). Al rechazarla deja de contar como abierta: aparece la banda en el tablero y al actualizar el contador vuelve a su valor. |
| Captura de avance | **No** capturar en B durante la demo. Si se quiere mostrar: obra **A**, una semana con un avance dentro de tolerancia (desviación ≤ 10). La vista previa muestra el estado antes de guardar. | La captura se conserva aunque se recargue el CSV. Solo "Reiniciar datos de demostración" la borra, y eso obliga a volver a cargar los CSV y documentos. |
| Fotos | Se puede subir una foto de objeto (no de personas) a la incidencia de prueba. | Ninguno. Se borra con el reinicio. |

Para presentar otra vez desde cero: paso 3 ("Reiniciar datos de demostración") y la carga completa.
## 7. Después de la demo

- [ ] Exportar el CSV de Métricas (evidencia para el reporte).
- [ ] Capturas: resumen "✔ Cumple", tablero con B en rojo, asistente con fuentes y tiempos, Métricas.
