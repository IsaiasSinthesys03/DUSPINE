import { LayoutDashboard } from "lucide-react"
import { EmptyState } from "@/components/ui/empty-state"

export const metadata = {
  title: "Tablero",
}

// Tablero vacío: M4 agrega el semáforo de obras
export default function DashboardPage() {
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
