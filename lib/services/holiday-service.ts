import { prisma } from "@/lib/prisma"
import {
  DEFAULT_HOLIDAY_DECORATIONS,
  DEFAULT_HOLIDAY_PLACEMENT,
  type HolidayColorScheme,
  type HolidayDecorationSettings,
  type HolidayPlacementSettings,
  type PublicHolidayThemePayload,
} from "@/lib/holiday-presets"
import type { HolidayTheme } from "@/lib/generated/client"

export const DEFAULT_HOLIDAY_TIMEZONE = "Africa/Dar_es_Salaam"

export function normalizeColorScheme(raw: unknown): HolidayColorScheme {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  return {
    primary: typeof obj.primary === "string" && obj.primary.trim() ? obj.primary.trim() : "#0A1F44",
    accent: typeof obj.accent === "string" && obj.accent.trim() ? obj.accent.trim() : "#D4A017",
    text: typeof obj.text === "string" && obj.text.trim() ? obj.text.trim() : "#FFFFFF",
    badgeBg:
      typeof obj.badgeBg === "string" && obj.badgeBg.trim()
        ? obj.badgeBg.trim()
        : "rgba(212, 160, 23, 0.16)",
  }
}

export function normalizeDecorations(raw: unknown): HolidayDecorationSettings {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  return {
    treeIcon: typeof obj.treeIcon === "boolean" ? obj.treeIcon : DEFAULT_HOLIDAY_DECORATIONS.treeIcon,
    snowflakes: typeof obj.snowflakes === "boolean" ? obj.snowflakes : DEFAULT_HOLIDAY_DECORATIONS.snowflakes,
    lights: typeof obj.lights === "boolean" ? obj.lights : DEFAULT_HOLIDAY_DECORATIONS.lights,
    giftIcons: typeof obj.giftIcons === "boolean" ? obj.giftIcons : DEFAULT_HOLIDAY_DECORATIONS.giftIcons,
    stars: typeof obj.stars === "boolean" ? obj.stars : DEFAULT_HOLIDAY_DECORATIONS.stars,
    festiveIllustrations:
      typeof obj.festiveIllustrations === "boolean"
        ? obj.festiveIllustrations
        : DEFAULT_HOLIDAY_DECORATIONS.festiveIllustrations,
    ribbons: typeof obj.ribbons === "boolean" ? obj.ribbons : DEFAULT_HOLIDAY_DECORATIONS.ribbons,
    backgroundAccents:
      typeof obj.backgroundAccents === "boolean"
        ? obj.backgroundAccents
        : DEFAULT_HOLIDAY_DECORATIONS.backgroundAccents,
    customIllustration:
      typeof obj.customIllustration === "boolean"
        ? obj.customIllustration
        : DEFAULT_HOLIDAY_DECORATIONS.customIllustration,
  }
}

export function normalizePlacement(raw: unknown): HolidayPlacementSettings {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  return {
    homepage: typeof obj.homepage === "boolean" ? obj.homepage : DEFAULT_HOLIDAY_PLACEMENT.homepage,
    dashboard: typeof obj.dashboard === "boolean" ? obj.dashboard : DEFAULT_HOLIDAY_PLACEMENT.dashboard,
    authPages: typeof obj.authPages === "boolean" ? obj.authPages : DEFAULT_HOLIDAY_PLACEMENT.authPages,
    otherCustomerPages:
      typeof obj.otherCustomerPages === "boolean"
        ? obj.otherCustomerPages
        : DEFAULT_HOLIDAY_PLACEMENT.otherCustomerPages,
    showBanner: typeof obj.showBanner === "boolean" ? obj.showBanner : DEFAULT_HOLIDAY_PLACEMENT.showBanner,
    showWishPopup:
      typeof obj.showWishPopup === "boolean" ? obj.showWishPopup : DEFAULT_HOLIDAY_PLACEMENT.showWishPopup,
    showFloatingDecorations:
      typeof obj.showFloatingDecorations === "boolean"
        ? obj.showFloatingDecorations
        : DEFAULT_HOLIDAY_PLACEMENT.showFloatingDecorations,
    showHeaderGreeting:
      typeof obj.showHeaderGreeting === "boolean"
        ? obj.showHeaderGreeting
        : DEFAULT_HOLIDAY_PLACEMENT.showHeaderGreeting,
    showIcons: typeof obj.showIcons === "boolean" ? obj.showIcons : DEFAULT_HOLIDAY_PLACEMENT.showIcons,
    showBackgroundAccents:
      typeof obj.showBackgroundAccents === "boolean"
        ? obj.showBackgroundAccents
        : DEFAULT_HOLIDAY_PLACEMENT.showBackgroundAccents,
  }
}

/**
 * Parses a local date (`YYYY-MM-DD`) and time (`HH:MM`) in a given IANA timezone
 * (defaulting to Africa/Dar_es_Salaam, UTC+03:00) into an exact UTC Date.
 */
