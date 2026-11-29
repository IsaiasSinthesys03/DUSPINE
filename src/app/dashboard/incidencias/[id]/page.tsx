import Link from "next/link"
import { RealtimeRefresh } from "@/lib/realtime/realtime-refresh"
import { ArrowLeft, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { getLabelForIncidentType, INCIDENT_SOURCE_LABELS } from "@/lib/enum-labels"
import { describeEvent } from "@/features/incidencias/history"
import { canManage, getIncident } from "@/features/incidencias/queries"
import { allowedTransitions } from "@/features/incidencias/transitions"
import { IncidentStatusBadge, PriorityBadge } from "@/features/incidencias/components/badges"
import { formatDate } from "@/features/incidencias/components/incidents-list"
import { AssignControl, CommentForm, CostsControl, StatusActions } from "@/features/incidencias/components/incident-actions"
import { withRole } from "@/features/incidencias/format"
import { listIncidentPhotos } from "@/features/evidencias/queries"
import { IncidentPhotos } from "@/features/evidencias/components/incident-photos"

export const dynamic = "force-dynamic"

const dateTime = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" })

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const i = await getIncident(id).catch(() => null)
  return { title: i ? `Incidencia ${i.label}` : "Incidencia" }
}

export default async function IncidenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element
  const { ctx } = access

  const { id } = await params
  const i = await getIncident(id)
  if (!i) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center" data-testid="incident-not-found">
        <p className="text-sm text-muted-foreground">No encontramos esa incidencia o no tienes acceso a ella.</p>
        <Button asChild variant="outline">
          <Link href="/dashboard/incidencias">Volver a incidencias</Link>
        </Button>
      </div>
    )
  }

  const manage = canManage(ctx)
  const isAssignee = i.assignedTo?.id === ctx.userId
  const isOpen = i.status === "OPEN"
  // Mismas reglas que la RLS de incident_photos (04b §3)
  const photos = await listIncidentPhotos(i.id, i.userNames)
  const canUpload = {
    problema: manage || (i.createdBy?.id === ctx.userId && isOpen),
    solucion: manage || (isAssignee && isOpen),
  }
  const deletableIds = photos.filter((p) => manage || (p.uploadedById === ctx.userId && isOpen)).map((p) => p.id)
  const canEdit = manage || (i.createdBy?.id === ctx.userId && i.status === "OPEN")
  const transitions = allowedTransitions(i.status, { canManage: manage, isAssignee, hasSolutionPhoto: i.photos.solucion > 0 })
  const nameOf = (uid: string) => i.userNames[uid] ?? "Usuario"

  return (
    <div className="flex flex-col gap-4">
      <RealtimeRefresh subs={[{ table: "incidents", event: "UPDATE", filter: `id=eq.${i.id}` }, { table: "incident_comments", event: "INSERT", filter: `incident_id=eq.${i.id}` }]} />
      <Link href="/dashboard/incidencias" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Incidencias
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold" data-testid="incident-title">
            {i.label} · {i.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <PriorityBadge priority={i.priority} />
            <IncidentStatusBadge status={i.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            <Link href={`/dashboard/obras/${i.projectId}`} className="hover:underline">
              Obra {i.projectCode}
            </Link>{" "}
            · {formatDate(i.occurredOn)} · {getLabelForIncidentType(i.category)}
            {i.locationNote && ` · ${i.locationNote}`}
            {i.createdBy && ` · Registró: ${i.createdBy.name}`} · Origen: {INCIDENT_SOURCE_LABELS[i.source] ?? i.source}
          </p>
          {i.statusReason && (i.status === "REJECTED" || i.status === "OPEN") && (
            <p className="text-sm" data-testid="status-reason">
              Último motivo: {i.statusReason}
            </p>
          )}
        </div>
        {canEdit && (
          <Button asChild variant="outline" className="h-11">
            <Link href={`/dashboard/incidencias/${i.id}/editar`}>
              <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
              Editar
            </Link>
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-6">
          {manage ? (
            <AssignControl incidentId={i.id} current={i.assignedTo?.id ?? null} options={i.assignable} />
          ) : (
            <p className="text-sm" data-testid="assigned-to">
              Asignado: {i.assignedTo?.name ?? "Sin asignar"}
            </p>
          )}
          {i.costs && <CostsControl incidentId={i.id} estimated={i.costs.estimated} actual={i.costs.actual} />}
          <p className="whitespace-pre-line text-sm leading-relaxed">{i.description}</p>
          <p className="sr-only" data-testid="photo-counts">
            Fotos del problema: {i.photos.problema} · Fotos de la solución: {i.photos.solucion}
          </p>
          <IncidentPhotos
            photos={photos}
            target={{ orgId: ctx.organizationId, projectId: i.projectId, incidentId: i.id }}
            canUpload={canUpload}
            deletableIds={deletableIds}
          />
          <StatusActions incidentId={i.id} transitions={transitions} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Comentarios ({i.comments.length})</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <ul className="grid gap-3" data-testid="comments">
              {i.comments.map((c) => (
                <li key={c.id} className="rounded-md border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">
                    {withRole(c.author, c.role)} · {dateTime.format(new Date(c.createdAt))}
                  </p>
                  <p className="mt-1 whitespace-pre-line">{c.body}</p>
                </li>
              ))}
              {i.comments.length === 0 && <li className="text-sm text-muted-foreground">Sin comentarios.</li>}
            </ul>
            {hasPermission(ctx, "incidencias.comentar") && <CommentForm incidentId={i.id} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historial</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-2 text-sm" data-testid="history">
              {i.events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-28 shrink-0 text-xs text-muted-foreground">{dateTime.format(new Date(e.createdAt))}</span>
                  <span>{describeEvent(e, nameOf)}</span>
                </li>
              ))}
              {i.events.length === 0 && (
                <li className="text-muted-foreground">
                  Sin cambios registrados{i.source === "csv" ? " (cargada por CSV; el historial empieza en el primer cambio)" : ""}.
                </li>
              )}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
