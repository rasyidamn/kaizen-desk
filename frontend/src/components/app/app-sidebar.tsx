import { useQuery } from "@tanstack/react-query"
import { BarChart3, FileCheck2, LifeBuoy, ListChecks, ShieldAlert } from "lucide-react"
import { NavLink, useLocation } from "react-router"

import { ThemeToggle } from "@/components/app/theme-toggle"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail,
} from "@/components/ui/sidebar"
import { api } from "@/lib/api"

const NAV = [
  { to: "/cases", label: "Kasus", icon: ListChecks, badge: "open_cases" as const },
  { to: "/docs", label: "Review Dokumen", icon: FileCheck2, badge: "docs_in_review" as const },
  { to: "/metrics", label: "Ringkasan", icon: BarChart3, badge: null },
]

export function AppSidebar() {
  const { pathname } = useLocation()
  const nav = useQuery({ queryKey: ["nav"], queryFn: api.nav, refetchInterval: 30_000 })

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="Troubleshoot Copilot">
              <NavLink to="/cases">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <LifeBuoy className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-semibold">Troubleshoot Copilot</span>
                  <span className="truncate text-xs text-muted-foreground">Tim IT Support</span>
                </div>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menu</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((item) => {
                const count = item.badge && nav.data ? nav.data[item.badge] : 0
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={pathname.startsWith(item.to)} tooltip={item.label}>
                      <NavLink to={item.to}>
                        <item.icon />
                        <span>{item.label}</span>
                      </NavLink>
                    </SidebarMenuButton>
                    {count > 0 && <SidebarMenuBadge className="tabular">{count}</SidebarMenuBadge>}
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-start gap-2 rounded-md border border-dashed p-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>Data dummy. AI hanya menyarankan; keputusan dan perintah dijalankan oleh IT.</span>
        </div>
        <ThemeToggle />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
