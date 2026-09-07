import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

// POST /api/stocks/update — Receive scraped DSE stock data
export async function POST(req: NextRequest) {
    try {
        const body = await req.json()
        const { stocks } = body

        if (!stocks || !Array.isArray(stocks)) {
            return NextResponse.json(
                { success: false, error: "Invalid data format — need {stocks: []}" },
                { status: 400 }
            )
        }

        console.log(`[STOCKS API] Receiving ${stocks.length} stock records`)

        // Use UTC date so "sync date" is consistent regardless of server timezone (fixes LIVE SYNC showing wrong day)
        const now = new Date()
        const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0))

        let successCount = 0
        let errorCount = 0

function num(val: any): number | null {
    if (val === null || val === undefined || val === "") return null
    const n = Number(val)
    return isNaN(n) ? null : n
}

        const errorsList: string[] = []

        for (const stock of stocks) {
            try {
                const stockData = {
                    name: stock.name || stock.symbol,
                    price: num(stock.price) ?? 0,
                    change: num(stock.change) ?? 0,
                    changePct: num(stock.change_pct) ?? 0,
                    marketCap: stock.market_cap ? String(stock.market_cap) : null,
                    volume: num(stock.volume) ? Math.floor(num(stock.volume)!) : null,
                    revenue: num(stock.revenue),
                    peRatio: num(stock.pe_ratio),
                    dividendYield: num(stock.dividend_yield),
                    payoutRatio: num(stock.payout_ratio),
                    netIncome: num(stock.net_income),
                    eps: num(stock.eps),
                    ytdChange: num(stock.ytd_change),
                    change1w: num(stock.change_1w),
                    change1m: num(stock.change_1m),
                    change6m: num(stock.change_6m),
                    change1y: num(stock.change_1y),
                    change3y: num(stock.change_3y),
                    change5y: num(stock.change_5y),
                    psRatio: num(stock.ps_ratio),
                    pbRatio: num(stock.pb_ratio),
                    roe: num(stock.roe),
                    roa: num(stock.roa),
                    debtToEquity: num(stock.debt_to_equity),
                    dps: num(stock.dps),
                    dividendGrowth: num(stock.dividend_growth),
                    payoutFrequency: stock.payout_frequency ? String(stock.payout_frequency) : null,
                    operatingIncome: num(stock.operating_income),
                    fcf: num(stock.fcf),
                    fcfPerShare: num(stock.fcf_per_share),
                    sharesOut: num(stock.shares_out),
                    averageVolume: num(stock.average_volume),
                    beta: num(stock.beta),
                    rsi: num(stock.rsi),
                    sector: stock.sector || null,
                    industry: stock.industry || null,
                }

                const existing = await prisma.dseStock.findFirst({
                    where: {
                        symbol: stock.symbol,
                        scrapedAt: today,
                    },
                })

                if (existing) {
                    await prisma.dseStock.update({
                        where: { id: existing.id },
                        data: stockData,
                    })
                } else {
                    await prisma.dseStock.create({
                        data: {
                            ...stockData,
                            symbol: stock.symbol,
                            scrapedAt: today,
                        },
                    })
                }
                successCount++
            } catch (err: any) {
                errorCount++
                const msg = err?.message || String(err)
                errorsList.push(`${stock.symbol}: ${msg}`)
                console.error(`[STOCKS API] Failed to upsert ${stock.symbol}:`, msg)
            }
        }

        console.log(`[STOCKS API] Done: ${successCount} upserted, ${errorCount} errors`)

        return NextResponse.json({
            success: true,
            upserted: successCount,
            errors: errorCount,
            errorDetails: errorsList.slice(0, 5),
            message: `Updated ${successCount} stocks`,
        })
    } catch (error: any) {
        console.error("[STOCKS API] Error:", error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
