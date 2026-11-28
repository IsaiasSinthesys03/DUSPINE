"use client"

import {
  Bot,
  Building2,
  ClipboardList,
  FileText,
  Gauge,
  LayoutDashboard,
  Settings,
  TrendingUp,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react"
import { usePathname } from "next/navigation"
import Link from "next/link"

import { SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { menuFor } from "@/lib/auth/capabilities"

// El menú se arma desde las capacidades del usuario (menuFor), también para roles personalizados
const ICONS: Record<string, LucideIcon> = {
  tablero: LayoutDashboard,
  obras: Building2,
  incidencias: ClipboardList,
  avance: TrendingUp,
  carga: Upload,
  documentos: FileText,
  asistente: Bot,
  metricas: Gauge,
  equipo: Users,
  configuracion: Settings,
}

export function NavMain({ capabilities }: { capabilities: string[] }) {
  const pathname = usePathname()
  const visibleItems = menuFor(capabilities)

  return (
    <SidebarGroup>
      <SidebarMenu>
        {visibleItems.map((item) => {
          const Icon = ICONS[item.icon] ?? LayoutDashboard
          return (
            <SidebarMenuItem key={item.url}>
              <SidebarMenuButton
                asChild
                tooltip={item.title}
                isActive={item.url === "/dashboard" ? pathname === "/dashboard" : pathname === item.url || pathname.startsWith(item.url + "/")}
              >
                <Link href={item.url}>
                  <Icon />
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}
