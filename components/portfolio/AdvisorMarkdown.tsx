"use client"

import React from "react"

export interface AdvisorMarkdownProps {
  content: string
}

/**
 * Lightweight, safe (no dangerouslySetInnerHTML) conversational Markdown renderer
 * supporting bold figures/tickers, italics, inline code, headings, lists, callouts,
 * and responsive Markdown comparison tables.
 */
export function AdvisorMarkdown({ content }: AdvisorMarkdownProps) {
  const blocks = React.useMemo(() => parseBlocks(content), [content])

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-foreground/95">
      {blocks.map((block, idx) => renderBlock(block, idx))}
    </div>
  )
}

type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "code"; code: string }
  | { type: "hr" }

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes("|")) return false
  const cells = splitTableRow(trimmed)
  if (cells.length === 0) return false
  return cells.every((c) => /^:?-{2,}:?$/.test(c.trim()))
}

function splitTableRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith("|")) s = s.slice(1)
  if (s.endsWith("|")) s = s.slice(0, -1)
  return s.split("|").map((c) => c.trim())
}

function parseBlocks(raw: string): MarkdownBlock[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n")
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push({ type: "code", code: codeLines.join("\n") })
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" })
      i++
      continue
    }

    // Heading
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4
      blocks.push({
        type: "heading",
        level,
        text: headingMatch[2].replace(/\s+#+\s*$/, "").trim(),
      })
      i++
      continue
    }

    // GFM pipe table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length) {
        const rowTrim = lines[i].trim()
        if (!rowTrim || !rowTrim.includes("|")) break
        if (isTableSeparator(rowTrim)) {
          i++
          continue
        }
        rows.push(splitTableRow(rowTrim))
        i++
      }
      blocks.push({ type: "table", headers, rows })
      continue
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""))
        i++
      }
      blocks.push({ type: "blockquote", lines: quoteLines })
      continue
    }

    // Unordered list
    if (/^([-*•])\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^([-*•])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([-*•])\s+/, ""))
        i++
      }
      blocks.push({ type: "ul", items })
      continue
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""))
        i++
      }
      blocks.push({ type: "ol", items })
      continue
    }

    // Paragraph: collect contiguous normal text lines
    const paraLines: string[] = [trimmed]
    i++
    while (i < lines.length) {
      const nextTrim = lines[i].trim()
      if (
        !nextTrim ||
        nextTrim.startsWith("```") ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        /^(#{1,4})\s+/.test(nextTrim) ||
        nextTrim.startsWith(">") ||
        /^([-*•])\s+/.test(nextTrim) ||
        /^\d+[.)]\s+/.test(nextTrim) ||
        (nextTrim.includes("|") &&
          i + 1 < lines.length &&
          isTableSeparator(lines[i + 1]))
      ) {
        break
      }
      paraLines.push(nextTrim)
      i++
    }
    blocks.push({ type: "paragraph", lines: paraLines })
  }

  return blocks
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  // Tokenize `code`, **bold**, __bold__, and *italic*
  const tokenRegex =
    /(`[^`]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\s][^*\n]*?\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let tokenIdx = 0

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const k = `${keyPrefix}-t-${tokenIdx++}`
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={k}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      nodes.push(
        <strong key={k} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={k} className="italic">
          {token.slice(1, -1)}
        </em>
      )
    } else {
      nodes.push(token)
    }
    lastIndex = tokenRegex.lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes
}

function renderBlock(block: MarkdownBlock, key: number): React.ReactNode {
  switch (block.type) {
    case "heading": {
      const cls =
        block.level <= 2
          ? "pt-1 text-sm font-bold tracking-tight text-foreground"
          : "pt-0.5 text-[13px] font-semibold text-foreground"
      return (
        <h4 key={key} className={cls}>
          {renderInline(block.text, `h-${key}`)}
        </h4>
      )
    }
    case "paragraph":
      return (
        <p key={key} className="leading-relaxed">
          {block.lines.map((line, li) => (
            <React.Fragment key={li}>
              {li > 0 ? <br /> : null}
              {renderInline(line, `p-${key}-${li}`)}
            </React.Fragment>
          ))}
        </p>
      )
    case "ul":
      return (
        <ul key={key} className="list-disc space-y-1.5 pl-5">
          {block.items.map((item, ii) => (
            <li key={ii} className="leading-relaxed">
              {renderInline(item, `ul-${key}-${ii}`)}
            </li>
          ))}
        </ul>
      )
    case "ol":
      return (
        <ol key={key} className="list-decimal space-y-1.5 pl-5">
          {block.items.map((item, ii) => (
            <li key={ii} className="leading-relaxed">
              {renderInline(item, `ol-${key}-${ii}`)}
            </li>
          ))}
        </ol>
      )
    case "blockquote":
      return (
        <blockquote
          key={key}
          className="rounded-r-md border-l-2 border-amber-500/60 bg-amber-500/5 py-1.5 pl-3 pr-2 text-xs leading-relaxed text-muted-foreground"
        >
          {block.lines.map((line, li) => (
            <React.Fragment key={li}>
              {li > 0 ? <br /> : null}
              {renderInline(line, `bq-${key}-${li}`)}
            </React.Fragment>
          ))}
        </blockquote>
      )
    case "table":
      return (
        <div
          key={key}
          className="my-2 overflow-x-auto rounded-lg border border-border/70 bg-background/60"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/50">
                {block.headers.map((header, hi) => (
                  <th
                    key={hi}
                    className="whitespace-nowrap px-2.5 py-2 font-semibold text-foreground"
                  >
                    {renderInline(header, `th-${key}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {block.rows.map((row, ri) => (
                <tr key={ri} className="hover:bg-muted/25">
                  {block.headers.map((_, ci) => (
                    <td
                      key={ci}
                      className="px-2.5 py-1.5 align-top tabular-nums text-foreground/90"
                    >
                      {renderInline(row[ci] ?? "", `td-${key}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case "code":
      return (
        <pre
          key={key}
          className="overflow-x-auto rounded-lg border border-border/60 bg-muted/40 p-2.5 font-mono text-xs"
        >
          <code>{block.code}</code>
        </pre>
      )
    case "hr":
      return <hr key={key} className="my-2 border-border/50" />
  }
}

