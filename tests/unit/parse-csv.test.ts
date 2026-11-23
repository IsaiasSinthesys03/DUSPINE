import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { countErrorRows, parseIncidentsCsv, parseScheduleCsv } from '@/features/carga/parse-csv'

const CODES = ['A', 'B', 'C']
const demo = (f: string) => readFileSync(`data/demo/${f}`, 'utf8')
const SH = 'obra,semana,fecha_inicio,avance_planeado,avance_real'
const IH = 'obra,fecha,tipo,prioridad,estado,titulo,descripcion,costo_estimado'
const INC = 'A,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante de block,Faltaron blocks,1500'

describe('parseScheduleCsv', () => {
  it('programa_obra.csv: 36 válidas, 0 errores', () => {
    const r = parseScheduleCsv(demo('programa_obra.csv'), CODES)
    expect(r.total).toBe(36)
    expect(r.validas).toHaveLength(36)
    expect(r.errores).toEqual([])
    expect(r.validas[0]).toEqual({
      fila: 2,
      code: 'A',
      week: 1,
      weekStart: '2026-08-03',
      plannedProgress: 3,
      actualProgress: 3,
    })
  })

  it('programa_obra_con_errores.csv: 32 de 36 con las 4 filas, columnas y motivos', () => {
    const r = parseScheduleCsv(demo('programa_obra_con_errores.csv'), CODES)
    expect(r.total).toBe(36)
    expect(r.validas).toHaveLength(32)
    expect(r.errores).toEqual([
      { fila: 6, columna: 'obra', motivo: 'La obra D no existe' },
      { fila: 10, columna: 'fecha_inicio', motivo: 'Fecha inválida, usa AAAA-MM-DD' },
      { fila: 17, columna: 'semana', motivo: 'La semana debe ser un entero entre 1 y 52' },
      { fila: 37, columna: 'avance_real', motivo: 'Debe estar entre 0 y 100' },
    ])
  })

  it('avance planeado fuera de rango y no numérico', () => {
    const r = parseScheduleCsv(`${SH}\nA,1,2026-08-03,101,\nA,2,2026-08-10,abc,`, CODES)
    expect(r.errores.map((e) => [e.fila, e.columna, e.motivo])).toEqual([
      [2, 'avance_planeado', 'Debe estar entre 0 y 100'],
      [3, 'avance_planeado', 'Debe estar entre 0 y 100'],
    ])
  })

  it('avance real vacío es null (semana que aún no ocurre)', () => {
    const r = parseScheduleCsv(`${SH}\nA,13,2026-10-26,90,`, CODES)
    expect(r.validas[0].actualProgress).toBeNull()
  })

  it('semana 0 y semana con decimales son error', () => {
    const r = parseScheduleCsv(`${SH}\nA,0,2026-08-03,3,3\nA,1.5,2026-08-03,3,3`, CODES)
    expect(r.errores.every((e) => e.columna === 'semana')).toBe(true)
    expect(r.errores).toHaveLength(2)
  })

  it('fecha inexistente (30 de febrero) es error', () => {
    const r = parseScheduleCsv(`${SH}\nA,1,2026-02-30,3,3`, CODES)
    expect(r.errores[0]).toMatchObject({ columna: 'fecha_inicio', motivo: 'Fecha inválida, usa AAAA-MM-DD' })
  })

  it('semana repetida para la misma obra', () => {
    const r = parseScheduleCsv(`${SH}\nA,1,2026-08-03,3,3\nA,1,2026-08-03,4,4`, CODES)
    expect(r.validas).toHaveLength(1)
    expect(r.errores).toEqual([{ fila: 3, columna: 'semana', motivo: 'Semana repetida para la obra A' }])
  })

  it('avance planeado que decrece marca la fila de la semana donde baja', () => {
    const r = parseScheduleCsv(`${SH}\nB,7,2026-09-14,30,20\nB,6,2026-09-07,33,26\nB,8,2026-09-21,51,37`, CODES)
    expect(r.errores).toEqual([
      { fila: 2, columna: 'avance_planeado', motivo: 'El avance planeado de la obra B baja en la semana 7' },
    ])
    expect(r.validas.map((v) => v.week).sort()).toEqual([6, 8])
  })

  it('quita el BOM y acepta encabezados en mayúsculas y en otro orden', () => {
    const r = parseScheduleCsv(`﻿OBRA,Semana,AVANCE_REAL,fecha_inicio,Avance_Planeado\na,1,3,2026-08-03,3`, CODES)
    expect(r.errorArchivo).toBeUndefined()
    expect(r.validas[0]).toMatchObject({ code: 'A', week: 1, plannedProgress: 3, actualProgress: 3 })
  })

  it('columnas faltantes: error de archivo y ninguna fila procesada', () => {
    const r = parseScheduleCsv('obra,semana,fecha_inicio,avance_planeado\nA,1,2026-08-03,3', CODES)
    expect(r.errorArchivo).toBe('Faltan las columnas: avance_real')
    expect(r.total).toBe(0)
  })

  it('columnas de más: error de archivo', () => {
    const r = parseScheduleCsv(`${SH},notas\nA,1,2026-08-03,3,3,x`, CODES)
    expect(r.errorArchivo).toBe('Sobran las columnas: notas')
  })

  it('ignora filas vacías y conserva el número de fila de la hoja', () => {
    const r = parseScheduleCsv(`${SH}\n\nA,1,2026-08-03,3,3\n , , , , \nA,2,2026-08-10,7,x`, CODES)
    expect(r.total).toBe(2)
    expect(r.validas[0].fila).toBe(3)
    expect(r.errores[0].fila).toBe(5)
  })

  it('recorta espacios de las celdas', () => {
    const r = parseScheduleCsv(`${SH}\n A , 1 , 2026-08-03 , 3 , 3 `, CODES)
    expect(r.validas).toHaveLength(1)
  })

  it('más de 1000 filas: error de archivo', () => {
    const rows = Array.from({ length: 1001 }, (_, i) => `A,1,2026-08-03,3,${i}`).join('\n')
    expect(parseScheduleCsv(`${SH}\n${rows}`, CODES).errorArchivo).toMatch(/máximo es 1000/)
  })

  it('archivo vacío', () => {
    expect(parseScheduleCsv('', CODES).errorArchivo).toBe('El archivo está vacío')
  })
})

