"use client"

import { clientActionError } from "@/lib/network-errors"
import { Fragment, useState } from "react"
import { AlertTriangle, Loader2, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { generateAnswer, retrieveContext } from "../actions"
import type { ProjectFilter, Source, Timings } from "../pipeline"
import type { DataRef } from "../incidents-data"
import Link from "next/link"
import { mergeSources } from "../context"
import { MAX_QUESTION, MIN_QUESTION, SUGGESTIONS } from "../config"
import { MAX_HISTORY_ANSWER, MAX_HISTORY_TURNS, type HistoryTurn } from "../followup"

type Project = { id: string; code: string; name: string }

type Turn = {
  question: string
  filter: ProjectFilter
  sources: Source[]
  timings: Timings
  answer: string | null
  usedFallback: boolean
  noContext: boolean
  error: string | null
  /** Fase 21: 'ampliar' o 'seguimiento' si se usó la conversación previa */
  followUp?: string
  /** Fase 22: la respuesta sale de las incidencias registradas */
  dataMode?: string
  dataRefs?: DataRef[]
}

const ms = (n: number) => `${n.toLocaleString("es-MX", { maximumFractionDigits: n < 100 ? 2 : 0 })} ms`

/** Convierte [1], [2], [3] de la respuesta en enlaces a la fuente correspondiente. */
function AnswerText({ text, sources, onCite }: { text: string; sources: Source[]; onCite: (i: number) => void }) {
  const parts = text.split(/(\[\d+\])/g)
  return (
    // whitespace-pre-line: las respuestas detalladas traen saltos de línea y listas con guiones (fase 20)
    <p className="whitespace-pre-line leading-relaxed" data-testid="assistant-answer">
      {parts.map((part, i) => {
        const m = /^\[(\d+)\]$/.exec(part)
        const n = m ? Number(m[1]) : 0
        if (m && n >= 1 && n <= sources.length) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onCite(n - 1)}
              className="mx-0.5 rounded px-0.5 font-medium text-primary underline underline-offset-2 hover:bg-muted"
              aria-label={`Ver fuente ${n}`}
            >
              [{n}]
            </button>
          )
        }
        return <Fragment key={i}>{part}</Fragment>
      })}
    </p>
  )
}

