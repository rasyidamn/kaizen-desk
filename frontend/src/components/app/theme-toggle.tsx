import { Monitor, Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"

const LABEL: Record<string, string> = { light: "Terang", dark: "Gelap", system: "Ikuti sistem" }

export function ThemeToggle() {
  const { theme = "system", setTheme, resolvedTheme } = useTheme()
  const Icon = theme === "system" ? Monitor : resolvedTheme === "dark" ? Moon : Sun
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton tooltip="Tema">
              <Icon />
              <span>Tema: {LABEL[theme] ?? theme}</span>
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end" className="w-44">
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="light"><Sun /> Terang</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark"><Moon /> Gelap</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system"><Monitor /> Ikuti sistem</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
