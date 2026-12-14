"use client"

import React, { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Gift, Ribbon, Snowflake, Sparkles, Star, TreePine, X } from "lucide-react"
import type { PublicHolidayThemePayload } from "@/lib/holiday-presets"
import { cn } from "@/lib/utils"

const SS_HOLIDAY_CACHE = "yif_holiday_theme_cache_v1"
const SS_HOLIDAY_COLLAPSED = "yif_holiday_banner_collapsed_v1"
const CACHE_TTL_MS = 15_000

function classifyRoute(pathname: string): "admin" | "homepage" | "auth" | "dashboard" | "other" {
  if (pathname.startsWith("/admin")) return "admin"
  if (pathname === "/") return "homepage"
  if (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/verify-otp" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password"
  ) {
    return "auth"
  }
  if (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/portfolio") ||
    pathname.startsWith("/funds") ||
    pathname.startsWith("/stocks") ||
    pathname.startsWith("/lms") ||
    pathname.startsWith("/expert") ||
    pathname.startsWith("/analytics")
  ) {
    return "dashboard"
  }
  return "other"
}

export function shouldDisplayHolidayOnRoute(
  theme: PublicHolidayThemePayload,
  pathname: string
): boolean {
  const bucket = classifyRoute(pathname)
  if (bucket === "admin") return false
  if (bucket === "homepage") return theme.placement.homepage
  if (bucket === "auth") return theme.placement.authPages
  if (bucket === "dashboard") return theme.placement.dashboard
  return theme.placement.otherCustomerPages
}

/**
 * Reusable festive SVG/UI renderer used both on live customer pages
 * and inside the Admin Dashboard's Desktop & Mobile preview.
 */
