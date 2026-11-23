"use client"

import { clientActionError } from "@/lib/network-errors"
import { useRef, useState, useTransition } from "react"
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { importCsv, previewCsv, type ImportResult, type PreviewResult } from "../actions"
import { CSV_TEMPLATES, INCIDENT_COLUMNS, MAX_CSV_BYTES, SCHEDULE_COLUMNS, importResultMessage } from "../config"
import type { CsvKind } from "../parse-csv"
import { ErrorsTable } from "./errors-table"

const TITLES: Record<CsvKind, string> = {
  programa: "1. Programa de obra (CSV)",
  incidencias: "2. Incidencias (CSV)",
}

export function CsvUploadCard({ kind }: { kind: CsvKind }) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [result, setResult] = useState<Extract<ImportResult, { ok: true }> | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [pending, startTransition] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)
  const columns = kind === "programa" ? SCHEDULE_COLUMNS : INCIDENT_COLUMNS
  const inputId = `csv-${kind}`

  async function handleFile(f: File | undefined) {
    setResult(null)
    setPreview(null)
    setFileError(null)
    setFile(null)
    if (!f) return
    if (!f.name.toLowerCase().endsWith(".csv")) return setFileError("Formato no permitido. Solo .csv")
    if (f.size > MAX_CSV_BYTES) return setFileError("El archivo supera 2 MB")
    const text = await f.text()
    setFile({ name: f.name, text })
    startTransition(async () => {
      let p: Awaited<ReturnType<typeof previewCsv>>
      try {
        p = await previewCsv(kind, text)
      } catch (err) {
        setFileError(clientActionError(err))
        return
      }
      if (p.errorArchivo) setFileError(p.errorArchivo)
      setPreview(p)
    })
  }

  function handleImport() {
    if (!file) return
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof importCsv>>
      try {
        r = await importCsv(kind, file.text, file.name)
      } catch (err) {
        r = { ok: false, error: clientActionError(err) }
      }
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      const message = importResultMessage(r.cargadas, r.total, r.filasConError, r.conservadas)
      toast.success(message, { description: `Tiempo de carga: ${r.ms.toLocaleString("es-MX")} ms` })
      setResult(r)
    })
  }

  function downloadTemplate() {
    const blob = new Blob(["﻿" + CSV_TEMPLATES[kind]], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = kind === "programa" ? "plantilla_programa_obra.csv" : "plantilla_incidencias.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  const validas = preview ? preview.total - preview.filasConError : 0

  return (
    <Card data-testid={`csv-card-${kind}`}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{TITLES[kind]}</CardTitle>
        <Button type="button" variant="ghost" size="sm" onClick={downloadTemplate}>
          <Download className="mr-1 h-4 w-4" aria-hidden="true" />
          Descargar plantilla
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <label
          htmlFor={inputId}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            void handleFile(e.dataTransfer.files[0])
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/50",
            dragging && "border-primary bg-muted"
          )}
        >
          <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
          {file ? <span className="font-medium text-foreground">{file.name}</span> : "Arrastra o elige un archivo .csv (máx. 2 MB)"}
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              void handleFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </label>

        {fileError && (
          <p role="alert" className="text-sm text-destructive">
            {fileError}
          </p>
        )}

        {preview && !preview.errorArchivo && (
          <div className="space-y-3">
            <p className="text-sm" data-testid={`preview-${kind}`}>
              {preview.total} filas detectadas · {validas} válidas · {preview.filasConError} con error
            </p>
            <div className="max-h-56 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {columns.map((c) => (
                      <TableHead key={c} className="whitespace-nowrap">
                        {c}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.muestra.map((row, i) => (
                    <TableRow key={i}>
                      {columns.map((c) => (
                        <TableCell key={c} className="max-w-48 truncate whitespace-nowrap" title={row[c]}>
                          {row[c]}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {preview.errores.length > 0 && <ErrorsTable errores={preview.errores} />}
            <Button type="button" onClick={handleImport} disabled={pending || validas === 0}>
              {pending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Cargar {validas} filas válidas
            </Button>
          </div>
        )}

        {pending && !preview && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Validando archivo
          </p>
        )}

        {result && (
          <p role="status" className="text-sm font-medium" data-testid={`result-${kind}`}>
            {importResultMessage(result.cargadas, result.total, result.filasConError, result.conservadas)}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
