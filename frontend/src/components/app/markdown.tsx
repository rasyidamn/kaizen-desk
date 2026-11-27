import { Children, isValidElement, type ReactNode } from "react"
import ReactMarkdown from "react-markdown"
import rehypeSanitize from "rehype-sanitize"
import remarkGfm from "remark-gfm"

import { CodeBlock } from "@/components/app/code-block"
import { cn } from "@/lib/utils"

/** Markdown aman: HTML mentah tidak pernah dirender (tanpa rehype-raw), lalu disanitasi; link javascript: dibuang. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("text-sm leading-relaxed break-words [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-0.5 [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_table]:my-2 [&_table]:text-xs [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_hr]:my-4", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">{children}</a>
          ),
          // ```blok``` → <pre><code>…</code></pre>: selalu CodeBlock (dengan tombol salin)
          pre: ({ children }) => {
            const child = Children.toArray(children)[0]
            const raw = isValidElement<{ children?: ReactNode }>(child) ? child.props.children : children
            return <CodeBlock code={String(raw ?? "").replace(/\n$/, "")} className="my-2" />
          },
          code: ({ children }) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{children}</code>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
