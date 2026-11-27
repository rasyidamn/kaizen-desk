import { Navigate, Route, Routes } from "react-router"

import { AppLayout } from "@/components/app/app-layout"
import { CasesPage } from "@/pages/cases-page"
import { CasePage } from "@/pages/case-page"
import { DocReviewPage } from "@/pages/doc-review-page"
import { DocsPage } from "@/pages/docs-page"
import { MetricsPage } from "@/pages/metrics-page"
import { NotFoundPage } from "@/pages/not-found-page"

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/cases" replace />} />
        <Route path="cases" element={<CasesPage />} />
        <Route path="cases/:id" element={<CasePage />} />
        <Route path="docs" element={<DocsPage />} />
        <Route path="docs/:id" element={<DocReviewPage />} />
        <Route path="metrics" element={<MetricsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
