import { normalize } from './normalize'

// Detección de la obra mencionada en una pregunta (docs/modulos/M5_ASISTENTE_IA.md §3.1.1). Función pura.

export type ProjectRef = { id: string; code: string; name: string }

// Palabras del nombre que no identifican a una obra por sí solas
const GENERIC = new Set([
  'obra', 'obras', 'de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'residencial', 'nave', 'industrial',
  'puente', 'vehicular', 'km', 'viviendas', 'conjunto', 'edificio', 'torre', 'calle', 'avenida',
])

/** Palabras distintivas del nombre: "Residencial Los Almendros" → ["almendros"]. */
export function distinctiveWords(name: string): string[] {
  return normalize(name)
    .split(' ')
    .filter((w) => w.length >= 4 && !GENERIC.has(w) && !/^\d+$/.test(w))
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mentions(question: string, normalized: string, p: ProjectRef): boolean {
  const code = p.code.trim()
  if (!code) return false
  const c = escapeRegExp(normalize(code))
  // "obra B", "obras B", "ObraB" (sin distinguir mayúsculas)
  if (new RegExp(`(^| )obras? ?${c}( |$)`).test(normalized)) return true
  // "la B": solo con el código tal cual (mayúscula), para no confundir "la a" con la obra A
  if (new RegExp(`(^|[^\\p{L}])[Ll]a ${escapeRegExp(code)}(?![\\p{L}\\p{N}])`, 'u').test(question)) return true
  // Nombre completo o una palabra distintiva del nombre
  const name = normalize(p.name)
  if (name && ` ${normalized} `.includes(` ${name} `)) return true
  const words = new Set(normalized.split(' '))
  return distinctiveWords(p.name).some((w) => words.has(w))
}

/**
 * Devuelve la obra que menciona la pregunta, o null si no menciona ninguna
 * o menciona más de una (en ese caso se busca en todas).
 */
export function detectProject<T extends ProjectRef>(question: string, projects: T[]): T | null {
  const normalized = normalize(question)
  const found = projects.filter((p) => mentions(question, normalized, p))
  return found.length === 1 ? found[0] : null
}
