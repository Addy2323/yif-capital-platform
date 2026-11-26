import "server-only"

/**
 * Server-side Retrieval-Augmented Generation (RAG) snapshot builder
 * for the YIF Capital Funds Module.
 *
 * Combines:
 * 1. PostgreSQL Prisma records (`Fund`, `Manager`, `FundDailySummary` — 15,894+ daily NAV rows)
 * 2. Scraped pipeline JSON data where present (`fund_pipeline/data/itrust.json`)
 * 3. Platform Fund Registry (`TANZANIAN_FUNDS_STATIC` / `MANAGER_DISPLAY_NAME` — 9 managers, 22 funds)
 *
 * Strictly distinguishes verified historical DB NAV records (with exact dates & horizons)
 * from platform catalog summary records, and explicitly documents what fee/minimum/redemption
 * fields exist vs. what is not stored in the database.
 */

import fs from "fs"
import path from "path"
import { prisma } from "@/lib/prisma"
import {
  TANZANIAN_FUNDS_STATIC,
  MANAGERS_VIEW_ALL_ORDER,
  MANAGER_DISPLAY_NAME,
} from "@/lib/data/tanzanian-funds"
import { FUND_TYPE_CONFIG, type FundType } from "@/lib/types/funds"

const MAX_FUND_SNAPSHOT_CHARS = 18_000
const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes server-side cache

let cachedSnapshot: { expires: number; text: string } | null = null

type DailyPoint = {
  date: Date
  dateStr: string
  nav: number
  aum: number
  salePrice: number | null
  repurchasePrice: number | null
}

type ComputedSeriesMetrics = {
  recordCount: number
  earliestDate: string
  latestDate: string
  latestNav: number
  salePrice: number | null
  repurchasePrice: number | null
  spreadPct: number | null
  aum: number | null
  ret1m: number | null
  ret3m: number | null
  ret6m: number | null
  retYtd: number | null
  ret1y: number | null
  ret3y: number | null
  ret5y: number | null
  annVolatility: number | null
  maxDrawdown: number | null
  computedRiskLevel: "LOW" | "MEDIUM" | "HIGH"
}

/** Platform-curated descriptions & documented terms from YIF Capital Fund pages (/funds, /funds/itrust, /funds/sanlam-pesa) */
const PLATFORM_FUND_DETAILS: Record<
  string,
  {
    objective: string
    documentedMinimum?: string
  }
> = {
  "utt-umoja": {
    objective:
      "Flagship balanced unit trust investing across DSE equities and fixed-income securities for medium-to-long-term capital growth.",
  },
  "utt-wekeza-maisha": {
    objective:
      "Long-term life-savings and investment balanced scheme combining wealth accumulation over a multi-year horizon.",
  },
  "utt-watoto": {
    objective:
      "Balanced long-term savings and education fund tailored for children's future milestones.",
  },
  "utt-jikiku": {
    objective:
      "Income-oriented scheme designed to provide periodic income distributions alongside capital preservation and moderate growth.",
  },
  "utt-liquid": {
    objective:
      "High-liquidity money market fund focused on capital preservation, competitive short-term yields, and easy access with zero entry/exit spread.",
  },
  "utt-bond": {
    objective:
      "Fixed-income bond fund investing primarily in government and corporate debt for steady income and lower volatility.",
  },
  "itrust-icash": {
    objective:
      "Highly liquid money market fund aiming for competitive short-term returns above traditional bank deposits.",
  },
  "itrust-igrowth": {
    objective:
      "Equity growth fund targeting long-term capital appreciation through diversified equity investments.",
  },
  "itrust-isave": {
    objective:
      "Savings-oriented money market fund designed to build wealth gradually through disciplined regular contributions.",
  },
  "itrust-iincome": {
    objective:
      "Income fund focused on steady income generation through interest- and dividend-paying securities.",
  },
  "itrust-iimaan": {
    objective:
      "Shariah-compliant fund investing strictly in accordance with Islamic finance principles.",
  },
  "itrust-idollar": {
    objective:
      "USD-denominated fixed-income fund offering foreign-currency diversification and capital preservation in US Dollars.",
  },
  "orbit-inuka-mm": {
    objective:
      "Money market fund focused on short-term liquidity and capital preservation in TZS.",
  },
  "orbit-inuka-dozen": {
    objective:
      "Equity index fund tracking leading listed companies for long-term capital growth.",
  },
  "zan-timiza": {
    objective:
      "Zan Securities unit trust / fixed-income offering (linked in DB to Zansec Bond / Fixed Income NAV series) focused on steady returns.",
  },
  "tsl-imara": {
    objective:
      "Equity fund targeting long-term capital appreciation in Tanzanian equities.",
  },
  "tsl-kesho": {
    objective:
      "Balanced fund blending equities and fixed-income instruments for moderate long-term growth and stability.",
  },
  "vertex-bond": {
    objective:
      "CMSA-approved fixed-income bond fund focused on secure, steady income from debt securities.",
  },
  "apef-ziada": {
    objective:
      "Income and pension-oriented collective investment scheme focused on steady long-term accumulation.",
  },
  "whi-faida": {
    objective:
      "Income fund managed by Watumishi Housing Investments (WHI Income / Faida Fund) focused on steady income and real-estate/fixed-income securities.",
  },
  "sanlam-pesa": {
    objective:
      "Highly liquid, low-risk money market fund investing in Treasury bills, corporate bonds, and short-term money market instruments (benchmark: Tanzania 91-Day T-Bill Rate).",
    documentedMinimum: "TZS 10,000",
  },
  "sanlam-usd": {
    objective:
      "USD-denominated fixed-income fund by SanlamAllianz for US Dollar capital preservation and steady yield.",
  },
}

function parseCleanNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null
  if (typeof val === "number") return Number.isFinite(val) ? val : null
  const s = String(val).replace(/,/g, "").trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function findPointOnOrBefore(
  sortedAsc: DailyPoint[],
  targetDate: Date,
  maxLagDays = 45
): DailyPoint | null {
  let candidate: DailyPoint | null = null
  for (const pt of sortedAsc) {
    if (pt.date <= targetDate) {
      candidate = pt
    } else {
      break
    }
  }
  if (!candidate) return null
  const lagDays =
    (targetDate.getTime() - candidate.date.getTime()) / (1000 * 60 * 60 * 24)
  return lagDays <= maxLagDays ? candidate : null
}

function calcPctReturn(
  latestNav: number,
  baseNav: number | null | undefined
): number | null {
  if (!baseNav || baseNav <= 0 || !latestNav || latestNav <= 0) return null
  return ((latestNav - baseNav) / baseNav) * 100
}

function classifyFundRisk(
  fundType: FundType,
  annVol: number | null,
  maxDD: number | null
): "LOW" | "MEDIUM" | "HIGH" {
  // Combine platform risk-score metrics with fund mandate category
  if (fundType === "equity") {
    return annVol !== null && annVol < 8 ? "MEDIUM" : "HIGH"
  }
  if (fundType === "balanced") {
    if (annVol !== null && annVol > 15) return "HIGH"
    return "MEDIUM"
  }
  // money_market, bond, fixed_income, income
  if ((annVol !== null && annVol > 10) || (maxDD !== null && maxDD > 10)) {
    return "MEDIUM"
  }
  return "LOW"
}

