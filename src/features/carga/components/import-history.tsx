"use client"

import { format } from "date-fns"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { ImportBatch } from "../actions"
import { ErrorsTable } from "./errors-table"

const KIND_LABELS: Record<ImportBatch["kind"], string> = {
  programa: "Programa de obra",
  incidencias: "Incidencias",
  documentos: "Documentos",
}

export function ImportHistory({ batches }: { batches: ImportBatch[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Historial de cargas</CardTitle>
      </CardHeader>
      <CardContent>
        {batches.length === 0 ? (
          <p className="text-sm text-muted-foreground">0 cargas registradas</p>
        ) : (
          <div className="overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Archivo</TableHead>
                  <TableHead>Cargadas/Total</TableHead>
                  <TableHead>Errores</TableHead>
                  <TableHead>Usuario</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="whitespace-nowrap">{format(new Date(b.createdAt), "dd/MM/yyyy HH:mm")}</TableCell>
                    <TableCell>{KIND_LABELS[b.kind]}</TableCell>
                    <TableCell className="break-all">{b.fileName}</TableCell>
                    <TableCell>
                      {b.okRows}/{b.totalRows}
                    </TableCell>
                    <TableCell>
                      {b.errorRows === 0 ? (
                        "0"
                      ) : (
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button variant="link" size="sm" className="h-auto p-0 text-destructive">
                              {b.errorRows} errores
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-2xl">
                            <DialogHeader>
                              <DialogTitle>Errores de {b.fileName}</DialogTitle>
                              <DialogDescription>
                                {b.errorRows} {b.kind === "documentos" ? "archivos rechazados" : "filas con error"}
                              </DialogDescription>
                            </DialogHeader>
                            <ErrorsTable errores={b.errors} firstColumn={b.kind === "documentos" ? "#" : "Fila"} />
                          </DialogContent>
                        </Dialog>
                      )}
                    </TableCell>
                    <TableCell>{b.userName}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
