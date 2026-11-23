import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { DynamicBreadcrumb } from "@/components/layout/dynamic-breadcrumb"
import { OllamaStatusBadge } from "@/components/layout/ollama-status-badge"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { getCurrentUserContext } from "@/lib/auth/permissions"
import { fetchOllamaStatus } from "@/lib/ollama"

export const metadata: Metadata = {
  title: {
    template: "%s | Duspine",
    default: "Tablero | Duspine",
  },
  description: "Panel de control de obra con IA",
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [ctx, ollama] = await Promise.all([getCurrentUserContext(), fetchOllamaStatus(1500)])

  // Sesión válida pero sin perfil activo en public.users → cerrar sesión con el motivo
  if (!ctx) redirect("/auth/signout")

  return (
    <SidebarProvider>
      <AppSidebar ctx={ctx} />
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <SidebarTrigger className="-ml-1" aria-label="Alternar barra lateral" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <DynamicBreadcrumb />
          <div className="ml-auto">
            <OllamaStatusBadge initial={ollama} />
          </div>
        </header>
        <div className="flex flex-1 flex-col gap-4 p-4">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
