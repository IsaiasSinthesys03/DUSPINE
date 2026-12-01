import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { detectProject, distinctiveWords } from '@/features/asistente/detect-project'
import { findFallback, jaccard, normalize } from '@/features/asistente/fallback'
import { buildUserPrompt, cleanAnswer, DETAIL_HINTS, SYSTEM_PROMPT } from '@/features/asistente/prompt'
import { formatQuery, QUERY_INSTRUCTION } from '@/features/documentos/embed'

const PROJECTS = [
  { id: 'a', code: 'A', name: 'Residencial Los Almendros' },
  { id: 'b', code: 'B', name: 'Puente vehicular Periférico km 12' },
  { id: 'c', code: 'C', name: 'Nave industrial Umán' },
]
const code = (q: string) => detectProject(q, PROJECTS)?.code ?? null

describe('detectProject', () => {
  it.each([
    ['¿Por qué se atrasó la obra B?', 'B'],
    ['¿POR QUÉ SE ATRASÓ LA OBRA B?', 'B'],
    ['¿Cuál es el plan de recuperación de la obra b?', 'B'],
    ['¿Cómo va la C?', 'C'],
    ['Avance de ObraA esta semana', 'A'],
    ['¿Qué pasó en las obras B?', 'B'],
    ['¿Cuánto cuesta el Puente vehicular Periférico km 12?', 'B'],
    ['Problemas en el periférico', 'B'],
    ['¿Cómo van los Almendros?', 'A'],
    ['Pruebas de concreto en Umán', 'C'],
    ['pruebas de concreto en uman', 'C'],
  ])('"%s" → obra %s', (q, expected) => {
    expect(code(q)).toBe(expected)
  })

  it.each([
    ['¿Qué temperatura hay en Mérida?'],
    ['¿Cuáles obras van atrasadas?'],
    ['Resumen general de avance'],
    ['Voy a la a revisar'], // "la a" en minúscula no es la obra A
    ['Compara la obra A con la obra B'], // dos obras: no se filtra
    ['¿Qué obra tiene más incidencias en la nave y el puente?'], // palabras genéricas solamente
    ['¿Obra Z?'], // código inexistente
  ])('"%s" → sin filtro', (q) => {
    expect(code(q)).toBeNull()
  })

  it('"la A" con mayúscula sí es la obra A', () => {
    expect(code('¿Cómo va la A?')).toBe('A')
  })

  it('palabras distintivas del nombre', () => {
    expect(distinctiveWords('Residencial Los Almendros')).toEqual(['almendros'])
    expect(distinctiveWords('Puente vehicular Periférico km 12')).toEqual(['periferico'])
    expect(distinctiveWords('Nave industrial Umán')).toEqual(['uman'])
  })
})

describe('buildUserPrompt', () => {
  it('formato exacto con 3 fragmentos', () => {
    const prompt = buildUserPrompt('¿Por qué se atrasó la obra B?', [
      { documentName: 'ObraB_Bitacora_Sem06.pdf', page: 1, content: 'Contenido uno.' },
      { documentName: 'ObraB_Bitacora_Sem08.pdf', page: 1, content: 'Contenido dos.' },
      { documentName: 'ObraB_Reporte_Sem08.pdf', page: 2, content: 'Contenido tres.' },
    ])
    expect(prompt).toBe(
      'FRAGMENTOS:\n' +
        '[1] (ObraB_Bitacora_Sem06.pdf, página 1)\nContenido uno.\n\n' +
        '[2] (ObraB_Bitacora_Sem08.pdf, página 1)\nContenido dos.\n\n' +
        '[3] (ObraB_Reporte_Sem08.pdf, página 2)\nContenido tres.\n\n' +
        'PREGUNTA: ¿Por qué se atrasó la obra B?'
    )
  })

  it('fase 21: la conversación previa va antes de los fragmentos', () => {
    const p = buildUserPrompt('Sé más específico', [{ documentName: 'a.pdf', page: 1, content: 'x' }], 'detallado', [{ question: '¿Por qué se atrasó B?', answer: 'Por lluvia [1].', obra: 'B' }])
    expect(p.startsWith('CONVERSACIÓN PREVIA (solo para entender la pregunta; no es una fuente):\nUsuario: ¿Por qué se atrasó B?\nAsistente: Por lluvia [1].\n\nFRAGMENTOS:\n[1] (a.pdf, página 1)')).toBe(true)
    expect(SYSTEM_PROMPT).toContain('11. La CONVERSACIÓN PREVIA')
  })

  it('fase 20: agrega la indicación de longitud y la etiqueta de páginas de los bloques con vecinos', () => {
    const p = buildUserPrompt('Dame las cifras', [{ documentName: 'ObraB_Reporte_Sem12.pdf', page: 1, content: 'Texto.', pageLabel: 'páginas 1–2' }], 'detallado')
    expect(p).toBe('FRAGMENTOS:\n[1] (ObraB_Reporte_Sem12.pdf, páginas 1–2)\nTexto.\n\nPREGUNTA: Dame las cifras\n\n' + DETAIL_HINTS.detallado)
    expect(buildUserPrompt('¿Cómo va C?', [{ documentName: 'a.txt', page: 1, content: 'x' }], 'normal').endsWith(DETAIL_HINTS.normal)).toBe(true)
  })

  it('el prompt de sistema es el texto exacto de M5 §3.3', () => {
    // Se compara con el bloque del documento: si uno cambia sin el otro, la prueba falla
    const doc = readFileSync('docs/modulos/M5_ASISTENTE_IA.md', 'utf8').replace(/\r\n/g, '\n')
    const start = doc.indexOf('**Prompt de sistema**')
    const block = doc.slice(start).match(/```text\n([\s\S]*?)\n```/)
    expect(block, 'bloque del prompt en M5 §3.3').not.toBeNull()
    expect(SYSTEM_PROMPT).toBe(block![1])
    // la frase fija de "sin información" no cambia (la usan isNoInfoAnswer, el respaldo y la demo)
    expect(SYSTEM_PROMPT).toContain('responde exactamente: "No encontré información sobre eso en los documentos cargados."')
  })
})

