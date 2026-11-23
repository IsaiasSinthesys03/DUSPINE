import * as React from "react"
import Link from "next/link"

import { NavMain } from "@/components/layout/nav-main"
import { NavUser } from "@/components/layout/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { getCurrentUserContext } from "@/lib/auth/permissions"

export async function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const ctx = await getCurrentUserContext()

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/dashboard">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground font-bold text-sm">
                  D
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Duspine</span>
                  <span className="truncate text-xs text-sidebar-foreground/60">Control de obra</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain capabilities={ctx?.capabilities ?? []} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={{ name: ctx?.fullName ?? "Usuario", role: ctx?.role ?? "" }} />
      </SidebarFooter>
    </Sidebar>
  )
}
