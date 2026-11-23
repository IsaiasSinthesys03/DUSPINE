// Genera los documentos de demostración (docs/05_DATASET_PRUEBA.md §4):
//   data/demo/documentos/            → 25 documentos (11 PDF con texto seleccionable y 14 TXT)
//   data/demo/documentos_invalidos/  → ObraB_Plano_Estructural.dwg y ObraC_Escaneado.pdf (no cuentan)
// Uso: node scripts/build-demo-pdfs.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { DOCS } from './demo-docs-content.mjs'

const OUT = join('data', 'demo', 'documentos')
const INVALID = join('data', 'demo', 'documentos_invalidos')
const PAGE = { width: 612, height: 792 } // carta
const MARGIN = 64
const SIZE = 10.5
const LEADING = 15

/** Parte un párrafo en líneas que caben en el ancho útil (sin cortar palabras). */
function wrap(text, font, maxWidth) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(candidate, SIZE) <= maxWidth) {
      line = candidate
    } else {
      if (line) lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

async function buildPdf(doc) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(doc.file.replace(/\.pdf$/, ''))
  pdf.setAuthor('Constructora Demo Duspine (datos sintéticos)')
  pdf.setProducer('Duspine – scripts/build-demo-pdfs.mjs')
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const maxWidth = PAGE.width - MARGIN * 2

  doc.pages.forEach((text, i) => {
    const page = pdf.addPage([PAGE.width, PAGE.height])
    let y = PAGE.height - MARGIN
    const paragraphs = text.split(/\n\s*\n|\n/)
    paragraphs.forEach((p, pi) => {
      const isTitle = i === 0 && pi === 0
      for (const line of wrap(p, isTitle ? bold : font, maxWidth)) {
        if (y < MARGIN + LEADING) throw new Error(`${doc.file}: la página ${i + 1} no cabe en una hoja`)
        page.drawText(line, { x: MARGIN, y, size: SIZE, font: isTitle ? bold : font, color: rgb(0.1, 0.1, 0.1) })
        y -= LEADING
      }
      y -= LEADING * 0.5
    })
    page.drawText(`${doc.file} · Página ${i + 1} de ${doc.pages.length}`, {
      x: MARGIN,
      y: MARGIN / 2,
      size: 8,
      font,
      color: rgb(0.45, 0.45, 0.45),
    })
  })
  return pdf.save()
}

/** PDF "escaneado": solo figuras, sin texto seleccionable. */
async function buildScannedPdf() {
  const pdf = await PDFDocument.create()
  for (let i = 0; i < 2; i++) {
    const page = pdf.addPage([PAGE.width, PAGE.height])
    page.drawRectangle({ x: 0, y: 0, width: PAGE.width, height: PAGE.height, color: rgb(0.96, 0.95, 0.92) })
    for (let r = 0; r < 34; r++) {
      const width = 380 + ((r * 37) % 100)
      page.drawRectangle({ x: MARGIN, y: PAGE.height - 90 - r * 18, width, height: 7, color: rgb(0.55, 0.55, 0.55) })
    }
  }
  return pdf.save()
}

rmSync(OUT, { recursive: true, force: true })
rmSync(INVALID, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
mkdirSync(INVALID, { recursive: true })

for (const doc of DOCS) {
  const path = join(OUT, doc.file)
  if (doc.file.endsWith('.pdf')) {
    writeFileSync(path, await buildPdf(doc))
  } else {
    if (doc.pages.length !== 1) throw new Error(`${doc.file}: los TXT tienen 1 página`)
    writeFileSync(path, `${doc.pages[0].trim()}\n`, 'utf8')
  }
}

writeFileSync(join(INVALID, 'ObraB_Plano_Estructural.dwg'), Buffer.from('AC1032\u0000Plano estructural (archivo de prueba, formato no permitido)'))
writeFileSync(join(INVALID, 'ObraC_Escaneado.pdf'), await buildScannedPdf())

console.log(`✔ ${DOCS.length} documentos en ${OUT} y 2 archivos inválidos en ${INVALID}`)
