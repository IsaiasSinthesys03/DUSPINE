import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"
import { createClient } from "@/lib/supabase/server"
import { chatModel } from "@/lib/ollama"
import { AssistantChat } from "@/features/asistente/components/assistant-chat"

export const metadata = { title: "Asistente IA" }

export default async function AsistentePage({ searchParams }: { searchParams: Promise<{ obra?: string }> }) {
  const access = await requirePagePermission("asistente.usar")
  if (!access.ok) return access.element

  const supabase = await createClient()
  const { data: projects } = await supabase
    .from("projects")
    .select("id, code, name")
    .eq("organization_id", access.ctx.organizationId)
    .eq("is_active", true)
    .order("code")
  const { obra } = await searchParams
  const initial = projects?.some((p) => p.id === obra) ? obra! : null

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Asistente IA"
        subtitle={`Responde con los documentos de las obras y cita documento y página · Modelo local: ${chatModel()}`}
      />
      <AssistantChat projects={projects ?? []} initialProjectId={initial} />
    </div>
  )
}
