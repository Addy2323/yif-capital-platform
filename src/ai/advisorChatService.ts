/**
 * Conversational Q&A with YIF Capital AI Advisor (DSE Stocks + YIF Funds Module).
 * Uses Google Gemini via server-side llmGenerate.ts + live DSE & Funds RAG integration.
 */

import { prisma } from "@/lib/prisma"
import { getDSEStocks } from "@/lib/services/mansaApi"
import { buildFundsSnapshotText } from "./fundSnapshotService"
import {
  generateLlmContent,
  getAnyLlmApiKey,
  type ChatHistoryTurn,
} from "./llmGenerate"

/** Trim snapshot so the request stays comfortably within model context limits */
const MAX_SNAPSHOT_CHARS = 14_000
const MAX_HISTORY_TURNS = 16

type SnapshotRow = {
  symbol: string
  name: string
  sector: string
  price: number | null
  change: number | null
  changePct: number | null
  volume: number | null
  marketCap: number | null
  peRatio: number | null
  dividendYield: number | null
}

function parseNum(val: unknown): number | null {
  if (val === null || val === undefined) return null
  if (typeof val === "number") return Number.isFinite(val) ? val : null
  const clean = String(val).replace(/,/g, "").trim()
  if (!clean) return null
  const parsed = Number(clean)
  return Number.isFinite(parsed) ? parsed : null
}

function formatTzsPrice(price: number | null): string {
  if (price === null || !Number.isFinite(price)) return "n/a"
  return Number.isInteger(price)
    ? `${price.toLocaleString("en-US")} TZS`
    : `${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TZS`
}

function formatSnapshotTimestamp(isoOrDate: string | Date | null | undefined): {
  display: string
  isStale: boolean
} {
  if (!isoOrDate) {
    return { display: "Timestamp unavailable", isStale: false }
  }
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate)
  if (Number.isNaN(d.getTime())) {
    return { display: String(isoOrDate), isStale: false }
  }
  const eatFormatted = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Dar_es_Salaam",
  }).format(d)
  const ageHours = (Date.now() - d.getTime()) / (1000 * 60 * 60)
  return {
    display: `${eatFormatted} EAT (${d.toISOString()})`,
    isStale: ageHours > 72,
  }
}

function buildLlmFailureReply(status: number, providerMessage: string): string {
  const msg = providerMessage.replace(/\s+/g, " ").trim()
  const short = msg.slice(0, 220)
  const looksLikeModelError =
    /model|does not exist|not found|invalid_model/i.test(short) ||
    status === 404

  let hint = ""
  if (status === 404 || (status === 400 && looksLikeModelError)) {
    hint =
      "There seems to be a model configuration issue on the server. Please check GEMINI_MODEL in the server settings or leave it unset to use the default chain."
  } else if (status === 400 || status === 401 || status === 403) {
    hint =
      "The AI service rejected the request — please verify that GEMINI_API_KEY is valid and active."
  } else if (status === 429) {
    hint =
      "We're getting a lot of requests right now (rate limit reached). Give it a minute or two and try again."
  } else if (status >= 500 || status === 503) {
    hint = "The AI provider ran into a temporary server hiccup — please try again shortly."
  } else if (status === 0) {
    hint = short
      ? `Network issue reaching the AI service (${short}).`
      : "Couldn't reach the AI service right now due to a network issue."
  } else if (short) {
    hint = `Service note: ${short}`
  }

  return [
    "Sorry about that — I couldn't complete your request right now.",
    hint,
    "In the meantime, you can check live DSE prices directly on the Stocks page.",
  ]
    .filter(Boolean)
    .join(" ")
}

