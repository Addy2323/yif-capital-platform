"use client"

import React, { createContext, useContext, useState, useEffect } from "react"
import { dseStocks, etfs, ipos, marketNews, tanzanianFunds, Stock, ETF, IPO, MarketNews, Fund } from "@/lib/market-data"

// Storage keys
const STORAGE_KEYS = {
    STOCKS: "yif_admin_stocks",
    ETFS: "yif_admin_etfs",
    IPOS: "yif_admin_ipos",
    NEWS: "yif_admin_news",
    FUNDS: "yif_admin_funds",
}

export interface DseMarketSummary {
    indexValue: number
    change: number
    changePercent: number
    // Additional DSE indices from dse.co.tz
    tsiValue: number | null       // Tanzania Share Index
    tsiChange: number | null
    bfiValue: number | null       // Banks, Finance & Investments Index
    bfiChange: number | null
    iaValue: number | null        // Industrial & Allied Index
    iaChange: number | null
    perf1M: string | null
    perf3M: string | null
    perfYTD: string | null
    perf1Y: string | null
    perf2Y: string | null
    valueTraded: string | null
    volume: string | null
    transactions: string | null
    marketCap: string | null
    turnOver: string | null
    deals: string | null
    date: string | null
}

interface AdminDataContextType {
    // Stocks
    stocks: Stock[]
    addStock: (stock: Stock) => void
    updateStock: (symbol: string, data: Partial<Stock>) => void
    deleteStock: (symbol: string) => void

    // ETFs
    etfList: ETF[]
    addEtf: (etf: ETF) => void
    updateEtf: (symbol: string, data: Partial<ETF>) => void
    deleteEtf: (symbol: string) => void

    // IPOs
    ipoList: IPO[]
    addIpo: (ipo: IPO) => void
    updateIpo: (symbol: string, data: Partial<IPO>) => void
    deleteIpo: (symbol: string) => void

    // News
    newsList: MarketNews[]
    addNews: (news: MarketNews) => void
    updateNews: (id: string, data: Partial<MarketNews>) => void
    deleteNews: (id: string) => void

    // Funds
    fundList: Fund[]
    addFund: (fund: Fund) => void
    updateFund: (id: string, data: Partial<Fund>) => void
    deleteFund: (id: string) => void

    // Helpers
    getStockBySymbol: (symbol: string) => Stock | undefined
    getEtfBySymbol: (symbol: string) => ETF | undefined
    getIpoBySymbol: (symbol: string) => IPO | undefined
    getFundById: (id: string) => Fund | undefined

    // Market Summary
    marketSummary: DseMarketSummary | null
}

const AdminDataContext = createContext<AdminDataContextType | undefined>(undefined)

