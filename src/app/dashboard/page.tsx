import { LayoutDashboard } from "lucide-react"
import { EmptyState } from "@/components/ui/empty-state"
import { requirePagePermission } from "@/lib/auth/permissions"

export const metadata = {
  title: "Tablero",
}

// Tablero vacío: M4 (fase 6) agrega el semáforo de obras
export default async function DashboardPage() {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element

  return (
    <div className="flex h-full min-h-[60vh] items-center justify-center">
      <EmptyState
        icon={LayoutDashboard}
        title="Tablero de obras"
        description="Carga el programa de obra para ver el estado de las obras"
      />
    </div>
  )
}