export function AssistantChat({ projects, initialProjectId }: { projects: Project[]; initialProjectId: string | null }) {
  const [projectId, setProjectId] = useState(initialProjectId ?? "")
  const [question, setQuestion] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [current, setCurrent] = useState<Turn | null>(null)
  const [history, setHistory] = useState<Turn[]>([])
  const [thinking, setThinking] = useState(false)
  const [highlight, setHighlight] = useState<number | null>(null)
  const [openSource, setOpenSource] = useState<Source | null>(null)

  async function ask(text: string) {
    const q = text.trim()
    if (q.length < MIN_QUESTION || q.length > MAX_QUESTION) {
      setFormError(`Escribe una pregunta de ${MIN_QUESTION} a ${MAX_QUESTION} caracteres`)
      return
    }
    setFormError(null)
    setThinking(true)
    setHighlight(null)
    // Fase 21: últimos turnos con respuesta, del más viejo al más reciente (history guarda el más reciente primero)
    const conversation: HistoryTurn[] = [...history]
      .reverse()
      .concat(current ? [current] : [])
      .filter((t) => t.answer && !t.error)
      .slice(-MAX_HISTORY_TURNS)
      .map((t) => ({ question: t.question, answer: t.answer!.slice(0, MAX_HISTORY_ANSWER), obra: t.filter?.code ?? null }))
    if (current) setHistory((h) => [current, ...h])
    setCurrent(null)

    try {
      const r = await retrieveContext({ question: q, projectId: projectId || null, history: conversation })
      if (!r.ok) {
        setCurrent({ question: q, filter: null, sources: [], timings: emptyTimings, answer: null, usedFallback: false, noContext: false, error: r.error })
        return
      }
      const turn: Turn = {
        question: q,
        filter: r.filter,
        sources: r.sources,
        timings: r.timings,
        answer: r.final?.answer ?? null,
        usedFallback: r.final?.usedFallback ?? false,
        noContext: r.final?.noContext ?? false,
        error: null,
        followUp: r.followUp,
        dataMode: r.dataMode,
      }
      // Los tiempos de embedding y búsqueda se ven antes de que termine el modelo
      setCurrent(turn)
      if (r.final) return

      const a = await generateAnswer({ question: q, chunkIds: r.sources.map((s) => s.chunkId), history: conversation, projectId: projectId || null })
      setCurrent({
        ...turn,
        answer: a.ok ? a.answer : null,
        error: a.ok ? null : a.error,
        usedFallback: a.ok && a.usedFallback,
        noContext: a.ok && a.noContext,
        sources: a.ok ? mergeSources(turn.sources, a.sources) : turn.sources,
        timings: { ...turn.timings, llmMs: a.ok ? a.llmMs : null },
        dataRefs: a.ok ? a.dataRefs : undefined,
      })
    } catch (err) {
      // Corte de red con el servidor o con Supabase: mensaje claro en lugar de quedarse sin respuesta
      setCurrent((c) => ({
        question: q,
        filter: c?.filter ?? null,
        sources: c?.sources ?? [],
        timings: c?.timings ?? emptyTimings,
        answer: null,
        usedFallback: false,
        noContext: false,
        error: clientActionError(err),
      }))
    } finally {
      setThinking(false)
    }
  }

  const filterLabel = (f: ProjectFilter) =>
    f ? `Obra ${f.code}${f.origin === "detectada" ? " (detectada en la pregunta)" : f.origin === "conversacion" ? " (de la pregunta anterior)" : ""}` : "todas las obras"

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="obra" className="text-sm font-medium">
              Obra:
            </label>
            <select
              id="obra"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Todas</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void ask(question)
            }}
            className="space-y-2"
          >
            <div className="relative">
              <Textarea
                aria-label="Pregunta"
                value={question}
                maxLength={MAX_QUESTION}
                rows={3}
                placeholder="Escribe tu pregunta sobre las obras"
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    void ask(question)
                  }
                }}
              />
              <span className="absolute bottom-2 right-3 text-xs text-muted-foreground">
                {question.length}/{MAX_QUESTION}
              </span>
            </div>
            {formError && (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Sugerencias:</span>
                {SUGGESTIONS.map((s) => (
                  <Button
                    key={s}
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={thinking}
                    onClick={() => {
                      setQuestion(s)
                      void ask(s)
                    }}
                  >
                    {s}
                  </Button>
                ))}
              </div>
              <Button type="submit" disabled={thinking}>
                {thinking ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                {thinking ? "Pensando…" : "Preguntar"}
              </Button>
              {(current || history.length > 0) && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={thinking}
                  onClick={() => {
                    setCurrent(null)
                    setHistory([])
                    setHighlight(null)
                  }}
                >
                  Nueva conversación
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {thinking && !current && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Buscando en los documentos
        </p>
      )}

      {current && (
        <Card data-testid="assistant-result">
          <CardHeader className="space-y-1">
            <CardTitle className="text-base">{current.question}</CardTitle>
            {!current.error && (
              <p className="text-sm text-muted-foreground" data-testid="assistant-filter">
                {current.dataMode ? "Consultando las incidencias registradas de" : "Buscando en"}: {filterLabel(current.filter)}
              </p>
            )}
            {!current.error && current.followUp && current.followUp !== "nueva" && (
              <p className="text-sm text-muted-foreground" data-testid="assistant-followup">
                Continuando la conversación anterior
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {current.error && (
              <p role="alert" className="flex items-center gap-2 text-sm text-destructive" data-testid="assistant-error">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                {current.error}
              </p>
            )}

            {current.usedFallback && (
              <span
                data-testid="fallback-badge"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
              >
                Respuesta de respaldo (el modelo no respondió a tiempo)
              </span>
            )}

            {current.answer === null && !current.error && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Pensando…
              </p>
            )}
            {current.answer !== null && (
              <AnswerText text={current.answer} sources={current.sources} onCite={setHighlight} />
            )}

            {current.sources.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Fuentes</h3>
                <ol className="space-y-1 text-sm" data-testid="assistant-sources">
                  {current.sources.map((s, i) => (
                    <li
                      key={s.chunkId}
                      data-testid="assistant-source"
                      className={cn(
                        "flex flex-wrap items-center gap-x-2 rounded-md px-2 py-1",
                        highlight === i && "bg-amber-100 dark:bg-amber-950"
                      )}
                    >
                      <span className="font-medium">{i + 1}.</span>
                      <span className="break-all">{s.documentName}</span>
                      <span className="text-muted-foreground">· {s.pageLabel ?? `página ${s.page}`}</span>
                      {s.withNeighbors && <span className="text-muted-foreground" data-testid="source-neighbors">(y contexto contiguo)</span>}
                      {s.similarity !== null && (
                        <span className="text-muted-foreground">· similitud {s.similarity.toFixed(2)}</span>
                      )}
                      {s.content && (
                        <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setOpenSource(s)}>
                          ver fragmento
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {current.dataRefs && current.dataRefs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Datos del sistema</h3>
                <ol className="space-y-1 text-sm" data-testid="assistant-data-refs">
                  {current.dataRefs.map((d) => (
                    <li key={d.ref} className="flex flex-wrap items-center gap-x-2 rounded-md px-2 py-1">
                      <span className="font-medium">[{d.ref}]</span>
                      <Link href={d.href} className="text-primary underline underline-offset-2">
                        {d.label}
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {current.dataMode && !current.error && current.timings.llmMs !== null && (
              <p className="text-sm text-muted-foreground">Respuesta del modelo {ms(current.timings.llmMs)} · Costo: $0.00 MXN (modelo local)</p>
            )}

            {!current.error && !current.dataMode && (
              <p className="text-sm text-muted-foreground" data-testid="assistant-timings">
                Tiempos: Embedding de la pregunta {ms(current.timings.embedMs)} · Búsqueda{" "}
                <span data-testid="search-ms">{ms(current.timings.searchMs)}</span>{" "}
                <span
                  className={cn(
                    "rounded-full border px-1.5 py-0.5 text-xs",
                    current.timings.searchWithinTarget
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-800"
                  )}
                >
                  {current.timings.searchWithinTarget ? "< 200 ms ✔" : "≥ 200 ms ✘"}
                </span>
                {current.timings.llmMs !== null && <> · Respuesta del modelo {ms(current.timings.llmMs)}</>}
                {current.timings.networkMs > 0 && <> · Red hacia Supabase {ms(current.timings.networkMs)}</>}
                <br />
                Costo: $0.00 MXN (modelo local)
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historial de la sesión</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3 text-sm">
              {history.map((t, i) => (
                <li key={i} className="border-b pb-2 last:border-0">
                  <p className="font-medium">{t.question}</p>
                  <p className="line-clamp-2 text-muted-foreground">{t.answer ?? t.error}</p>
                  {t.sources.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {t.sources.map((s) => `${s.documentName} p.${s.page}`).join(" · ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Dialog open={!!openSource} onOpenChange={(o) => !o && setOpenSource(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="break-all">{openSource?.documentName}</DialogTitle>
            <DialogDescription>Página {openSource?.page}</DialogDescription>
          </DialogHeader>
          <p className="max-h-[60vh] overflow-auto whitespace-pre-line text-sm leading-relaxed">{openSource?.content}</p>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const emptyTimings: Timings = { embedMs: 0, searchMs: 0, networkMs: 0, llmMs: null, searchWithinTarget: true }
