"use client"

import React, { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Gift, Ribbon, Snowflake, Sparkles, Star, TreePine, X } from "lucide-react"
import type { PublicHolidayThemePayload } from "@/lib/holiday-presets"
import { cn } from "@/lib/utils"

const SS_HOLIDAY_CACHE = "yif_holiday_theme_cache_v1"
const SS_HOLIDAY_COLLAPSED = "yif_holiday_banner_collapsed_v1"
const SS_HOLIDAY_POPUP_DISMISSED = "yif_holiday_popup_dismissed_v1"
const CACHE_TTL_MS = 15_000

const SNOWFLAKE_PARTICLES = [
  { left: "4%", size: 15, duration: "9.5s", delay: "0s", opacity: 0.85 },
  { left: "10%", size: 12, duration: "12s", delay: "1.4s", opacity: 0.65 },
  { left: "16%", size: 18, duration: "10.5s", delay: "2.8s", opacity: 0.9 },
  { left: "22%", size: 13, duration: "13.5s", delay: "0.7s", opacity: 0.6 },
  { left: "28%", size: 15, duration: "9s", delay: "3.6s", opacity: 0.8 },
  { left: "34%", size: 17, duration: "11.5s", delay: "1.9s", opacity: 0.75 },
  { left: "41%", size: 12, duration: "14s", delay: "4.2s", opacity: 0.65 },
  { left: "47%", size: 20, duration: "10s", delay: "0.4s", opacity: 0.9 },
  { left: "53%", size: 14, duration: "12.5s", delay: "2.5s", opacity: 0.7 },
  { left: "59%", size: 16, duration: "9.8s", delay: "3.9s", opacity: 0.85 },
  { left: "65%", size: 13, duration: "13s", delay: "1.1s", opacity: 0.65 },
  { left: "71%", size: 18, duration: "10.2s", delay: "4.6s", opacity: 0.9 },
  { left: "77%", size: 14, duration: "11.8s", delay: "2.1s", opacity: 0.75 },
  { left: "83%", size: 17, duration: "9.2s", delay: "0.9s", opacity: 0.85 },
  { left: "89%", size: 13, duration: "12.8s", delay: "3.2s", opacity: 0.65 },
  { left: "95%", size: 16, duration: "10.8s", delay: "1.7s", opacity: 0.8 },
]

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
 * Lightweight pure-CSS falling ice / snowflakes overlay.
 * Non-interactive (`pointer-events-none`), screen-reader hidden, and automatically
 * disabled when `prefers-reduced-motion: reduce` is set.
 */
export function FallingIceOverlay({
  accent = "#D4A017",
  contained = false,
}: {
  accent?: string
  contained?: boolean
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none overflow-hidden select-none",
        contained ? "absolute inset-0 z-20" : "fixed inset-0 z-[85]"
      )}
    >
      {SNOWFLAKE_PARTICLES.map((flake, idx) => (
        <span
          key={idx}
          className="animate-yif-snowfall absolute -top-6 inline-flex items-center justify-center"
          style={{
            left: flake.left,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            opacity: flake.opacity,
          }}
        >
          <Snowflake
            style={{
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              color: idx % 4 === 0 ? accent : "#E0F2FE",
              filter: "drop-shadow(0 0 4px rgba(255,255,255,0.45))",
            }}
          />
        </span>
      ))}
    </div>
  )
}

/**
 * Festive Wishes Pop-up Modal (with Father Christmas & Golden Christmas Tree artwork).
 * Used both on live customer pages and inside the Admin Holiday Manager live preview.
 */
