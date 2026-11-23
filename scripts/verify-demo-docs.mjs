// Verifica los documentos de demostración contra docs/05_DATASET_PRUEBA.md §4:
// conteo (25: 11 PDF y 14 TXT), páginas de cada PDF, 150–400 palabras por página y
// "contenido clave" textual (en la página indicada, si se declara). Lee los PDF con unpdf,
// igual que M3. Uso: node scripts/verify-demo-docs.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractText, getDocumentProxy } from 'unpdf'
import { DOCS } from './demo-docs-content.mjs'

const DIR = join('data', 'demo', 'documentos')
const EXPECTED_PAGES = {
  'ObraB_Bitacora_Sem06.pdf': 2, 'ObraB_Bitacora_Sem07.pdf': 2, 'ObraB_Bitacora_Sem08.pdf': 2,
  'ObraB_Reporte_Sem08.pdf': 3, 'ObraB_Reporte_Sem12.pdf': 3, 'ObraA_Bitacora_Sem04.pdf': 2,
  'ObraA_Reporte_Sem08.pdf': 2, 'ObraA_Reporte_Sem12.pdf': 2, 'ObraC_Bitacora_Sem05.pdf': 2,
  'ObraC_Reporte_Sem08.pdf': 2, 'ObraC_Reporte_Sem12.pdf': 2,
}

const norm = (s) => s.replace(/\s+/g, ' ').trim()
// El pie de página del PDF ("archivo · Página X de Y") no cuenta como contenido
const stripFooter = (s) => s.replace(/\S+\.pdf · Página \d+ de \d+/g, '')
const words = (s) => norm(s).split(' ').filter(Boolean).length

const files = readdirSync(DIR).sort()
const problems = []
const rows = []

const pdfs = files.filter((f) => f.endsWith('.pdf'))
const txts = files.filter((f) => f.endsWith('.txt'))
if (files.length !== 25) problems.push(`Hay ${files.length} archivos; se esperan 25`)
if (pdfs.length !== 11) problems.push(`Hay ${pdfs.length} PDF; se esperan 11`)
if (txts.length !== 14) problems.push(`Hay ${txts.length} TXT; se esperan 14`)
if (files.some((f) => !/^[\x20-\x7E]+$/.test(f))) problems.push('Hay nombres de archivo que no son ASCII')

for (const doc of DOCS) {
  const path = join(DIR, doc.file)
  let pages
  if (doc.file.endsWith('.pdf')) {
    const pdf = await getDocumentProxy(new Uint8Array(readFileSync(path)))
    const { text } = await extractText(pdf, { mergePages: false })
    pages = text.map(stripFooter)
    if (pages.length !== EXPECTED_PAGES[doc.file]) {
      problems.push(`${doc.file}: ${pages.length} páginas; se esperan ${EXPECTED_PAGES[doc.file]}`)
    }
  } else {
    pages = [readFileSync(path, 'utf8')]
  }

  const counts = pages.map(words)
  counts.forEach((n, i) => {
    if (n < 150 || n > 400) problems.push(`${doc.file} p.${i + 1}: ${n} palabras (rango 150–400)`)
  })

  const keyPage = doc.keyPage ?? null
  const found = pages.findIndex((p) => norm(p).includes(norm(doc.key)))
  if (found === -1) problems.push(`${doc.file}: no contiene textualmente su contenido clave`)
  else if (keyPage && found + 1 !== keyPage) problems.push(`${doc.file}: el contenido clave está en la p.${found + 1}, no en la p.${keyPage}`)

  rows.push(`${doc.file.padEnd(32)} ${String(pages.length).padStart(2)} pág · palabras ${counts.join('/').padEnd(12)} · clave en p.${found + 1}`)
}

const missingFromContent = files.filter((f) => !DOCS.some((d) => d.file === f))
if (missingFromContent.length) problems.push(`Archivos sin contenido declarado: ${missingFromContent.join(', ')}`)

console.log(rows.join('\n'))
console.log(`\nArchivos: ${files.length} (${pdfs.length} PDF, ${txts.length} TXT)`)
if (problems.length) {
  console.error(`\n✘ ${problems.length} problemas:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log('✔ Conteo, páginas, palabras por página y contenido clave correctos')
