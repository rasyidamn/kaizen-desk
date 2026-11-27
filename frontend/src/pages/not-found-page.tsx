import { SearchX } from "lucide-react"
import { Link } from "react-router"

import { PageBody, PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/states"
import { Button } from "@/components/ui/button"

export function NotFoundPage() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Tidak ditemukan" }]} />
      <PageBody>
        <EmptyState icon={SearchX} title="Halaman tidak ditemukan"
          action={<Button asChild variant="outline"><Link to="/cases">Ke daftar kasus</Link></Button>} />
      </PageBody>
    </>
  )
}