export function AdminDataProvider({ children }: { children: React.ReactNode }) {
    const [stocks, setStocks] = useState<Stock[]>([])
    const [etfList, setEtfList] = useState<ETF[]>([])
    const [ipoList, setIpoList] = useState<IPO[]>([])
    const [newsList, setNewsList] = useState<MarketNews[]>([])
    const [fundList, setFundList] = useState<Fund[]>([])
    const [marketSummary, setMarketSummary] = useState<DseMarketSummary | null>(null)
    const [isInitialized, setIsInitialized] = useState(false)

    // Load cached data immediately & refresh live market feeds in background (with 2-min TTL)
    useEffect(() => {
        if (typeof window === "undefined") return

        const savedStocks = localStorage.getItem(STORAGE_KEYS.STOCKS)
        const savedEtfs = localStorage.getItem(STORAGE_KEYS.ETFS)
        const savedIpos = localStorage.getItem(STORAGE_KEYS.IPOS)
        const savedNews = localStorage.getItem(STORAGE_KEYS.NEWS)
        const savedFunds = localStorage.getItem(STORAGE_KEYS.FUNDS)

        setStocks(savedStocks ? JSON.parse(savedStocks) : dseStocks)
        setEtfList(savedEtfs ? JSON.parse(savedEtfs) : etfs)
        setIpoList(savedIpos ? JSON.parse(savedIpos) : ipos)
        setNewsList(savedNews ? JSON.parse(savedNews) : marketNews)
        setFundList(savedFunds ? JSON.parse(savedFunds) : tanzanianFunds)
        setIsInitialized(true)

        const CACHE_TTL_MS = 2 * 60 * 1000
        const lastFetchedRaw = sessionStorage.getItem("yif_market_cache_ts")
        const lastFetched = lastFetchedRaw ? Number(lastFetchedRaw) : 0
        const hasWarmCache =
            Boolean(savedFunds && savedStocks) &&
            Number.isFinite(lastFetched) &&
            Date.now() - lastFetched < CACHE_TTL_MS

        if (hasWarmCache) return

        const fetchFunds = async () => {
            try {
                const response = await fetch("/api/funds")
                const result = await response.json()
                if (result.success) {
                    setFundList(result.data)
                }
            } catch (error) {
                console.error("Failed to fetch funds:", error)
            }
        }

        const fetchStocks = async () => {
            try {
                const response = await fetch("/api/v1/stocks")
                const result = await response.json()
                if (result.success && result.data.length > 0) {
                    const liveStocks = result.data.map((s: any) => ({
                        symbol: s.symbol,
                        name: s.name,
                        price: s.price,
                        change: s.change,
                        changePercent: s.changePct,
                        volume: s.volume || 0,
                        marketCap: s.marketCap || 0,
                        sector: s.sector || "Other",
                        industry: s.industry || "Other",
                        description: "",
                        listingDate: "",
                        freeFloat: "",
                        avgVolume: 0,
                        high52w: 0,
                        low52w: 0,
                    }))
                    setStocks(liveStocks)
                }
            } catch (error) {
                console.error("Failed to fetch live stocks:", error)
            }
        }

        const fetchMarketSummary = async () => {
            try {
                const response = await fetch("/api/v1/market-summary/update")
                const result = await response.json()
                if (result.success && result.data) {
                    setMarketSummary(result.data)
                }
            } catch (error) {
                console.error("Failed to fetch market summary:", error)
            }
        }

        const runBackgroundRefresh = () => {
            void Promise.allSettled([
                fetchFunds(),
                fetchStocks(),
                fetchMarketSummary(),
            ]).then(() => {
                try {
                    sessionStorage.setItem("yif_market_cache_ts", String(Date.now()))
                } catch {
                    /* ignore */
                }
            })
        }

        // Defer non-critical background market fetch so initial page render & navigation stay instant
        if ("requestIdleCallback" in window) {
            const idleId = (window as any).requestIdleCallback(runBackgroundRefresh, { timeout: 600 })
            return () => (window as any).cancelIdleCallback?.(idleId)
        }
        const timer = window.setTimeout(runBackgroundRefresh, 80)
        return () => window.clearTimeout(timer)
    }, [])

    // Save to localStorage whenever data changes
    useEffect(() => {
        if (!isInitialized || typeof window === "undefined") return
        localStorage.setItem(STORAGE_KEYS.STOCKS, JSON.stringify(stocks))
    }, [stocks, isInitialized])

    useEffect(() => {
        if (!isInitialized || typeof window === "undefined") return
        localStorage.setItem(STORAGE_KEYS.ETFS, JSON.stringify(etfList))
    }, [etfList, isInitialized])

    useEffect(() => {
        if (!isInitialized || typeof window === "undefined") return
        localStorage.setItem(STORAGE_KEYS.IPOS, JSON.stringify(ipoList))
    }, [ipoList, isInitialized])

    useEffect(() => {
        if (!isInitialized || typeof window === "undefined") return
        localStorage.setItem(STORAGE_KEYS.NEWS, JSON.stringify(newsList))
    }, [newsList, isInitialized])

    useEffect(() => {
        if (!isInitialized || typeof window === "undefined") return
        localStorage.setItem(STORAGE_KEYS.FUNDS, JSON.stringify(fundList))
    }, [fundList, isInitialized])

    // Stock operations
    const addStock = (stock: Stock) => setStocks(prev => [...prev, stock])
    const updateStock = (symbol: string, data: Partial<Stock>) =>
        setStocks(prev => prev.map(s => s.symbol === symbol ? { ...s, ...data } : s))
    const deleteStock = (symbol: string) => setStocks(prev => prev.filter(s => s.symbol !== symbol))

    // ETF operations
    const addEtf = (etf: ETF) => setEtfList(prev => [...prev, etf])
    const updateEtf = (symbol: string, data: Partial<ETF>) =>
        setEtfList(prev => prev.map(e => e.symbol === symbol ? { ...e, ...data } : e))
    const deleteEtf = (symbol: string) => setEtfList(prev => prev.filter(e => e.symbol !== symbol))

    // IPO operations
    const addIpo = (ipo: IPO) => setIpoList(prev => [...prev, ipo])
    const updateIpo = (symbol: string, data: Partial<IPO>) =>
        setIpoList(prev => prev.map(i => i.symbol === symbol ? { ...i, ...data } : i))
    const deleteIpo = (symbol: string) => setIpoList(prev => prev.filter(i => i.symbol !== symbol))

    // News operations
    const addNews = (news: MarketNews) => setNewsList(prev => [news, ...prev])
    const updateNews = (id: string, data: Partial<MarketNews>) =>
        setNewsList(prev => prev.map(n => n.id === id ? { ...n, ...data } : n))
    const deleteNews = (id: string) => {
        const updated = newsList.filter(n => n.id !== id)
        setNewsList(updated)
        localStorage.setItem(STORAGE_KEYS.NEWS, JSON.stringify(updated))
    }

    // Fund operations
    const addFund = (fund: Fund) => setFundList(prev => [...prev, fund])
    const updateFund = (id: string, data: Partial<Fund>) =>
        setFundList(prev => prev.map(f => f.id === id ? { ...f, ...data } : f))
    const deleteFund = (id: string) => setFundList(prev => prev.filter(f => f.id !== id))

    const getStockBySymbol = (symbol: string) => stocks.find(s => s.symbol === symbol)
    const getEtfBySymbol = (symbol: string) => etfList.find(e => e.symbol === symbol)
    const getIpoBySymbol = (symbol: string) => ipoList.find(i => i.symbol === symbol)
    const getFundById = (id: string) => fundList.find(f => f.id === id)

    return (
        <AdminDataContext.Provider value={{
            stocks, etfList, ipoList, newsList, fundList,
            addStock, updateStock, deleteStock,
            addEtf, updateEtf, deleteEtf,
            addIpo, updateIpo, deleteIpo,
            addNews, updateNews, deleteNews,
            addFund, updateFund, deleteFund,
            getStockBySymbol, getEtfBySymbol, getIpoBySymbol, getFundById,
            marketSummary
        }}>
            {children}
        </AdminDataContext.Provider>
    )
}