function computeSeriesMetrics(
  points: DailyPoint[],
  fundType: FundType
): ComputedSeriesMetrics | null {
  if (points.length === 0) return null
  const sorted = [...points].sort((a, b) => a.date.getTime() - b.date.getTime())
  const earliest = sorted[0]
  const latest = sorted[sorted.length - 1]
  const latestDate = latest.date

  const d1m = new Date(latestDate)
  d1m.setUTCDate(d1m.getUTCDate() - 30)
  const d3m = new Date(latestDate)
  d3m.setUTCDate(d3m.getUTCDate() - 91)
  const d6m = new Date(latestDate)
  d6m.setUTCDate(d6m.getUTCDate() - 182)
  const d1y = new Date(latestDate)
  d1y.setUTCFullYear(d1y.getUTCFullYear() - 1)
  const d3y = new Date(latestDate)
  d3y.setUTCFullYear(d3y.getUTCFullYear() - 3)
  const d5y = new Date(latestDate)
  d5y.setUTCFullYear(d5y.getUTCFullYear() - 5)

  const startOfYear = new Date(Date.UTC(latestDate.getUTCFullYear(), 0, 1))
  const ytdPoint = sorted.find((p) => p.date >= startOfYear) ?? null

  // 1-year window for volatility & drawdown (fallback to full series if < 1Y but >= 15 pts)
  const window1y = sorted.filter((p) => p.date >= d1y)
  const riskSeries = window1y.length >= 20 ? window1y : sorted

  const dailyReturns: number[] = []
  let peak = riskSeries[0]?.nav ?? 0
  let maxDD = 0
  for (let i = 0; i < riskSeries.length; i++) {
    const nav = riskSeries[i].nav
    if (nav > peak) peak = nav
    if (peak > 0) {
      const dd = ((peak - nav) / peak) * 100
      if (dd > maxDD) maxDD = dd
    }
    if (i > 0 && riskSeries[i - 1].nav > 0) {
      dailyReturns.push(
        ((nav - riskSeries[i - 1].nav) / riskSeries[i - 1].nav) * 100
      )
    }
  }

  let annVolatility: number | null = null
  if (dailyReturns.length >= 15) {
    const mean =
      dailyReturns.reduce((sum, r) => sum + r, 0) / dailyReturns.length
    const variance =
      dailyReturns.reduce((sum, r) => sum + (r - mean) ** 2, 0) /
      dailyReturns.length
    annVolatility = Math.sqrt(variance) * Math.sqrt(252)
  }

  const spreadPct =
    latest.salePrice !== null &&
    latest.repurchasePrice !== null &&
    latest.salePrice > 0
      ? ((latest.salePrice - latest.repurchasePrice) / latest.salePrice) * 100
      : null

  // Constant-NAV money market check (e.g. SanlamAllianz Pesa unit price = 1.0000 TZS)
  const isConstantUnitNav =
    sorted.length > 10 &&
    Math.abs(latest.nav - 1) < 1e-6 &&
    Math.abs(earliest.nav - 1) < 1e-6

  return {
    recordCount: sorted.length,
    earliestDate: earliest.dateStr,
    latestDate: latest.dateStr,
    latestNav: latest.nav,
    salePrice: latest.salePrice,
    repurchasePrice: latest.repurchasePrice,
    spreadPct,
    aum: latest.aum > 0 ? latest.aum : null,
    ret1m: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, findPointOnOrBefore(sorted, d1m)?.nav),
    ret3m: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, findPointOnOrBefore(sorted, d3m)?.nav),
    ret6m: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, findPointOnOrBefore(sorted, d6m)?.nav),
    retYtd: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, ytdPoint?.nav),
    ret1y: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, findPointOnOrBefore(sorted, d1y)?.nav),
    ret3y: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, findPointOnOrBefore(sorted, d3y)?.nav),
    ret5y: isConstantUnitNav
      ? null
      : calcPctReturn(latest.nav, findPointOnOrBefore(sorted, d5y)?.nav),
    annVolatility,
    maxDrawdown: maxDD,
    computedRiskLevel: classifyFundRisk(fundType, annVolatility, maxDD),
  }
}

