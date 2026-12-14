import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import { HOLIDAY_PRESETS } from "@/lib/holiday-presets"
import {
  DEFAULT_HOLIDAY_TIMEZONE,
  getOrCreateHolidayGlobalConfig,
  normalizeColorScheme,
  normalizeDecorations,
  normalizePlacement,
  parseScheduledDateTimeInTimezone,
  recordHolidayAudit,
  resolveActiveHolidayTheme,
} from "@/lib/services/holiday-service"

/**
 * GET /api/admin/holiday-themes
 * Returns global config, all saved themes (draft + published), built-in presets, and recent audit logs.
 */
export async function GET() {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const [globalConfig, themes, auditLogs, resolvedActive] = await Promise.all([
      getOrCreateHolidayGlobalConfig(),
      prisma.holidayTheme.findMany({
        orderBy: [{ updatedAt: "desc" }],
      }),
      prisma.holidayAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      resolveActiveHolidayTheme(),
    ])

    return NextResponse.json({
      globalConfig,
      themes,
      presets: HOLIDAY_PRESETS,
      auditLogs,
      currentlyLiveThemeId: resolvedActive.theme?.id ?? null,
    })
  } catch (error) {
    console.error("[GET /api/admin/holiday-themes]", error)
    return NextResponse.json(
      { error: "Failed to load holiday themes" },
      { status: 500 }
    )
  }
}

/**
 * POST /api/admin/holiday-themes
 * Creates a new holiday theme (either saved as DRAFT or immediately PUBLISHED).
 */
export async function POST(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const {
      name,
      holidayKey,
      presetKey,
      status,
      title,
      greetingMessage,
      decorationStyle,
      colorScheme,
      decorations,
      placement,
      desktopBannerUrl,
      mobileBannerUrl,
      bannerAltText,
      usePresetBanner,
      autoActivate,
      startDate,
      startTime,
      endDate,
      endTime,
      startAt: rawStartAt,
      endAt: rawEndAt,
      timezone,
    } = body

    if (!name?.trim() || !title?.trim() || !greetingMessage?.trim()) {
      return NextResponse.json(
        { error: "Theme name, holiday title, and greeting message are required" },
        { status: 400 }
      )
    }

    const tz = timezone?.trim() || DEFAULT_HOLIDAY_TIMEZONE
    const parsedStart = rawStartAt
      ? new Date(rawStartAt)
      : parseScheduledDateTimeInTimezone(startDate, startTime, tz)
    const parsedEnd = rawEndAt
      ? new Date(rawEndAt)
      : parseScheduledDateTimeInTimezone(endDate, endTime, tz)

    if (parsedStart && Number.isNaN(parsedStart.getTime())) {
      return NextResponse.json({ error: "Invalid start date/time" }, { status: 400 })
    }
    if (parsedEnd && Number.isNaN(parsedEnd.getTime())) {
      return NextResponse.json({ error: "Invalid end date/time" }, { status: 400 })
    }
    if (parsedStart && parsedEnd && parsedEnd <= parsedStart) {
      return NextResponse.json(
        { error: "End date & time must be after start date & time" },
        { status: 400 }
      )
    }

    const targetStatus =
      status === "PUBLISHED" ? "PUBLISHED" : status === "ARCHIVED" ? "ARCHIVED" : "DRAFT"

    const created = await prisma.holidayTheme.create({
      data: {
        name: name.trim(),
        holidayKey: (holidayKey || "custom").trim(),
        presetKey: presetKey || null,
        status: targetStatus,
        title: title.trim(),
        greetingMessage: greetingMessage.trim(),
        decorationStyle: decorationStyle || "classic",
        colorScheme: normalizeColorScheme(colorScheme) as any,
        decorations: normalizeDecorations(decorations) as any,
        placement: normalizePlacement(placement) as any,
        desktopBannerUrl: desktopBannerUrl || null,
        mobileBannerUrl: mobileBannerUrl || null,
        bannerAltText: bannerAltText?.trim() || title.trim(),
        usePresetBanner: typeof usePresetBanner === "boolean" ? usePresetBanner : true,
        autoActivate: Boolean(autoActivate),
        startAt: parsedStart,
        endAt: parsedEnd,
        timezone: tz,
        createdBy: adminId,
        updatedBy: adminId,
        publishedAt: targetStatus === "PUBLISHED" ? new Date() : null,
      },
    })

    // When publishing directly, point global activeThemeId to the newly published theme
    if (targetStatus === "PUBLISHED") {
      await getOrCreateHolidayGlobalConfig()
      await prisma.holidayGlobalConfig.update({
        where: { id: "default" },
        data: {
          activeThemeId: created.id,
          updatedBy: adminId,
        },
      })
    }

    await recordHolidayAudit({
      adminUserId: adminId,
      themeId: created.id,
      action: targetStatus === "PUBLISHED" ? "PUBLISH_THEME" : "SAVE_DRAFT",
      summary: `${targetStatus === "PUBLISHED" ? "Published" : "Saved draft"} holiday theme "${created.name}" (${created.holidayKey})`,
    })

    return NextResponse.json({ theme: created }, { status: 201 })
  } catch (error) {
    console.error("[POST /api/admin/holiday-themes]", error)
    return NextResponse.json(
      { error: "Failed to create holiday theme" },
      { status: 500 }
    )
  }
}