export function parseScheduledDateTimeInTimezone(
  dateStr?: string | null,
  timeStr?: string | null,
  timezone = DEFAULT_HOLIDAY_TIMEZONE
): Date | null {
  if (!dateStr || !dateStr.trim()) return null
  const cleanDate = dateStr.trim()

  // Already full ISO with offset/Z
  if (cleanDate.includes("T") && (cleanDate.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(cleanDate))) {
    const d = new Date(cleanDate)
    return Number.isNaN(d.getTime()) ? null : d
  }

  const cleanTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr.trim()) ? timeStr.trim() : "00:00"
  const [year, month, day] = cleanDate.split("-").map(Number)
  const [hour, minute] = cleanTime.split(":").map(Number)
  if (!year || !month || !day || Number.isNaN(hour) || Number.isNaN(minute)) {
    const fallback = new Date(cleanDate)
    return Number.isNaN(fallback.getTime()) ? null : fallback
  }

  // Compute timezone offset dynamically via Intl.DateTimeFormat for accuracy across any IANA zone
  try {
    const approxUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || DEFAULT_HOLIDAY_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(approxUtc)

    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
    const tzAsUtc = Date.UTC(
      Number(map.year),
      Number(map.month) - 1,
      Number(map.day),
      Number(map.hour === "24" ? "0" : map.hour),
      Number(map.minute),
      Number(map.second)
    )
    const offsetMs = tzAsUtc - approxUtc.getTime()
    return new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - offsetMs)
  } catch {
    // Fallback to Africa/Dar_es_Salaam (+03:00)
    return new Date(`${cleanDate}T${cleanTime}:00+03:00`)
  }
}

export function isThemeWithinSchedule(
  theme: Pick<HolidayTheme, "status" | "startAt" | "endAt" | "autoActivate">,
  now: Date = new Date()
): boolean {
  if (theme.status !== "PUBLISHED") return false

  if (theme.startAt && now.getTime() < theme.startAt.getTime()) {
    return false
  }
  if (theme.endAt && now.getTime() > theme.endAt.getTime()) {
    return false
  }
  return true
}

export function serializePublicHolidayTheme(
  theme: HolidayTheme
): PublicHolidayThemePayload {
  return {
    id: theme.id,
    name: theme.name,
    holidayKey: theme.holidayKey,
    presetKey: theme.presetKey,
    title: theme.title,
    greetingMessage: theme.greetingMessage,
    decorationStyle: theme.decorationStyle,
    colorScheme: normalizeColorScheme(theme.colorScheme),
    decorations: normalizeDecorations(theme.decorations),
    placement: normalizePlacement(theme.placement),
    desktopBannerUrl: theme.desktopBannerUrl,
    mobileBannerUrl: theme.mobileBannerUrl,
    bannerAltText: theme.bannerAltText,
    usePresetBanner: theme.usePresetBanner,
    timezone: theme.timezone,
    startAt: theme.startAt ? theme.startAt.toISOString() : null,
    endAt: theme.endAt ? theme.endAt.toISOString() : null,
  }
}

export async function getOrCreateHolidayGlobalConfig() {
  const existing = await prisma.holidayGlobalConfig.findUnique({
    where: { id: "default" },
  })
  if (existing) return existing

  return prisma.holidayGlobalConfig.create({
    data: {
      id: "default",
      isEnabled: false,
      defaultTimezone: DEFAULT_HOLIDAY_TIMEZONE,
    },
  })
}

/**
 * Authoritative server-side resolution of the currently active Holiday Theme.
 * Never activates automatically by calendar date alone:
 * - Global switch `isEnabled` MUST be true
 * - Theme status MUST be `PUBLISHED` (never `DRAFT` or `ARCHIVED`)
 * - If scheduled (`startAt` / `endAt`), `now` must fall inside `[startAt, endAt]`
 */
export async function resolveActiveHolidayTheme(now: Date = new Date()): Promise<{
  enabled: boolean
  theme: PublicHolidayThemePayload | null
}> {
  const globalCfg = await getOrCreateHolidayGlobalConfig()
  if (!globalCfg.isEnabled) {
    return { enabled: false, theme: null }
  }

  // 1. Check explicitly selected active theme first
  if (globalCfg.activeThemeId) {
    const selected = await prisma.holidayTheme.findUnique({
      where: { id: globalCfg.activeThemeId },
    })
    if (selected && isThemeWithinSchedule(selected, now)) {
      return {
        enabled: true,
        theme: serializePublicHolidayTheme(selected),
      }
    }
  }

  // 2. Otherwise check any PUBLISHED theme configured with autoActivate inside its active schedule window
  const scheduledCandidates = await prisma.holidayTheme.findMany({
    where: {
      status: "PUBLISHED",
      autoActivate: true,
    },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
  })

  for (const candidate of scheduledCandidates) {
    if (isThemeWithinSchedule(candidate, now)) {
      return {
        enabled: true,
        theme: serializePublicHolidayTheme(candidate),
      }
    }
  }

  return { enabled: true, theme: null }
}

export async function recordHolidayAudit(params: {
  adminUserId: string
  themeId?: string | null
  action: string
  summary: string
}) {
  try {
    await prisma.holidayAuditLog.create({
      data: {
        adminUserId: params.adminUserId,
        themeId: params.themeId ?? null,
        action: params.action,
        summary: params.summary.slice(0, 500),
      },
    })
  } catch (err) {
    console.warn("[Holiday Audit] Failed to record audit log:", err)
  }
}
