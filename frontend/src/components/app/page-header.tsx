import { Fragment, type ReactNode } from "react"
import { Link } from "react-router"

import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export interface Crumb { label: string; to?: string }

/** Bar atas setiap halaman: tombol sidebar, breadcrumb, aksi di kanan.
 *  `title` (opsional) tampil sebagai item terakhir breadcrumb, mis. judul kasus + badge. */
export function PageHeader({ crumbs, title, actions }: { crumbs: Crumb[]; title?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 !h-4 self-center" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((c, i) => (
            <Fragment key={i}>
              {i > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem className="min-w-0">
                {c.to ? (
                  <BreadcrumbLink asChild><Link to={c.to}>{c.label}</Link></BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="truncate">{c.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
          {title && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0 flex-1">{title}</BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}

export function PageBody({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <main className={`mx-auto w-full flex-1 p-4 md:p-6 ${wide ? "max-w-[1600px]" : "max-w-6xl"}`}>{children}</main>
}
