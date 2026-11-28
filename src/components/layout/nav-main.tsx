"use client"

import { Bot, Building2, ClipboardList, FileText, Gauge, LayoutDashboard, TrendingUp, Upload, type LucideIcon } from "lucide-react"
import { usePathname } from "next/navigation"
import Link from "next/link"

import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

// Ítems del menú (M1) con el permiso que requiere cada uno
const NAV_ITEMS: { title: string; url: string; icon: LucideIcon; capability: string }[] = [
  { title: "Tablero", url: "/dashboard", icon: LayoutDashboard, capability: "obras.ver" },
  { title: "Obras", url: "/dashboard/obras", icon: Building2, capability: "obras.ver" },
  { title: "Incidencias", url: "/dashboard/incidencias", icon: ClipboardList, capability: "obras.ver" },
  { title: "Avance", url: "/dashboard/avance", icon: TrendingUp, capability: "avance.capturar" },
  { title: "Carga de datos", url: "/dashboard/carga", icon: Upload, capability: "datos.cargar" },
  { title: "Documentos", url: "/dashboard/documentos", icon: FileText, capability: "documentos.procesar" },
  { title: "Asistente IA", url: "/dashboard/asistente", icon: Bot, capability: "asistente.usar" },
  { title: "Métricas", url: "/dashboard/metricas", icon: Gauge, capability: "metricas.ver" },
]

export function NavMain({ capabilities }: { capabilities: string[] }) {
  const pathname = usePathname()
  const visibleItems = NAV_ITEMS.filter((item) => capabilities.includes(item.capability))

  return (
    <SidebarGroup>
      <SidebarMenu>
        {visibleItems.map((item) => (
          <SidebarMenuItem key={item.url}>
            <SidebarMenuButton
              asChild
              tooltip={item.title}
              isActive={
                item.url === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname === item.url || pathname.startsWith(item.url + "/")
              }
            >
              <Link href={item.url}>
                <item.icon />
                <span>{item.title}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