describe('parseIncidentsCsv', () => {
  it('incidencias.csv: 50 válidas, 0 errores', () => {
    const r = parseIncidentsCsv(demo('incidencias.csv'), CODES)
    expect(r.total).toBe(50)
    expect(r.validas).toHaveLength(50)
    expect(r.errores).toEqual([])
  })

  it('incidencias_con_errores.csv: 47 de 50 y 3 errores', () => {
    const r = parseIncidentsCsv(demo('incidencias_con_errores.csv'), CODES)
    expect(r.validas).toHaveLength(47)
    expect(countErrorRows(r.errores)).toBe(3)
    expect(r.errores.map((e) => e.columna).sort()).toEqual(['costo_estimado', 'tipo', 'titulo'])
  })

  it.each([
    ['obra', 'D,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante de block,x,1', 'La obra D no existe'],
    ['fecha', 'A,04/08/2026,MATERIAL,NORMAL,OPEN,Faltante de block,x,1', 'Fecha inválida, usa AAAA-MM-DD'],
    [
      'tipo',
      'A,2026-08-04,LLUVIA,NORMAL,OPEN,Faltante de block,x,1',
      'Tipo no válido. Usa: MATERIAL, CLIMA, SEGURIDAD, CALIDAD, PROYECTO o MANO_DE_OBRA',
    ],
    ['prioridad', 'A,2026-08-04,MATERIAL,ALTA,OPEN,Faltante de block,x,1', 'Prioridad no válida'],
    ['estado', 'A,2026-08-04,MATERIAL,NORMAL,ABIERTA,Faltante de block,x,1', 'Estado no válido'],
    ['titulo', 'A,2026-08-04,MATERIAL,NORMAL,OPEN,ab,x,1', 'El título debe tener entre 3 y 120 caracteres'],
    ['titulo', `A,2026-08-04,MATERIAL,NORMAL,OPEN,${'t'.repeat(121)},x,1`, 'El título debe tener entre 3 y 120 caracteres'],
    ['descripcion', `A,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante,${'d'.repeat(1001)},1`, 'La descripción supera 1000 caracteres'],
    ['costo_estimado', 'A,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante,x,-500', 'El costo debe ser un número mayor o igual a 0'],
    ['costo_estimado', 'A,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante,x,$300', 'El costo debe ser un número mayor o igual a 0'],
  ])('error en %s', (columna, row, motivo) => {
    const r = parseIncidentsCsv(`${IH}\n${row}`, CODES)
    expect(r.validas).toHaveLength(0)
    expect(r.errores).toEqual([{ fila: 2, columna, motivo }])
  })

  it('descripción con comas entre comillas', () => {
    const r = parseIncidentsCsv(`${IH}\nA,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante,"Faltaron 200 blocks, se pidió reposición",1500`, CODES)
    expect(r.validas[0].description).toBe('Faltaron 200 blocks, se pidió reposición')
  })

  it('costo "1,500" es error y 1500.50 es válido', () => {
    const bad = parseIncidentsCsv(`${IH}\nA,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante,x,"1,500"`, CODES)
    expect(bad.errores[0]).toMatchObject({ columna: 'costo_estimado' })
    const ok = parseIncidentsCsv(`${IH}\nA,2026-08-04,MATERIAL,NORMAL,OPEN,Faltante,x,1500.50`, CODES)
    expect(ok.validas[0].estimatedCost).toBe(1500.5)
  })

  it('acepta tipo, prioridad y estado en minúsculas', () => {
    const r = parseIncidentsCsv(`${IH}\na,2026-08-04,material,critical,in_review,Faltante,x,0`, CODES)
    expect(r.validas[0]).toMatchObject({ code: 'A', category: 'MATERIAL', priority: 'CRITICAL', status: 'IN_REVIEW' })
  })

  it('una fila con varios errores cuenta como 1 fila con error', () => {
    const r = parseIncidentsCsv(`${IH}\nD,fecha,LLUVIA,NORMAL,OPEN,Faltante,x,-1`, CODES)
    expect(r.errores.map((e) => e.columna)).toEqual(['obra', 'fecha', 'tipo', 'costo_estimado'])
    expect(countErrorRows(r.errores)).toBe(1)
  })

  it('misma obra, fecha y título repetidos en el archivo', () => {
    const r = parseIncidentsCsv(`${IH}\n${INC}\n${INC}`, CODES)
    expect(r.validas).toHaveLength(1)
    expect(r.errores[0]).toMatchObject({ fila: 3, columna: 'titulo' })
  })
})
