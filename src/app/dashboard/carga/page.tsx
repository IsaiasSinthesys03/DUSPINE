import { PageHeader } from "@/components/ui/page-header"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { createClient } from "@/lib/supabase/server"
import { getHitoUnoSummary, listImportBatches } from "@/features/carga/actions"
import { CsvUploadCard } from "@/features/carga/components/csv-upload-card"
import { DocumentsUploadCard } from "@/features/carga/components/documents-upload-card"
import { HitoSummary } from "@/features/carga/components/hito-summary"
import { ImportHistory } from "@/features/carga/components/import-history"
import { ResetDemoButton } from "@/features/carga/components/reset-demo-button"

export const metadata = { title: "Carga de datos" }

export default async function CargaPage() {
  const access = await requirePagePermission("datos.cargar")
  if (!access.ok) return access.element
  const { ctx } = access

  const supabase = await createClient()
  const [summary, batches, projects] = await Promise.all([
    getHitoUnoSummary(),
    listImportBatches(),
    supabase.from("projects").select("code").eq("organization_id", ctx.organizationId).eq("is_active", true).order("code"),
  ])
  const codes = (projects.data ?? []).map((p) => p.code.toUpperCase())

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Carga de datos"
        subtitle="Programa de obra, incidencias y documentos"
        actions={hasPermission(ctx, "datos.eliminar") ? <ResetDemoButton /> : undefined}
      />
      <HitoSummary summary={summary} />
      <div className="grid gap-4 xl:grid-cols-3">
        <CsvUploadCard kind="programa" />
        <CsvUploadCard kind="incidencias" />
        <DocumentsUploadCard codes={codes} />
      </div>
      <ImportHistory batches={batches} />
    </div>
  )
}