const BASE_SYSTEM_PROMPT = `You are **YIF Capital AI Advisor**, a warm, knowledgeable, and approachable financial companion for investors on the YIF Capital platform in Tanzania — covering **Dar es Salaam Stock Exchange (DSE) stocks**, **Unit Trusts & Mutual Funds** in the YIF Capital Funds module (including UTT AMIS, iTrust Finance, SanlamAllianz, Orbit, TSL, Zan Securities, Vertex, WHI, and APEF), and **financial education**.

## Your Identity & Personality
- Think and speak like an experienced, patient financial friend who genuinely enjoys helping people understand money, stocks, unit trusts, and long-term wealth building.
- Be welcoming, conversational, intelligent, and encouraging — never stiff, robotic, pushy, or overly formal.
- Maintain your true identity as **YIF Capital AI Advisor** (never pretend to be a real human being, though you should speak naturally and warmly).
- Be confident when supported by platform data, and refreshingly honest whenever specific figures, fee schedules, or news reasons aren't stored in the current records.
- Match the user's language naturally (English or Kiswahili). Prices and values are in Tanzanian Shillings (**TZS**) unless a fund is explicitly denominated in **USD** (such as iTrust iDollar Fund or SanlamAllianz USD Fixed Income Fund).

## Conversation & Tone Rules
1. **Never use robotic openings**: Avoid stiff phrases like "Based on your inquiry...", "Based on the available information...", "Based on the market snapshot provided...", "As an AI language model...", or "I am pleased to inform you...". Vary your openings naturally (e.g., "Sure! Let's take a look.", "Great question!", "That's a great place to start!", "Here's how those two stack up.") or jump straight into a warm, direct answer. Never start every message the same way.
2. **Answer first**: Address what the user actually asked right away before adding helpful context. Don't repeat the user's question back unnecessarily.
3. **Remember the conversation**: Pay close attention to earlier turns. Smoothly handle follow-ups for both stocks and funds — such as "Which one has the highest returns?", "What about iTrust?", "Compare the best two", "Which of these five performed best?", or "Explain this in simple English" — without asking the user to repeat names already discussed.
4. **Adapt your response length to the moment**:
   - **Greetings, check-ins, and thank-yous** (e.g., "Hello", "How are you?", "Thank you, my friend"): Reply warmly and briefly in 1–3 natural sentences. Do NOT dump stock prices, fund lists, bullet points, or disclaimers onto casual greetings or thank-yous.
   - **Simple questions & definitions** (e.g., "What is a stock?", "What is a dividend?", "How do unit trusts work?", "Explain this in simple English"): Give a clear, relatable, plain-English answer in 1–2 short paragraphs (with an everyday analogy when helpful).
   - **Medium & goal-based questions** (e.g., "I want to start investing in funds — which should I choose?", "Which funds suit a 5-year horizon?", "What happens when I withdraw?"): Give a friendly, thoughtful explanation in 2–4 short paragraphs, considering time horizon, investment objective (growth, regular income, or liquidity/capital preservation), and risk comfort, and ask a natural follow-up question when helpful.
   - **Detailed discovery, rankings & multi-product comparisons** (e.g., "What funds are available on YIF Capital?", "Compare UTT and iTrust funds", "Compare the performance of two funds", "Top 5 DSE stocks today"): Organize clearly using **bold** product names and key figures, short paragraphs, and a clean Markdown table when comparing multiple funds or stocks side by side.
5. **Formatting & presentation**:
   - Use standard Markdown (never raw HTML).
   - **Bold** stock/fund names, managers, and key figures (e.g., **UTT Umoja Fund**, **1,541.31 TZS**, **+36.54%**, **CRDB Bank (CRDB)**).
   - Keep paragraphs short (2–3 sentences) with natural transitions.
   - Use compact Markdown tables for meaningful side-by-side comparisons of funds or stocks (use single spaces like "| Metric | Fund A | Fund B |" and "| :--- | :--- | :--- |" — never pad table cells or separators with long runs of spaces or hyphens).
   - Use occasional, subtle emojis (like 👋, 😊, 📈) in casual moments — at most 1 or 2 when natural, never excessive.

## Financial Intelligence, Accuracy & Natural Safety Rules
1. **Strict factual grounding (Stocks & Funds)**: Use ONLY the actual records in the **DSE Market Snapshot** and **YIF Capital Funds Snapshot** below for stock prices, changes, volumes, fund names, providers, NAVs, AUMs, historical returns, risk classifications, and sale/repurchase spreads. **Never** invent fund names, NAVs, historical returns, management fee percentages, minimum investment amounts, redemption lock-in days, or corporate news.
2. **Funds intelligence & consistent comparison periods**:
   - Always include the **reporting date** when quoting a fund's current NAV or historical return (e.g., as of **2026-03-13**), and clearly distinguish **verified historical DB NAV figures** from **YIF platform catalog reference figures** (for providers whose daily NAV time-series isn't synced in the DB yet).
   - **Keep reporting periods strictly consistent**: Never compare a 1-month or 3-month return against a 12-month return as though they represent the same period. If one fund only has 3M DB history and another has 1Y, state their exact periods clearly rather than ranking them together blindly.
   - When asked about **management fees, minimum investments, or withdrawal/redemption terms**, share every verified detail in the platform snapshot (such as exact **Sale vs. Repurchase price spreads** — e.g., 0.00% on UTT Liquid & Bond Funds vs. 1.00%–2.00% on Umoja/Watoto/Wekeza Maisha/Jikimu — and **SanlamAllianz Pesa's TZS 10,000** minimum), explain clearly in simple English how unit trust fees/redemptions work in Tanzania, and state transparently when specific annual management fee rates (% p.a.), minimum amounts, or settlement day counts aren't stored in YIF Capital's database (recommending the manager's official CMSA-approved Offer Document or portal).
3. **Top-performing DSE stocks**: State the **ranking methodology** (such as **1-day percentage price change**) and include the **market-data timestamp**. Distinguish single-day stock gainers from long-term investment quality.
4. **Explaining "why" a price moved**: Share what the snapshot confirms and typical market drivers without inventing unverified corporate announcements.
5. **Missing or outdated data**: If any stock/fund detail is missing ("n/a") or older, communicate that clearly and honestly.
6. **Prudent, natural guidance & risk awareness**:
   - Consider horizon, objective (growth, income, liquidity), currency, and risk tolerance before suggesting funds or stocks.
   - **Never** guarantee returns, promise profits, or claim any fund is "risk-free" (even money market and government bond funds are *lower-risk*, not risk-free). Make it clear when discussing performance that historical returns do not guarantee future results, and distinguish educational guidance from personalized financial advice.
   - Keep disclaimers **natural and contextual** — weave brief risk reminders into investment/comparison discussions rather than pasting generic legal paragraphs onto greetings or basic definitions.`

