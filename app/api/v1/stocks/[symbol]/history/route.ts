import { NextRequest, NextResponse } from "next/server"
import { getDSEHistory } from "@/lib/services/mansaApi"
import { prisma } from "@/lib/prisma"

// GET /api/v1/stocks/[symbol]/history — Get historical stock prices
// Tries Mansa API first, falls back to local DB (DseStock scrapes)
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ symbol: string }> }
) {
    try {
        const { symbol } = await params
        const upperSymbol = symbol.toUpperCase()

        const { searchParams } = new URL(req.url)
        const range = searchParams.get("range") || "1Y"

        // --- Attempt 1: Mansa API ---
        let mansaPoints: any[] | null = null
        try {
            const historyRes = await getDSEHistory(upperSymbol, range)
            if (historyRes && historyRes.success && historyRes.data) {
                // Mansa may return data as:
                //   { data: { points: [...] } }   (index/stock history)
                //   { data: [...] }                (flat array)
                //   { data: { history: [...] } }   (alternate shape)
                const d = historyRes.data
                if (Array.isArray(d)) {
                    mansaPoints = d
                } else if (d.points && Array.isArray(d.points)) {
                    mansaPoints = d.points
                } else if (d.history && Array.isArray(d.history)) {
                    mansaPoints = d.history
                }
            }
        } catch (apiErr: any) {
            console.warn(`[STOCK HISTORY API] Mansa API failed for ${upperSymbol}:`, apiErr.message)
        }

        if (mansaPoints && mansaPoints.length > 0) {
            // Normalize field names so frontend always gets { trade_date, close/price }
            const normalized = mansaPoints.map((p: any) => ({
                trade_date: p.trade_date || p.date || p.t || "",
                close: p.close ?? p.price ?? p.value ?? 0,
                price: p.close ?? p.price ?? p.value ?? 0,
                close_price: p.close ?? p.price ?? p.value ?? 0,
                volume: p.volume ?? null,
                change_pct: p.change_pct ?? null,
            }))
            return NextResponse.json({
                success: true,
                data: normalized,
                source: "mansa_api"
            })
        }

        // --- Attempt 2: Database fallback (DseStock scrapes) ---
        console.log(`[STOCK HISTORY API] Falling back to DB for ${upperSymbol}`)
        const rangeDays = getRangeDays(range)
        const cutoff = new Date()
        cutoff.setDate(cutoff.getDate() - rangeDays)

        const rows = await prisma.dseStock.findMany({
            where: {
                symbol: { equals: upperSymbol, mode: "insensitive" },
                scrapedAt: { gte: cutoff },
            },
            orderBy: { scrapedAt: "asc" },
            select: { scrapedAt: true, price: true },
        })

        // One price point per calendar day (latest scrape wins)
        const byDay = new Map<string, number>()
        for (const r of rows) {
            const p = Number(r.price)
            if (!Number.isFinite(p)) continue
            const d = r.scrapedAt.toISOString().slice(0, 10)
            byDay.set(d, p)
        }

        const dbPoints = [...byDay.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, price]) => ({
                trade_date: date,
                close: price,
                price: price,
                close_price: price,
                volume: null,
                change_pct: null,
            }))

        if (dbPoints.length > 0) {
            return NextResponse.json({
                success: true,
                data: dbPoints,
                source: "db_fallback"
            })
        }

        // --- No data from either source ---
        return NextResponse.json({
            success: false,
            data: [],
            error: `No historical data available for ${upperSymbol}`
        })
    } catch (error: any) {
        console.error(`[STOCK HISTORY API] Error for single symbol:`, error)
        return NextResponse.json({
            success: false,
            data: [],
            error: error.message
        }, { status: 500 })
    }
}

function getRangeDays(range: string): number {
    switch (range.toUpperCase()) {
        case "1D": return 1
        case "1W": return 7
        case "1M": return 30
        case "3M": return 90
        case "6M": return 180
        case "1Y": return 365
        case "3Y": return 365 * 3
        case "5Y": return 365 * 5
        case "ALL": return 365 * 20
        default: return 365
    }
}
