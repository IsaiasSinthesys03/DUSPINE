// Contraseña temporal para usuarios nuevos (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §2). Pura.
// 12 caracteres con mayúscula, minúscula, número y símbolo; sin caracteres que se confunden al
// dictarla o copiarla a mano (0/O, 1/l/I).

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const LOWER = 'abcdefghijkmnopqrstuvwxyz'
const DIGITS = '23456789'
const SYMBOLS = '#$%&*+=?@!'
const ALL = UPPER + LOWER + DIGITS + SYMBOLS

/** rng devuelve enteros uniformes en [0, max). Por omisión, crypto.getRandomValues. */
export function generateTempPassword(rng: (max: number) => number = cryptoInt): string {
  const pick = (set: string) => set[rng(set.length)]
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)]
  while (chars.length < 12) chars.push(pick(ALL))
  // Mezcla (Fisher–Yates) para que las 4 clases no queden siempre al inicio
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rng(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

function cryptoInt(max: number): number {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x100000000 / max) * max // evita sesgo de módulo
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % max
}

/** Política de contraseña nueva: 10+ caracteres con mayúscula, minúscula y número. */
export function passwordProblems(pw: string): string[] {
  const p: string[] = []
  if (pw.length < 10) p.push('al menos 10 caracteres')
  if (!/[A-ZÁÉÍÓÚÑ]/.test(pw)) p.push('una mayúscula')
  if (!/[a-záéíóúñ]/.test(pw)) p.push('una minúscula')
  if (!/[0-9]/.test(pw)) p.push('un número')
  return p
}