export function HolidayWishesPopupView({
  theme,
  onClose,
  isPreview = false,
}: {
  theme: PublicHolidayThemePayload
  onClose?: () => void
  isPreview?: boolean
}) {
  const { decorations, placement, colorScheme } = theme
  const primary = colorScheme.primary || "#0A1F44"
  const accent = colorScheme.accent || "#D4A017"
  const textColor = colorScheme.text || "#FFFFFF"
  const badgeBg = colorScheme.badgeBg || "rgba(212, 160, 23, 0.16)"

  const showFatherChristmas =
    theme.holidayKey === "christmas" || decorations.festiveIllustrations
  const showChristmasTree =
    theme.holidayKey === "christmas" || decorations.treeIcon
  const hasCustomBanner =
    !theme.usePresetBanner && Boolean(theme.desktopBannerUrl || theme.mobileBannerUrl)

  return (
    <div
      role={isPreview ? "region" : "dialog"}
      aria-modal={isPreview ? undefined : true}
      aria-label="Holiday wishes greeting"
      className={cn(
        "flex items-center justify-center p-4",
        isPreview
          ? "relative w-full py-6"
          : "fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm animate-in fade-in duration-200"
      )}
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-2xl border shadow-[0_24px_64px_rgba(10,31,68,0.65)]"
        style={{
          backgroundColor: primary,
          borderColor: `${accent}88`,
          color: textColor,
        }}
      >
        {/* Falling ice inside card accent when previewing or active */}
        {placement.showFloatingDecorations && decorations.snowflakes && isPreview && (
          <FallingIceOverlay accent={accent} contained />
        )}

        {/* Top Christmas lights strip */}
        {placement.showFloatingDecorations && decorations.lights && (
          <div
            aria-hidden="true"
            className="pointer-events-none flex w-full items-center justify-around px-6 pt-2.5 opacity-85"
          >
            {Array.from({ length: 12 }).map((_, idx) => (
              <span
                key={idx}
                className="inline-block h-2 w-2 rounded-full animate-pulse motion-reduce:animate-none"
                style={{
                  backgroundColor: idx % 2 === 0 ? accent : "#FFFFFF",
                  boxShadow: `0 0 8px ${idx % 2 === 0 ? accent : "#FFFFFF"}`,
                }}
              />
            ))}
          </div>
        )}

        {/* Close (×) button */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close holiday wishes popup"
            className="absolute right-3.5 top-3.5 z-30 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="relative z-10 px-6 pb-6 pt-5 text-center space-y-4">
          {/* Season's Greetings Ribbon Badge */}
          {decorations.ribbons && (
            <div className="flex justify-center">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
                style={{
                  backgroundColor: badgeBg,
                  borderColor: `${accent}66`,
                  color: accent,
                }}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Season&apos;s Greetings from YIF Capital
              </span>
            </div>
          )}

          {/* Custom uploaded banner OR Father Christmas & Christmas Tree illustrations */}
          {hasCustomBanner ? (
            <div className="overflow-hidden rounded-xl border" style={{ borderColor: `${accent}55` }}>
              <img
                src={theme.desktopBannerUrl || theme.mobileBannerUrl || ""}
                alt={theme.bannerAltText || theme.title}
                className="max-h-48 w-full object-cover"
              />
            </div>
          ) : (
            (showFatherChristmas || showChristmasTree) && (
              <div className="flex items-center justify-center gap-4 pt-1">
                {showFatherChristmas && (
                  <div
                    className="relative h-28 w-28 sm:h-32 sm:w-32 overflow-hidden rounded-2xl border shadow-lg"
                    style={{ borderColor: `${accent}66` }}
                  >
                    <img
                      src="/images/holiday/father-christmas.webp"
                      alt="Father Christmas holding a golden gift"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                {showChristmasTree && (
                  <div
                    className="relative h-28 w-28 sm:h-32 sm:w-32 overflow-hidden rounded-2xl border shadow-lg"
                    style={{ borderColor: `${accent}66` }}
                  >
                    <img
                      src="/images/holiday/christmas-tree-gold.webp"
                      alt="Golden Christmas tree"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </div>
            )
          )}

          {/* Heading & Wishes Message */}
          <div className="space-y-2">
            <h2
              className="text-xl sm:text-2xl font-extrabold tracking-tight"
              style={{ color: textColor }}
            >
              {theme.title}
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-white/85">
              {theme.greetingMessage}
            </p>
          </div>

          {/* Subtle Decorative Icons Row */}
          {placement.showIcons && (
            <div className="flex items-center justify-center gap-4 pt-1 opacity-90" aria-hidden="true">
              {decorations.treeIcon && <TreePine className="h-4 w-4" style={{ color: accent }} />}
              {decorations.snowflakes && <Snowflake className="h-4 w-4 text-sky-200" />}
              {decorations.giftIcons && <Gift className="h-4 w-4" style={{ color: accent }} />}
              {decorations.stars && <Star className="h-4 w-4" style={{ color: accent }} />}
            </div>
          )}

          {/* Action Button */}
          <div className="pt-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold shadow-md transition-transform hover:scale-[1.02] active:scale-[0.98]"
              style={{
                backgroundColor: accent,
                color: primary,
              }}
            >
              Continue to YIF Capital
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Reusable festive top banner used both on live customer pages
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

      <div className="relative mx-auto max-w-7xl px-3 py-2.5 sm:px-6 lg:px-8">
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
 * Renders:
 * 1) Falling ice/snowflakes overlay (when snowflakes + floating decorations are enabled)
 * 2) Wishes Pop-up modal with Father Christmas & Christmas Tree artwork (once per session per theme)
 * 3) Optional top seasonal greeting banner
 */
export function HolidayDecorations() {
  const pathname = usePathname() || "/"
  const [theme, setTheme] = useState<PublicHolidayThemePayload | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [bannerCollapsed, setBannerCollapsed] = useState(false)
  const [popupDismissed, setPopupDismissed] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (pathname.startsWith("/admin")) return

    try {
      const collapsedId = window.sessionStorage.getItem(SS_HOLIDAY_COLLAPSED)
      const dismissedPopupId = window.sessionStorage.getItem(SS_HOLIDAY_POPUP_DISMISSED)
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
          if (cached.theme) {
            if (collapsedId === cached.theme.id) setBannerCollapsed(true)
            if (dismissedPopupId === cached.theme.id) setPopupDismissed(true)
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
          if (data.theme) {
            if (window.sessionStorage.getItem(SS_HOLIDAY_COLLAPSED) === data.theme.id) {
              setBannerCollapsed(true)
            }
            if (window.sessionStorage.getItem(SS_HOLIDAY_POPUP_DISMISSED) === data.theme.id) {
              setPopupDismissed(true)
            }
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

  if (!enabled || !theme) return null
  if (!shouldDisplayHolidayOnRoute(theme, pathname)) return null

  const showSnow =
    theme.placement.showFloatingDecorations && theme.decorations.snowflakes
  const showPopup =
    theme.placement.showWishPopup && !popupDismissed

  return (
    <>
      {showSnow && (
        <FallingIceOverlay accent={theme.colorScheme.accent || "#D4A017"} />
      )}

      {showPopup && (
        <HolidayWishesPopupView
          theme={theme}
          onClose={() => {
            setPopupDismissed(true)
            try {
              window.sessionStorage.setItem(SS_HOLIDAY_POPUP_DISMISSED, theme.id)
            } catch {
              /* ignore */
            }
          }}
        />
      )}

      {!bannerCollapsed && (
        <HolidayBannerView
          theme={theme}
          onCollapse={() => {
            setBannerCollapsed(true)
            try {
              window.sessionStorage.setItem(SS_HOLIDAY_COLLAPSED, theme.id)
            } catch {
              /* ignore */
            }
          }}
        />
      )}
    </>
  )
}