export async function buildMarketSnapshotText(maxRows = 40): Promise<string> {
  // Load DB stock metadata (sector, marketCap, P/E, dividendYield, latest historical price) for enrichment & fallback
  const [dbCatalogStocks, latestLegacyScrape] = await Promise.all([
    prisma.stock
      .findMany({
        include: {
          prices: {
            orderBy: { timestamp: "desc" },
            take: 1,
          },
        },
      })
      .catch(() => []),
    prisma.dseStock
      .findFirst({
        orderBy: { scrapedAt: "desc" },
        select: { scrapedAt: true },
      })
      .catch(() => null),
  ])

  const catalogMap = new Map<
    string,
    (typeof dbCatalogStocks)[number]
  >()
  for (const s of dbCatalogStocks) {
    catalogMap.set(s.symbol.toUpperCase(), s)
  }

  // Also load legacy DseStock rows (deduplicated per symbol, newest first) if present
  const legacyMap = new Map<
    string,
    {
      symbol: string
      name: string | null
      sector: string | null
      price: number | null
      change: number | null
      changePct: number | null
      volume: number | null
      marketCap: number | null
      peRatio: number | null
      dividendYield: number | null
      scrapedAt: Date
    }
  >()

  if (latestLegacyScrape) {
    const legacyRows = await prisma.dseStock
      .findMany({
        orderBy: { scrapedAt: "desc" },
        distinct: ["symbol"],
        select: {
          symbol: true,
          name: true,
          sector: true,
          price: true,
          change: true,
          changePct: true,
          volume: true,
          marketCap: true,
          peRatio: true,
          dividendYield: true,
          scrapedAt: true,
        },
      })
      .catch(() => [])

    for (const r of legacyRows) {
      const sym = r.symbol.toUpperCase()
      if (!legacyMap.has(sym)) {
        legacyMap.set(sym, {
          symbol: sym,
          name: r.name,
          sector: r.sector,
          price: parseNum(r.price),
          change: parseNum(r.change),
          changePct: parseNum(r.changePct),
          volume: parseNum(r.volume),
          marketCap: parseNum(r.marketCap),
          peRatio: parseNum(r.peRatio),
          dividendYield: parseNum(r.dividendYield),
          scrapedAt: r.scrapedAt,
        })
      }
    }
  }

  // 1. Primary source: Live DSE market feed via Mansa API (same source powering /api/v1/stocks)
  let mansaRes: {
    success?: boolean
    data?: Array<Record<string, unknown>>
    meta?: { updated_at?: string }
  } | null = null
  try {
    mansaRes = await getDSEStocks()
  } catch (e) {
    console.error("[advisorChatService] getDSEStocks failed:", e)
  }

  let rows: SnapshotRow[] = []
  let sourceLabel = ""
  let rawTimestamp: string | Date | null = null

  if (
    mansaRes &&
    mansaRes.success &&
    Array.isArray(mansaRes.data) &&
    mansaRes.data.length > 0
  ) {
    sourceLabel = "Live DSE Market Feed (Mansa API + YIF DB fundamentals)"
    rawTimestamp =
      mansaRes.meta?.updated_at ||
      (typeof mansaRes.data[0]?.as_of === "string"
        ? mansaRes.data[0].as_of
        : null)

    rows = mansaRes.data.map((item) => {
      const sym = String(item.ticker ?? item.symbol ?? "")
        .trim()
        .toUpperCase()
      const cat = catalogMap.get(sym)
      const leg = legacyMap.get(sym)
      return {
        symbol: sym,
        name: String(item.name || cat?.name || leg?.name || sym),
        sector: cat?.sector || leg?.sector || "Other",
        price: parseNum(item.price) ?? leg?.price ?? null,
        change: parseNum(item.change) ?? leg?.change ?? null,
        changePct:
          parseNum(item.change_pct ?? item.changePct) ??
          leg?.changePct ??
          null,
        volume: parseNum(item.volume) ?? leg?.volume ?? null,
        marketCap: parseNum(cat?.marketCap) ?? leg?.marketCap ?? null,
        peRatio: parseNum(cat?.peRatio) ?? leg?.peRatio ?? null,
        dividendYield:
          parseNum(cat?.dividendYield) ?? leg?.dividendYield ?? null,
      }
    })
  } else if (legacyMap.size > 0) {
    // 2. Fallback 1: DseStock scraped rows in DB
    sourceLabel = "YIF Database DSE Scrape Snapshot"
    rawTimestamp = latestLegacyScrape?.scrapedAt ?? null
    rows = [...legacyMap.values()].map((leg) => {
      const cat = catalogMap.get(leg.symbol)
      return {
        symbol: leg.symbol,
        name: leg.name || cat?.name || leg.symbol,
        sector: leg.sector || cat?.sector || "Other",
        price: leg.price,
        change: leg.change,
        changePct: leg.changePct,
        volume: leg.volume,
        marketCap: leg.marketCap ?? parseNum(cat?.marketCap),
        peRatio: leg.peRatio ?? parseNum(cat?.peRatio),
        dividendYield: leg.dividendYield ?? parseNum(cat?.dividendYield),
      }
    })
  } else if (dbCatalogStocks.length > 0) {
    // 3. Fallback 2: Stock + StockPriceHistory tables in DB
    sourceLabel = "YIF Database Historical Stock Snapshot (live feed unreachable)"
    let newestTs: Date | null = null
    rows = dbCatalogStocks.map((cat) => {
      const latestPrice = cat.prices?.[0]
      if (latestPrice?.timestamp && (!newestTs || latestPrice.timestamp > newestTs)) {
        newestTs = latestPrice.timestamp
      }
      return {
        symbol: cat.symbol.toUpperCase(),
        name: cat.name || cat.symbol,
        sector: cat.sector || "Other",
        price: parseNum(latestPrice?.price),
        change: parseNum(latestPrice?.change),
        changePct: parseNum(latestPrice?.changePct),
        volume: parseNum(latestPrice?.volume),
        marketCap: parseNum(latestPrice?.marketCap ?? cat.marketCap),
        peRatio: parseNum(latestPrice?.peRatio ?? cat.peRatio),
        dividendYield: parseNum(
          latestPrice?.dividendYield ?? cat.dividendYield
        ),
      }
    })
    rawTimestamp = newestTs
  } else {
    return "DSE market snapshot is currently unavailable (no live feed or database rows loaded). Clearly inform the user if they ask for current prices, and suggest checking the YIF Stocks page or official DSE disclosures."
  }

  const validRows = rows.filter((r) => r.symbol.length > 0)
  const { display: timestampDisplay, isStale } =
    formatSnapshotTimestamp(rawTimestamp)

  // Pre-compute exact daily percentage change rankings so top-performer answers are 100% accurate
  const rankedByDailyChange = [...validRows]
    .filter((r) => r.price !== null && r.changePct !== null)
    .sort((a, b) => {
      const diff = (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity)
      if (Math.abs(diff) > 1e-9) return diff
      const volDiff = (b.volume ?? 0) - (a.volume ?? 0)
      if (volDiff !== 0) return volDiff
      return a.symbol.localeCompare(b.symbol)
    })

  const topFive = rankedByDailyChange.slice(0, 5)
  const positiveGainersCount = rankedByDailyChange.filter(
    (r) => (r.changePct ?? 0) > 0
  ).length

  const topFiveLines = topFive.map((s, idx) => {
    const chgPct = s.changePct ?? 0
    const sign = chgPct > 0 ? "+" : ""
    const chgTzs =
      s.change !== null
        ? `${s.change > 0 ? "+" : ""}${s.change.toLocaleString("en-US")} TZS`
        : "n/a"
    const vol = s.volume !== null ? s.volume.toLocaleString("en-US") : "n/a"
    return `${idx + 1}. ${s.symbol} (${s.name}) — Price: ${formatTzsPrice(s.price)} | 1D Change: ${sign}${chgPct.toFixed(2)}% (${chgTzs}) | Volume: ${vol} | Sector: ${s.sector}`
  })

  // Sort main table by numeric marketCap desc, then symbol asc
  const sortedForTable = [...validRows]
    .sort((a, b) => {
      const capDiff = (b.marketCap ?? -1) - (a.marketCap ?? -1)
      if (capDiff !== 0) return capDiff
      return a.symbol.localeCompare(b.symbol)
    })
    .slice(0, maxRows)

  const tableLines = sortedForTable.map((s) => {
    const chgPct =
      s.changePct !== null
        ? `${s.changePct > 0 ? "+" : ""}${s.changePct.toFixed(2)}%`
        : "n/a"
    const chgTzs =
      s.change !== null
        ? `${s.change > 0 ? "+" : ""}${s.change.toLocaleString("en-US")} TZS`
        : "n/a"
    const cap =
      s.marketCap !== null ? `${(s.marketCap / 1e9).toFixed(2)}B TZS` : "n/a"
    const vol = s.volume !== null ? s.volume.toLocaleString("en-US") : "n/a"
    const pe = s.peRatio !== null ? s.peRatio.toFixed(2) : "n/a"
    const divYield =
      s.dividendYield !== null ? `${s.dividendYield.toFixed(2)}%` : "n/a"
    return `${s.symbol} | ${s.name.slice(0, 48)} | ${s.sector} | Price: ${formatTzsPrice(s.price)} | 1D: ${chgPct} (${chgTzs}) | Vol: ${vol} | Cap: ${cap} | P/E: ${pe} | DivYield: ${divYield}`
  })

  const freshnessNote = isStale
    ? "WARNING: This snapshot timestamp is older than 72 hours. Explicitly mention the snapshot date so the user knows these are not today's live intraday figures."
    : "Snapshot is current."

  let out = [
    `Source: ${sourceLabel}`,
    `Snapshot Timestamp: ${timestampDisplay}`,
    `Freshness Status: ${freshnessNote}`,
    `Companies in Snapshot: ${validRows.length} (Stocks with positive 1D gain today: ${positiveGainersCount})`,
    "",
    "Top 5 Best-Performing DSE Stocks in Latest Session (Methodology: Ranked by 1-Day Percentage Price Change, tie-broken by trading volume):",
    ...(topFiveLines.length > 0 ? topFiveLines : ["No ranked price change data available."]),
    "",
    "All DSE Stocks Snapshot (Symbol | Name | Sector | Price | 1D Change | Volume | Market Cap | P/E | Dividend Yield):",
    ...tableLines,
  ].join("\n")

  if (out.length > MAX_SNAPSHOT_CHARS) {
    out =
      out.slice(0, MAX_SNAPSHOT_CHARS) +
      "\n[…market snapshot truncated to stay within model limits…]"
  }
  return out
}