export function HolidayBannerView({
  theme,
  previewViewport,
  onCollapse,
}: {
  theme: PublicHolidayThemePayload
  previewViewport?: "desktop" | "mobile"
  onCollapse?: () => void
}) {
  const { decorations, placement, colorScheme } = theme
  const primary = colorScheme.primary || "#0A1F44"
  const accent = colorScheme.accent || "#D4A017"
  const textColor = colorScheme.text || "#FFFFFF"
  const badgeBg = colorScheme.badgeBg || "rgba(212, 160, 23, 0.16)"

  const isFestive = theme.decorationStyle === "festive"
  const isSubtle = theme.decorationStyle === "subtle"
  const isMobilePreview = previewViewport === "mobile"

  const hasCustomBanner =
    !theme.usePresetBanner && Boolean(theme.desktopBannerUrl || theme.mobileBannerUrl)

  const renderPrimaryHolidayIcon = () => {
    if (!placement.showIcons) return null
    if (decorations.treeIcon) {
      return <TreePine className="h-5 w-5 shrink-0" style={{ color: accent }} aria-hidden="true" />
    }
    if (decorations.stars) {
      return <Star className="h-5 w-5 shrink-0" style={{ color: accent }} aria-hidden="true" />
    }
    if (decorations.giftIcons) {
      return <Gift className="h-5 w-5 shrink-0" style={{ color: accent }} aria-hidden="true" />
    }
    if (decorations.festiveIllustrations) {
      return <Sparkles className="h-5 w-5 shrink-0" style={{ color: accent }} aria-hidden="true" />
    }
    return null
  }

  if (!placement.showBanner && !placement.showHeaderGreeting) {
    return null
  }

  return (
    <div
      role="region"
      aria-label="Seasonal greeting"
      className="relative w-full overflow-hidden border-b"
      style={{
        backgroundColor: primary,
        borderColor: `${accent}4D`,
        color: textColor,
      }}
    >
      {/* Background radial glow accents (non-interactive, reduced-motion safe) */}
      {placement.showBackgroundAccents && decorations.backgroundAccents && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute -left-16 -top-16 h-40 w-40 rounded-full blur-3xl opacity-25"
            style={{ backgroundColor: accent }}
          />
          <div
            className="absolute -right-16 -bottom-16 h-40 w-40 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: accent }}
          />
        </div>
      )}

      {/* Subtle Christmas lights top strand */}
      {placement.showFloatingDecorations && decorations.lights && !isSubtle && (
        <div
          aria-hidden="true"
          className="pointer-events-none flex w-full items-center justify-around px-6 pt-1 opacity-75"
        >
          {Array.from({ length: isMobilePreview ? 8 : 16 }).map((_, idx) => (
            <span
              key={idx}
              className={cn(
                "inline-block h-1.5 w-1.5 rounded-full motion-reduce:animate-none",
                isFestive ? "animate-pulse" : ""
              )}
              style={{
                backgroundColor: idx % 2 === 0 ? accent : "#FFFFFF",
                boxShadow: `0 0 6px ${idx % 2 === 0 ? accent : "#FFFFFF"}`,
              }}
            />
          ))}
        </div>
      )}

      {/* Floating subtle corner snowflakes / stars */}
      {placement.showFloatingDecorations && placement.showIcons && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {decorations.snowflakes && (
            <>
              <Snowflake
                className="absolute left-3 top-2 h-3.5 w-3.5 opacity-30 motion-reduce:animate-none"
                style={{ color: "#FFFFFF" }}
              />
              <Snowflake
                className="hidden sm:block absolute right-14 bottom-2 h-3.5 w-3.5 opacity-25 motion-reduce:animate-none"
                style={{ color: accent }}
              />
            </>
          )}
          {decorations.stars && (
            <Star
              className="hidden md:block absolute left-1/4 top-1.5 h-2.5 w-2.5 opacity-30"
              style={{ color: accent }}
            />
          )}
        </div>
      )}

      <div className="relative mx-auto max-w-7xl px-3 py-2.5 sm:px-6 lg:px-8">
        {/* Custom Uploaded Responsive Banner Image (when enabled) */}
        {placement.showBanner && hasCustomBanner ? (
          <div className="space-y-2">
            <div className="relative overflow-hidden rounded-xl border" style={{ borderColor: `${accent}44` }}>
              {isMobilePreview ? (
                <img
                  src={theme.mobileBannerUrl || theme.desktopBannerUrl || ""}
                  alt={theme.bannerAltText || theme.title}
                  className="h-28 w-full object-cover"
                />
              ) : (
                <>
                  {theme.desktopBannerUrl && (
                    <img
                      src={theme.desktopBannerUrl}
                      alt={theme.bannerAltText || theme.title}
                      className={cn(
                        "w-full max-h-36 object-cover",
                        theme.mobileBannerUrl ? "hidden sm:block" : "block"
                      )}
                    />
                  )}
                  {theme.mobileBannerUrl && (
                    <img
                      src={theme.mobileBannerUrl}
                      alt={theme.bannerAltText || theme.title}
                      className="block w-full max-h-28 object-cover sm:hidden"
                    />
                  )}
                </>
              )}
              {onCollapse && (
                <button
                  type="button"
                  onClick={onCollapse}
                  aria-label="Hide seasonal greeting for this session"
                  className="absolute right-2 top-2 rounded-full bg-black/50 p-1 text-white/80 hover:bg-black/70 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {placement.showHeaderGreeting && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  {renderPrimaryHolidayIcon()}
                  <p className="text-xs sm:text-sm font-bold tracking-tight" style={{ color: textColor }}>
                    {theme.title}
                  </p>
                  <span className="text-xs opacity-85 hidden sm:inline">
                    — {theme.greetingMessage}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Built-in YIF Navy & Gold Preset Banner */
          <div
            className={cn(
              "flex items-center justify-between gap-3",
              isMobilePreview ? "flex-col items-start" : "flex-row"
            )}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {placement.showIcons && (
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    backgroundColor: badgeBg,
                    borderColor: `${accent}66`,
                  }}
                >
                  {renderPrimaryHolidayIcon() || (
                    <Sparkles className="h-4 w-4" style={{ color: accent }} aria-hidden="true" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {placement.showHeaderGreeting && (
                    <p
                      className="text-sm sm:text-[15px] font-bold tracking-tight"
                      style={{ color: textColor }}
                    >
                      {theme.title}
                    </p>
                  )}
                  {decorations.ribbons && placement.showIcons && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border"
                      style={{
                        backgroundColor: badgeBg,
                        borderColor: `${accent}55`,
                        color: accent,
                      }}
                    >
                      <Ribbon className="h-2.5 w-2.5" aria-hidden="true" />
                      Season&apos;s Greetings
                    </span>
                  )}
                </div>
                {placement.showBanner && (
                  <p className="text-xs sm:text-[13px] opacity-85 leading-snug mt-0.5 line-clamp-2">
                    {theme.greetingMessage}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {placement.showIcons && decorations.giftIcons && (
                <Gift className="h-4 w-4 opacity-80 hidden sm:block" style={{ color: accent }} aria-hidden="true" />
              )}
              {placement.showIcons && decorations.festiveIllustrations && (
                <Sparkles className="h-4 w-4 opacity-80 hidden sm:block" style={{ color: accent }} aria-hidden="true" />
              )}
              {onCollapse && (
                <button
                  type="button"
                  onClick={onCollapse}
                  aria-label="Hide seasonal greeting for this session"
                  title="Minimize"
                  className="rounded-md p-1 text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Customer-facing Holiday & Seasonal Decorations wrapper.
 * Automatically fetches published, in-schedule themes and renders zero DOM when disabled.
 */
export function HolidayDecorations() {
  const pathname = usePathname() || "/"
  const [theme, setTheme] = useState<PublicHolidayThemePayload | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (pathname.startsWith("/admin")) return

    try {
      const collapsedId = window.sessionStorage.getItem(SS_HOLIDAY_COLLAPSED)
      const cachedRaw = window.sessionStorage.getItem(SS_HOLIDAY_CACHE)
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as {
          ts: number
          enabled: boolean
          theme: PublicHolidayThemePayload | null
        }
        if (Date.now() - cached.ts < CACHE_TTL_MS) {
          setEnabled(Boolean(cached.enabled))
          setTheme(cached.theme)
          if (cached.theme && collapsedId === cached.theme.id) {
            setCollapsed(true)
          }
          return
        }
      }
    } catch {
      /* ignore cache read errors */
    }

    let cancelled = false
    fetch("/api/holiday-theme")
      .then((res) => (res.ok ? res.json() : { enabled: false, theme: null }))
      .then((data: { enabled?: boolean; theme?: PublicHolidayThemePayload | null }) => {
        if (cancelled) return
        const isOn = Boolean(data.enabled && data.theme)
        setEnabled(isOn)
        setTheme(data.theme ?? null)
        try {
          window.sessionStorage.setItem(
            SS_HOLIDAY_CACHE,
            JSON.stringify({
              ts: Date.now(),
              enabled: isOn,
              theme: data.theme ?? null,
            })
          )
          if (data.theme && window.sessionStorage.getItem(SS_HOLIDAY_COLLAPSED) === data.theme.id) {
            setCollapsed(true)
          }
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEnabled(false)
          setTheme(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [pathname])

  if (!enabled || !theme || collapsed) return null
  if (!shouldDisplayHolidayOnRoute(theme, pathname)) return null

  return (
    <HolidayBannerView
      theme={theme}
      onCollapse={() => {
        setCollapsed(true)
        try {
          window.sessionStorage.setItem(SS_HOLIDAY_COLLAPSED, theme.id)
        } catch {
          /* ignore */
        }
      }}
    />
  )
}