export function useAdminData() {
    const context = useContext(AdminDataContext)
    if (context === undefined) {
        throw new Error("useAdminData must be used within an AdminDataProvider")
    }
    return context
}

// Helper hook for read-only access in dashboard
export function useMarketData() {
    const context = useContext(AdminDataContext)
    if (context === undefined) {
        // Return default data if not wrapped in provider (for backwards compatibility)
        return {
            stocks: dseStocks,
            etfList: etfs,
            ipoList: ipos,
            newsList: marketNews,
            fundList: tanzanianFunds,
            getStockBySymbol: (symbol: string) => dseStocks.find(s => s.symbol.toUpperCase() === symbol.toUpperCase()),
            getEtfBySymbol: (symbol: string) => etfs.find(e => e.symbol.toUpperCase() === symbol.toUpperCase()),
            getIpoBySymbol: (symbol: string) => ipos.find(i => i.symbol.toUpperCase() === symbol.toUpperCase()),
            getFundById: (id: string) => tanzanianFunds.find(f => f.id === id),
            marketSummary: null as DseMarketSummary | null,
        }
    }
    return {
        stocks: context.stocks,
        etfList: context.etfList,
        ipoList: context.ipoList,
        newsList: context.newsList,
        fundList: context.fundList,
        getStockBySymbol: context.getStockBySymbol,
        getEtfBySymbol: context.getEtfBySymbol,
        getIpoBySymbol: context.getIpoBySymbol,
        getFundById: context.getFundById,
        marketSummary: context.marketSummary,
    }
}