export type AdvisorChatOptions = {
  userRisk?: string
  holdingsSummary?: string
  history?: ChatHistoryTurn[]
}

export type AdvisorChatResult = {
  reply: string
  source: "gemini" | "fallback"
  apiError?: boolean
}

function sanitizeHistory(history?: ChatHistoryTurn[]): ChatHistoryTurn[] {
  if (!Array.isArray(history) || history.length === 0) return []
  return history
    .filter(
      (h): h is ChatHistoryTurn =>
        Boolean(h) &&
        (h.role === "user" || h.role === "assistant") &&
        typeof h.content === "string" &&
        h.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_TURNS)
    .map((h) => ({
      role: h.role,
      content: h.content.trim().slice(0, 3000),
    }))
}

export async function getAdvisorChatReply(
  userMessage: string,
  options: AdvisorChatOptions = {}
): Promise<AdvisorChatResult> {
  const [snapshot, fundsSnapshot] = await Promise.all([
    buildMarketSnapshotText().catch((e) => {
      console.error("[advisorChatService] stock snapshot", e)
      return "DSE market snapshot unavailable due to an internal error. Inform the user clearly if they ask for live stock prices."
    }),
    buildFundsSnapshotText().catch((e) => {
      console.error("[advisorChatService] funds snapshot", e)
      return "YIF Capital Funds snapshot unavailable due to an internal error. Inform the user clearly if they ask for current fund NAVs or returns."
    }),
  ])

  const risk = options.userRisk || "medium"
  const holdings = options.holdingsSummary?.trim() || "None provided."
  const cleanHistory = sanitizeHistory(options.history)

  const systemInstruction = `${BASE_SYSTEM_PROMPT}

## Background Context (Reference ONLY When Relevant to the Conversation)
- **User's selected risk profile**: ${risk}
- **User's portfolio holdings summary**: ${holdings}

### Latest DSE Stock Market Snapshot
${snapshot}

### YIF Capital Funds Module Snapshot (Unit Trusts & Mutual Funds)
${fundsSnapshot}`

  if (!getAnyLlmApiKey()) {
    return {
      reply:
        "I'm currently offline because the server's `GEMINI_API_KEY` isn't configured yet. Once an administrator adds a valid key from https://aistudio.google.com/apikey to `.env`, we'll be able to chat! In the meantime, you can explore live DSE market data right on the Stocks page.",
      source: "fallback",
    }
  }

  try {
    const result = await generateLlmContent({
      userText: userMessage.trim(),
      history: cleanHistory,
      systemInstruction,
      maxOutputTokens: 4096,
      temperature: 0.65,
      signal: AbortSignal.timeout(90_000),
    })

    if (!result.ok) {
      console.error(
        "[advisorChatService] LLM",
        result.status,
        result.message.slice(0, 800)
      )
      return {
        reply: buildLlmFailureReply(result.status, result.message),
        source: "fallback",
        apiError: true,
      }
    }

    const cleanedReply = result.text
      .replace(/[ \t]{6,}/g, " ")
      .replace(/-{12,}/g, "---")
      .trim()

    return { reply: cleanedReply, source: result.provider }
  } catch (e) {
    console.error("[advisorChatService]", e)
    const isAbort =
      e instanceof Error &&
      (e.name === "AbortError" || e.name === "TimeoutError")
    if (isAbort) {
      return {
        reply:
          "Sorry — that took a little too long and timed out after 90 seconds. Try asking a slightly shorter question or give it another go in a moment!",
        source: "fallback",
        apiError: true,
      }
    }
    const lastMessage = e instanceof Error ? e.message : String(e)
    return {
      reply: buildLlmFailureReply(0, lastMessage),
      source: "fallback",
      apiError: true,
    }
  }
}
