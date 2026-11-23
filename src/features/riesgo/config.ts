// Umbral de la regla de riesgo (puntos de desviación). docs/modulos/M4_TABLERO_Y_RIESGO.md §2
export const RISK_THRESHOLD = Number(process.env.RISK_THRESHOLD ?? 10)

// Meta del Hito 2 para el cálculo de la regla (docs/02_ARQUITECTURA.md §4.5)
export const RISK_TARGET_MS = 200
