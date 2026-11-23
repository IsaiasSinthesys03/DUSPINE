import Papa from 'papaparse'
import type { z } from 'zod'
import { INCIDENT_COLUMNS, MAX_CSV_ROWS, SCHEDULE_COLUMNS } from './config'
import {
  incidentRowSchema,
  scheduleRowSchema,
  type IncidentRow,
  type ScheduleRow,
} from './schemas'

// Lectura y validación de CSV, pura (sin acceso a base). docs/modulos/M2_CARGA_DE_DATOS.md §3 y §4.

export type CsvKind = 'programa' | 'incidencias'
export type RowError = { fila: number; columna: string; motivo: string }
export type ParseResult<T> = {
  total: number
  validas: T[]
  errores: RowError[]
  errorArchivo?: string
}

type RawRow = { fila: number; values: Record<string, string> }

/**
 * Lee el CSV conservando el número de fila de la hoja (encabezado = 1, primer dato = 2),
 * aunque haya filas vacías intermedias. Por eso se parsea como arreglos y no con header: true.
 */
function readRows(text: string, expected: readonly string[]): { rows: RawRow[]; errorArchivo?: string } {
  const clean = text.replace(/^﻿/, '')
  const parsed = Papa.parse<string[]>(clean, { header: false, skipEmptyLines: false })
  const lines = parsed.data

  const headerIndex = lines.findIndex((l) => l.some((c) => c.trim() !== ''))
  if (headerIndex === -1) return { rows: [], errorArchivo: 'El archivo está vacío' }

  const header = lines[headerIndex].map((h) => h.trim().toLowerCase())
  const missing = expected.filter((c) => !header.includes(c))
  const extra = header.filter((h) => h !== '' && !expected.includes(h))
  if (missing.length) return { rows: [], errorArchivo: `Faltan las columnas: ${missing.join(', ')}` }
  if (extra.length) return { rows: [], errorArchivo: `Sobran las columnas: ${extra.join(', ')}` }

  const rows: RawRow[] = []
  for (let i = headerIndex + 1; i < lines.length; i++) {
    const cells = lines[i]
    if (cells.every((c) => c.trim() === '')) continue // filas totalmente vacías
    const values: Record<string, string> = {}
    header.forEach((h, j) => {
      if (h) values[h] = (cells[j] ?? '').trim()
    })
    rows.push({ fila: i + 1, values })
  }

  if (rows.length > MAX_CSV_ROWS) {
    return { rows: [], errorArchivo: `El archivo tiene ${rows.length} filas; el máximo es ${MAX_CSV_ROWS}` }
  }
  return { rows }
}

function validateRows<S extends z.ZodType>(
  rows: RawRow[],
  schema: S,
  columns: readonly string[]
): { ok: { fila: number; data: z.output<S> }[]; errores: RowError[] } {
  const ok: { fila: number; data: z.output<S> }[] = []
  const errores: RowError[] = []
  for (const row of rows) {
    const result = schema.safeParse(row.values)
    if (result.success) {
      ok.push({ fila: row.fila, data: result.data })
    } else {
      // Un error por columna, en el orden del encabezado esperado
      const seen = new Set<string>()
      const issues = [...result.error.issues].sort(
        (a, b) => columns.indexOf(String(a.path[0])) - columns.indexOf(String(b.path[0]))
      )
      for (const issue of issues) {
        const columna = String(issue.path[0] ?? '')
        if (seen.has(columna)) continue
        seen.add(columna)
        errores.push({ fila: row.fila, columna, motivo: issue.message })
      }
    }
  }
  return { ok, errores }
}

function sortErrors(errores: RowError[]): RowError[] {
  return errores.sort((a, b) => a.fila - b.fila)
}

/** Número de filas distintas con al menos un error (es el que se muestra como "Z errores"). */
export function countErrorRows(errores: RowError[]): number {
  return new Set(errores.map((e) => e.fila)).size
}

export function parseScheduleCsv(text: string, validCodes: string[]): ParseResult<ScheduleRow> {
  const { rows, errorArchivo } = readRows(text, SCHEDULE_COLUMNS)
  if (errorArchivo) return { total: 0, validas: [], errores: [], errorArchivo }

  const codes = validCodes.map((c) => c.toUpperCase())
  const { ok, errores } = validateRows(rows, scheduleRowSchema(codes), SCHEDULE_COLUMNS)
  const bad = new Set<number>()

  // (obra, semana) no repetida en el mismo archivo
  const seen = new Set<string>()
  for (const { fila, data } of ok) {
    const key = `${data.obra}|${data.semana}`
    if (seen.has(key)) {
      errores.push({ fila, columna: 'semana', motivo: `Semana repetida para la obra ${data.obra}` })
      bad.add(fila)
    }
    seen.add(key)
  }

  // Por obra, el avance planeado no decrece (en orden de semana)
  const byProject = new Map<string, typeof ok>()
  for (const r of ok) {
    if (bad.has(r.fila)) continue
    byProject.set(r.data.obra, [...(byProject.get(r.data.obra) ?? []), r])
  }
  for (const [code, list] of byProject) {
    let max = -1
    for (const r of [...list].sort((a, b) => a.data.semana - b.data.semana)) {
      if (r.data.avance_planeado < max) {
        errores.push({
          fila: r.fila,
          columna: 'avance_planeado',
          motivo: `El avance planeado de la obra ${code} baja en la semana ${r.data.semana}`,
        })
        bad.add(r.fila)
      } else {
        max = r.data.avance_planeado
      }
    }
  }

  const validas: ScheduleRow[] = ok
    .filter((r) => !bad.has(r.fila))
    .map(({ fila, data }) => ({
      fila,
      code: data.obra,
      week: data.semana,
      weekStart: data.fecha_inicio,
      plannedProgress: data.avance_planeado,
      actualProgress: data.avance_real,
    }))

  return { total: rows.length, validas, errores: sortErrors(errores) }
}

export function parseIncidentsCsv(text: string, validCodes: string[]): ParseResult<IncidentRow> {
  const { rows, errorArchivo } = readRows(text, INCIDENT_COLUMNS)
  if (errorArchivo) return { total: 0, validas: [], errores: [], errorArchivo }

  const codes = validCodes.map((c) => c.toUpperCase())
  const { ok, errores } = validateRows(rows, incidentRowSchema(codes), INCIDENT_COLUMNS)

  // (obra, fecha, título) no repetida en el mismo archivo: es la llave única de la tabla
  const seen = new Set<string>()
  const bad = new Set<number>()
  for (const { fila, data } of ok) {
    const key = `${data.obra}|${data.fecha}|${data.titulo}`
    if (seen.has(key)) {
      errores.push({ fila, columna: 'titulo', motivo: `Incidencia repetida para la obra ${data.obra} en la misma fecha` })
      bad.add(fila)
    }
    seen.add(key)
  }

  const validas: IncidentRow[] = ok
    .filter((r) => !bad.has(r.fila))
    .map(({ fila, data }) => ({
      fila,
      code: data.obra,
      occurredOn: data.fecha,
      category: data.tipo,
      priority: data.prioridad,
      status: data.estado,
      title: data.titulo,
      description: data.descripcion,
      estimatedCost: data.costo_estimado,
    }))

  return { total: rows.length, validas, errores: sortErrors(errores) }
}

/** Primeras filas tal como vienen en el archivo, para la vista previa. */
export function previewRows(text: string, kind: CsvKind, limit = 10): Record<string, string>[] {
  const { rows } = readRows(text, kind === 'programa' ? SCHEDULE_COLUMNS : INCIDENT_COLUMNS)
  return rows.slice(0, limit).map((r) => r.values)
}