/** Read scraped iTrust JSON table if available (`fund_pipeline/data/itrust.json`) */
function loadScrapedITrustICashSeries(): DailyPoint[] {
  try {
    const p = path.join(process.cwd(), "fund_pipeline", "data", "itrust.json")
    if (!fs.existsSync(p)) return []
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as unknown
    if (!Array.isArray(raw) || raw.length < 2) return []

    const byDate = new Map<string, DailyPoint>()
    for (const row of raw) {
      if (!Array.isArray(row) || row.length < 4) continue
      const dateRaw = String(row[0] ?? "").trim()
      if (!dateRaw || dateRaw.toLowerCase() === "date") continue
      const d = new Date(dateRaw)
      if (Number.isNaN(d.getTime())) continue
      const aum = parseCleanNumber(row[1]) ?? 0
      const nav = parseCleanNumber(row[3])
      const salePrice = parseCleanNumber(row[4])
      const repurchasePrice = parseCleanNumber(row[5])
      if (!nav || nav <= 0) continue
      const dateStr = d.toISOString().slice(0, 10)
      byDate.set(dateStr, {
        date: new Date(`${dateStr}T00:00:00.000Z`),
        dateStr,
        nav,
        aum,
        salePrice,
        repurchasePrice,
      })
    }
    return [...byDate.values()].sort(
      (a, b) => a.date.getTime() - b.date.getTime()
    )
  } catch {
    return []
  }
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "n/a"
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`
}

function fmtAum(aum: number | null | undefined, currency: string): string {
  if (aum === null || aum === undefined || !Number.isFinite(aum) || aum <= 0) {
    return "n/a"
  }
  const cur = currency === "Tsh" ? "TZS" : currency
  if (aum >= 1e12) return `${(aum / 1e12).toFixed(2)}T ${cur}`
  if (aum >= 1e9) return `${(aum / 1e9).toFixed(2)}B ${cur}`
  if (aum >= 1e6) return `${(aum / 1e6).toFixed(2)}M ${cur}`
  return `${aum.toLocaleString("en-US")} ${cur}`
}

function fmtNav(nav: number | null | undefined, currency: string): string {
  if (nav === null || nav === undefined || !Number.isFinite(nav)) return "n/a"
  const cur = currency === "Tsh" ? "TZS" : currency
  return `${nav.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })} ${cur}`
}

/**
 * Maps each of the 22 YIF Capital funds to its canonical DB daily-summary series key, if available.
 */
function resolveCanonicalDbKey(staticFundId: string): string | null {
  switch (staticFundId) {
    case "utt-umoja":
      return "utt::Umoja Fund"
    case "utt-wekeza-maisha":
      return "utt::Wekeza Maisha Fund"
    case "utt-watoto":
      return "utt::Watoto Fund"
    case "utt-jikiku":
      return "utt::Jikimu Fund"
    case "utt-liquid":
      return "utt::Liquid Fund"
    case "utt-bond":
      return "utt::Bond Fund"
    case "zan-timiza":
      return "zansec-bond::Zansec Bond Fund"
    case "whi-faida":
      return "whi-income::WHI Income Fund"
    case "vertex-bond":
      return "vertex-bond::Vertex Bond Fund"
    case "sanlam-pesa":
      return "sanlam-pesa::SanlamAllianz Pesa Money Market Fund"
    default:
      return null
  }
}

export async function buildFundsSnapshotText(): Promise<string> {
  const now = Date.now()
  if (cachedSnapshot && cachedSnapshot.expires > now) {
    return cachedSnapshot.text
  }

  // 1. Load historical NAV records from Prisma FundDailySummary
  const dbRows = await prisma.fundDailySummary
    .findMany({
      where: { nav: { gt: 0 } },
      orderBy: { date: "asc" },
      select: {
        fundId: true,
        schemeName: true,
        date: true,
        nav: true,
        aum: true,
        salePrice: true,
        repurchasePrice: true,
      },
    })
    .catch((err) => {
      console.error("[fundSnapshotService] FundDailySummary query failed:", err)
      return []
    })

  // Merge canonical series by (canonicalGroup, YYYY-MM-DD) — notably unifying utt-umoja + utt-amis
  const seriesByKey = new Map<string, Map<string, DailyPoint>>()
  for (const r of dbRows) {
    const scheme = (r.schemeName || r.fundId).trim()
    const key =
      r.fundId === "utt-umoja" || r.fundId === "utt-amis"
        ? `utt::${scheme}`
        : `${r.fundId}::${scheme}`

    let byDate = seriesByKey.get(key)
    if (!byDate) {
      byDate = new Map()
      seriesByKey.set(key, byDate)
    }
    const dateStr = r.date.toISOString().slice(0, 10)
    // Prefer utt-amis on duplicate dates as it represents the newer scraper target
    if (!byDate.has(dateStr) || r.fundId === "utt-amis") {
      byDate.set(dateStr, {
        date: r.date,
        dateStr,
        nav: Number(r.nav),
        aum: Number(r.aum),
        salePrice: r.salePrice !== null ? Number(r.salePrice) : null,
        repurchasePrice:
          r.repurchasePrice !== null ? Number(r.repurchasePrice) : null,
      })
    }
  }

  // Also check scraped pipeline file for iTrust iCash if DB doesn't have `itrust` yet
  const itrustScrapedPoints = loadScrapedITrustICashSeries()

  // 2. Build enriched records for all 22 YIF Capital platform funds across 9 managers
  type EnrichedFundSummary = {
    fundId: string
    fundName: string
    managerKey: string
    managerDisplayName: string
    categoryLabel: string
    fundType: FundType
    currency: string
    objective: string
    documentedMinimum?: string
    riskLevel: "LOW" | "MEDIUM" | "HIGH"
    dbMetrics: ComputedSeriesMetrics | null
    pipelineMetrics: ComputedSeriesMetrics | null
    catalogNav: number | null
    catalogReturn1y: number | null
  }

  const enrichedFunds: EnrichedFundSummary[] = TANZANIAN_FUNDS_STATIC.map(
    (sf) => {
      const dbKey = resolveCanonicalDbKey(sf.fund_id)
      const dbPointsMap = dbKey ? seriesByKey.get(dbKey) : undefined
      const dbMetrics = dbPointsMap
        ? computeSeriesMetrics([...dbPointsMap.values()], sf.fund_type)
        : null

      const pipelineMetrics =
        !dbMetrics &&
        sf.fund_id === "itrust-icash" &&
        itrustScrapedPoints.length > 0
          ? computeSeriesMetrics(itrustScrapedPoints, sf.fund_type)
          : null

      const details = PLATFORM_FUND_DETAILS[sf.fund_id]
      const categoryLabel =
        sf.fund_id === "utt-jikiku"
          ? "Balanced Income"
          : FUND_TYPE_CONFIG[sf.fund_type]?.label || sf.fund_type
      const currency = sf.base_currency === "Tsh" ? "TZS" : sf.base_currency

      const riskLevel =
        sf.fund_id === "utt-jikiku"
          ? "MEDIUM"
          : dbMetrics?.computedRiskLevel ??
            pipelineMetrics?.computedRiskLevel ??
            classifyFundRisk(sf.fund_type, null, null)

      return {
        fundId: sf.fund_id,
        fundName: sf.fund_name,
        managerKey: sf.manager_name,
        managerDisplayName:
          MANAGER_DISPLAY_NAME[sf.manager_name] ?? sf.manager_name,
        categoryLabel,
        fundType: sf.fund_type,
        currency,
        objective: details?.objective || sf.description,
        documentedMinimum: details?.documentedMinimum,
        riskLevel,
        dbMetrics,
        pipelineMetrics,
        catalogNav: sf.current_nav ?? null,
        catalogReturn1y: sf.return_1y ?? null,
      }
    }
  )

  // 3. Build Verified 1-Year Historical Return Leaderboard (consistent 12-month NAV window)
  const verified1yRanked = enrichedFunds
    .filter((f) => f.dbMetrics?.ret1y !== null && f.dbMetrics?.ret1y !== undefined)
    .sort((a, b) => (b.dbMetrics!.ret1y! - a.dbMetrics!.ret1y!))

  const verified1yLines = verified1yRanked.map((f, idx) => {
    const m = f.dbMetrics!
    return `${idx + 1}. ${f.fundName} (${f.managerKey}${f.fundId === "zan-timiza" ? " — Zansec Bond/Fixed Income DB series" : ""}) — 1Y Return: ${fmtPct(m.ret1y)} (ending ${m.latestDate}) | NAV: ${fmtNav(m.latestNav, f.currency)} | Category: ${f.categoryLabel} | Risk: ${f.riskLevel} (1Y Vol: ${m.annVolatility !== null ? `${m.annVolatility.toFixed(2)}%` : "n/a"})`
  })

  // Catalog-only 1Y reference for funds without 12-month DB NAV series
  const catalogOnly1yRanked = enrichedFunds
    .filter((f) => f.dbMetrics?.ret1y == null && f.catalogReturn1y !== null)
    .sort((a, b) => (b.catalogReturn1y ?? 0) - (a.catalogReturn1y ?? 0))

  const catalog1yLines = catalogOnly1yRanked.map(
    (f, idx) =>
      `${idx + 1}. ${f.fundName} (${f.managerKey}) — Catalog 1Y Reference Return: ${fmtPct(f.catalogReturn1y)} | Category: ${f.categoryLabel} | Risk: ${f.riskLevel} | Currency: ${f.currency}`
  )

  // 4. Group funds by Manager in official YIF platform order (9 managers, 22 funds)
  const managerBlocks: string[] = []
  for (const managerKey of MANAGERS_VIEW_ALL_ORDER) {
    const mgrFunds = enrichedFunds.filter((f) => f.managerKey === managerKey)
    if (mgrFunds.length === 0) continue
    const displayTitle = MANAGER_DISPLAY_NAME[managerKey] ?? managerKey
    const lines: string[] = [
      `#### ${displayTitle} (${mgrFunds.length} ${mgrFunds.length === 1 ? "Fund" : "Funds"})`,
    ]

    for (const f of mgrFunds) {
      if (f.dbMetrics) {
        const m = f.dbMetrics
        const isConstantNavMm =
          f.fundId === "sanlam-pesa" && Math.abs(m.latestNav - 1) < 1e-6
        const spreadDesc =
          m.spreadPct !== null
            ? m.spreadPct === 0
              ? "0.00% spread (Sale = Repurchase)"
              : `${m.spreadPct.toFixed(2)}% repurchase/exit spread (Sale: ${fmtNav(m.salePrice, f.currency)}, Repurchase: ${fmtNav(m.repurchasePrice, f.currency)})`
            : "n/a"
        const minNote = f.documentedMinimum
          ? ` | Documented Min Investment: ${f.documentedMinimum}`
          : ""
        const returnSummary = isConstantNavMm
          ? `Constant-NAV Money Market structure (unit price fixed at 1.0000 TZS; interest compounds via additional units; YIF platform catalog 1Y yield reference: ${fmtPct(f.catalogReturn1y)})`
          : `Returns (as of ${m.latestDate}): 1M ${fmtPct(m.ret1m)} | 3M ${fmtPct(m.ret3m)} | 6M ${fmtPct(m.ret6m)} | YTD ${fmtPct(m.retYtd)} | 1Y ${fmtPct(m.ret1y)} | 3Y ${fmtPct(m.ret3y)} | 5Y ${fmtPct(m.ret5y)}`

        lines.push(
          `- **${f.fundName}** [ID: ${f.fundId}] | Category: ${f.categoryLabel} | Risk: ${f.riskLevel} | Source: Verified DB Daily NAV (${m.recordCount} days: ${m.earliestDate} to ${m.latestDate})\n` +
            `  Objective: ${f.objective}\n` +
            `  Latest NAV (${m.latestDate}): ${fmtNav(m.latestNav, f.currency)} | AUM: ${fmtAum(m.aum, f.currency)} | Pricing/Spread: ${spreadDesc}${minNote}\n` +
            `  ${returnSummary} | 1Y Volatility: ${m.annVolatility !== null ? `${m.annVolatility.toFixed(2)}%` : "n/a"} | Max Drawdown: ${m.maxDrawdown !== null ? `-${m.maxDrawdown.toFixed(2)}%` : "n/a"}`
        )
      } else if (f.pipelineMetrics) {
        const pm = f.pipelineMetrics
        lines.push(
          `- **${f.fundName}** [ID: ${f.fundId}] | Category: ${f.categoryLabel} | Risk: ${f.riskLevel} | Source: Scraped Pipeline NAV (${pm.earliestDate} to ${pm.latestDate}) + YIF Platform Catalog\n` +
            `  Objective: ${f.objective}\n` +
            `  Latest Scraped NAV (${pm.latestDate}): ${fmtNav(pm.latestNav, f.currency)} | AUM: ${fmtAum(pm.aum, f.currency)} | Pricing/Spread: 0.00% spread (Sale = Repurchase = ${fmtNav(pm.latestNav, f.currency)}) | Catalog 1Y Reference Return: ${fmtPct(f.catalogReturn1y)}`
        )
      } else {
        lines.push(
          `- **${f.fundName}** [ID: ${f.fundId}] | Category: ${f.categoryLabel} | Risk: ${f.riskLevel} | Currency: ${f.currency} | Source: YIF Platform Catalog Registry (daily historical DB NAV sync pending)\n` +
            `  Objective: ${f.objective}\n` +
            `  Catalog Reference NAV: ${fmtNav(f.catalogNav, f.currency)} | Catalog 1Y Reference Return: ${fmtPct(f.catalogReturn1y)} (reporting date not in daily DB table)`
        )
      }
    }
    managerBlocks.push(lines.join("\n"))
  }

  let out = [
    `Platform Coverage: ${MANAGERS_VIEW_ALL_ORDER.length} Licensed Tanzanian Fund Managers · ${enrichedFunds.length} Registered Mutual Funds / Unit Trusts`,
    `Database Historical Depth: ${dbRows.length.toLocaleString("en-US")} daily NAV summary records stored in PostgreSQL`,
    "",
    "### Verified 1-Year Historical NAV Return Ranking (Consistent 12-Month Window from DB Records):",
    ...(verified1yLines.length > 0
      ? verified1yLines
      : ["No 12-month verified DB series available."]),
    "",
    "### YIF Platform Catalog 1-Year Reference Returns (For Registered Funds Without Full 12-Month DB Series Yet):",
    ...catalog1yLines,
    "",
    "### Complete Directory of YIF Capital Funds by Manager:",
    ...managerBlocks,
    "",
    "### Platform Records on Investing, Fees, Minimum Investments & Redemptions (Strict Grounding Notes):",
    "- **How Investing & YIF Capital Work Together**: YIF Capital is an investment research, analytics, education, and portfolio-tracking platform (not a direct fund custodian). Investors research and compare funds on YIF Capital, complete KYC account opening (NIDA/ID, bank or mobile money details) and unit purchases/redemptions directly through the respective CMSA-licensed fund manager's official channels (portal, mobile app, USSD, or offices), and can track their holdings in their YIF Capital Portfolio.",
    "- **Entry / Exit Loads (Sale vs. Repurchase Price Spread)**: Stored directly in DB NAV records where shown above — 0.00% spread on UTT Liquid Fund, UTT Bond Fund, Zansec Bond Fund, Vertex Bond Fund, WHI Income/Faida Fund, SanlamAllianz Pesa Fund, and iTrust iCash Fund; 1.00% repurchase spread on UTT Umoja Fund and UTT Watoto Fund; 2.00% repurchase spread on UTT Wekeza Maisha Fund and UTT Jikimu Fund.",
    "- **Annual Management Fees & Expense Ratios (TER)**: In Tanzanian unit trusts, annual management, trustee, and custodian fees are accrued daily inside the fund before the published NAV/unit is calculated. Exact annual management fee percentages (% p.a.) per fund are NOT currently stored in YIF Capital's database — never invent or guess fee percentages; explain how NAV-deducted management fees and sale/repurchase spreads work and advise checking the manager's official CMSA-approved Offer Document / Factsheet.",
    "- **Minimum Investment Amounts**: SanlamAllianz Pesa Money Market Fund has a documented minimum of **TZS 10,000** in YIF platform records. Exact minimum initial/top-up amounts for other funds are NOT currently stored in the YIF database — do not invent numbers; advise verifying directly on the fund manager's official portal, mobile app/USSD, or Offer Document.",
    "- **Withdrawals / Redemptions**: Open-ended unit trusts allow investors to redeem (sell back) all or part of their units through the fund manager at the prevailing **Repurchase Price** (NAV less any applicable exit/repurchase spread noted above), with proceeds paid to the investor's registered bank or mobile money account. Exact settlement turnaround days (e.g. T+1 to T+5 working days) and any early-withdrawal lock-in rules per scheme are not stored in the YIF database and should be confirmed in the fund's Offer Document.",
    "- **Income-Distributing Funds Note**: NAV returns computed above measure unit price growth. Schemes that distribute periodic cash payouts (such as UTT Bond Fund or UTT Jikimu Fund) also deliver cash distributions on top of unit price changes.",
  ].join("\n")

  if (out.length > MAX_FUND_SNAPSHOT_CHARS) {
    out =
      out.slice(0, MAX_FUND_SNAPSHOT_CHARS) +
      "\n[…funds snapshot truncated to stay within model limits…]"
  }

  cachedSnapshot = { expires: now + CACHE_TTL_MS, text: out }
  return out
}

