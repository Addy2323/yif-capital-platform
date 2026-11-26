import { NextRequest, NextResponse } from "next/server"
import { getAdvisorChatReply } from "@/src/ai/advisorChatService"
import type { ChatHistoryTurn } from "@/src/ai/llmGenerate"
import { requirePremiumForApi } from "@/lib/premium-access-server"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const MAX_LEN = 2500
const MAX_HISTORY_ITEMS = 16
const MAX_HISTORY_ITEM_LEN = 3000

function parseHistory(raw: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(raw)) return []
  const turns: ChatHistoryTurn[] = []
  for (const item of raw.slice(-MAX_HISTORY_ITEMS)) {
    if (!item || typeof item !== "object") continue
    const role = (item as { role?: unknown }).role
    const content = (item as { content?: unknown }).content
    if (
      (role === "user" || role === "assistant") &&
      typeof content === "string" &&
      content.trim().length > 0
    ) {
      turns.push({
        role,
        content: content.trim().slice(0, MAX_HISTORY_ITEM_LEN),
      })
    }
  }
  return turns
}

export async function POST(request: NextRequest) {
  try {
    const access = await requirePremiumForApi()
    if (!access.ok) {
      return NextResponse.json(access.body, { status: access.status })
    }

    const body = await request.json().catch(() => ({}))
    const message =
      typeof body.message === "string" ? body.message.trim() : ""
    const userRiskRaw =
      typeof body.userRisk === "string" ? body.userRisk : "medium"
    const userRisk = ["low", "medium", "high"].includes(
      userRiskRaw.toLowerCase()
    )
      ? userRiskRaw.toLowerCase()
      : "medium"
    const holdingsSummary =
      typeof body.holdingsSummary === "string"
        ? body.holdingsSummary.slice(0, 800)
        : undefined
    const history = parseHistory(body.history)

    if (!message || message.length < 2) {
      return NextResponse.json(
        { success: false, error: "Enter a question (at least 2 characters)." },
        { status: 400 }
      )
    }
    if (message.length > MAX_LEN) {
      return NextResponse.json(
        {
          success: false,
          error: `Question is too long (max ${MAX_LEN} characters).`,
        },
        { status: 400 }
      )
    }

    const result = await getAdvisorChatReply(message, {
      userRisk,
      holdingsSummary,
      history,
    })

    return NextResponse.json({
      success: true,
      data: {
        reply: result.reply,
        source: result.source,
        apiError: result.apiError,
      },
    })
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Request failed"
    console.error("[ai-advisor-chat]", error)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