describe('cleanAnswer', () => {
  it('quita bloques <think> y espacios', () => {
    expect(cleanAnswer('<think>razonando…\nmás</think>\n  La obra B se atrasó [1].  ')).toBe('La obra B se atrasó [1].')
    expect(cleanAnswer('<think>sin cerrar')).toBe('')
    expect(cleanAnswer('Respuesta normal')).toBe('Respuesta normal')
  })
})

describe('normalize y findFallback', () => {
  it('normalize: minúsculas, sin acentos, sin signos, espacios simples', () => {
    expect(normalize('  ¿Por QUÉ se   atrasó la Obra B?! ')).toBe('por que se atraso la obra b')
    expect(normalize('Año, niño: ¡ÚLTIMO!')).toBe('ano nino ultimo')
  })

  it('coincide con la pregunta exacta (con acentos, mayúsculas y signos)', () => {
    expect(findFallback('¿POR QUÉ SE ATRASÓ LA OBRA B?')?.pregunta).toBe('¿Por qué se atrasó la obra B?')
  })

  it('coincide con una variante', () => {
    expect(findFallback('Causas del retraso, obra B')?.pregunta).toBe('¿Por qué se atrasó la obra B?')
    expect(findFallback('multa por atraso obra b')?.pregunta).toBe('¿Cuánto es la penalización por atraso de la obra B?')
  })

  it('coincide por Jaccard ≥ 0.6', () => {
    expect(jaccard('plan de recuperacion de la obra b', 'cual es el plan de recuperacion de la obra b')).toBeGreaterThanOrEqual(0.6)
    expect(findFallback('plan de recuperación de la obra B')?.pregunta).toBe('¿Cuál es el plan de recuperación de la obra B?')
  })

  it('no coincide con preguntas ajenas', () => {
    expect(findFallback('¿Qué temperatura hay en Mérida?')).toBeNull()
    expect(findFallback('')).toBeNull()
  })

  it('las fuentes del respaldo existen en el dataset', () => {
    const r = findFallback('¿Por qué se atrasó la obra B?')!
    expect(r.fuentes.map((f) => f.documento)).toEqual([
      'ObraB_Bitacora_Sem06.pdf',
      'ObraB_Bitacora_Sem08.pdf',
      'ObraB_Oficio_CambioEstribo.txt',
    ])
  })
})

describe('formatQuery', () => {
  it('Qwen3-Embedding lleva la instrucción; otros modelos no', () => {
    expect(formatQuery('¿Hola?', 'qwen3-embedding:0.6b')).toBe(`${QUERY_INSTRUCTION}¿Hola?`)
    expect(formatQuery('¿Hola?', 'bge-m3')).toBe('¿Hola?')
  })
})

describe('isNoInfoAnswer (post-procesamiento de "No encontré información")', () => {
  it.each([
    'No encontré información sobre eso en los documentos cargados.',
    'No encontré información sobre la temperatura en Mérida en los documentos cargados.',
    'NO ENCONTRE INFORMACION sobre eso.',
    '  no encontré información.',
  ])('"%s" → sin información', async (text) => {
    const { isNoInfoAnswer } = await import('@/features/asistente/prompt')
    expect(isNoInfoAnswer(text)).toBe(true)
  })

  it.each([
    'La obra B se atrasó por lluvia [1].',
    'En los documentos no encontré información sobre eso.', // no empieza con la frase
    '',
  ])('"%s" → respuesta normal', async (text) => {
    const { isNoInfoAnswer } = await import('@/features/asistente/prompt')
    expect(isNoInfoAnswer(text)).toBe(false)
  })
})
