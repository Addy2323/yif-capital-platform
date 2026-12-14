import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import {
  DEFAULT_HOLIDAY_TIMEZONE,
  getOrCreateHolidayGlobalConfig,
  normalizeColorScheme,
  normalizeDecorations,
  normalizePlacement,
  parseScheduledDateTimeInTimezone,
  recordHolidayAudit,
} from "@/lib/services/holiday-service"

/**
 * PATCH /api/admin/holiday-themes/[themeId]
 * Updates an existing holiday theme (Save Draft, Publish, or Archive).
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ themeId: string }> }
) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { themeId } = await params
    const existing = await prisma.holidayTheme.findUnique({ where: { id: themeId } })
    if (!existing) {
      return NextResponse.json({ error: "Holiday theme not found" }, { status: 404 })
    }

    const body = await req.json()
    const tz = body.timezone?.trim() || existing.timezone || DEFAULT_HOLIDAY_TIMEZONE

    let parsedStart = existing.startAt
    if (body.startAt !== undefined) {
      parsedStart = body.startAt ? new Date(body.startAt) : null
    } else if (body.startDate !== undefined) {
      parsedStart = parseScheduledDateTimeInTimezone(body.startDate, body.startTime, tz)
    }

    let parsedEnd = existing.endAt
    if (body.endAt !== undefined) {
      parsedEnd = body.endAt ? new Date(body.endAt) : null
    } else if (body.endDate !== undefined) {
      parsedEnd = parseScheduledDateTimeInTimezone(body.endDate, body.endTime, tz)
    }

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

    const nextStatus =
      body.status === "PUBLISHED"
        ? "PUBLISHED"
        : body.status === "DRAFT"
          ? "DRAFT"
          : body.status === "ARCHIVED"
            ? "ARCHIVED"
            : existing.status

    const updated = await prisma.holidayTheme.update({
      where: { id: themeId },
      data: {
        name: body.name !== undefined ? String(body.name).trim() : existing.name,
        holidayKey:
          body.holidayKey !== undefined ? String(body.holidayKey).trim() : existing.holidayKey,
        presetKey: body.presetKey !== undefined ? body.presetKey : existing.presetKey,
        status: nextStatus,
        title: body.title !== undefined ? String(body.title).trim() : existing.title,
        greetingMessage:
          body.greetingMessage !== undefined
            ? String(body.greetingMessage).trim()
            : existing.greetingMessage,
        decorationStyle:
          body.decorationStyle !== undefined ? body.decorationStyle : existing.decorationStyle,
        colorScheme:
          body.colorScheme !== undefined
            ? (normalizeColorScheme(body.colorScheme) as any)
            : existing.colorScheme,
        decorations:
          body.decorations !== undefined
            ? (normalizeDecorations(body.decorations) as any)
            : existing.decorations,
        placement:
          body.placement !== undefined
            ? (normalizePlacement(body.placement) as any)
            : existing.placement,
        desktopBannerUrl:
          body.desktopBannerUrl !== undefined ? body.desktopBannerUrl : existing.desktopBannerUrl,
        mobileBannerUrl:
          body.mobileBannerUrl !== undefined ? body.mobileBannerUrl : existing.mobileBannerUrl,
        bannerAltText:
          body.bannerAltText !== undefined ? body.bannerAltText : existing.bannerAltText,
        usePresetBanner:
          typeof body.usePresetBanner === "boolean"
            ? body.usePresetBanner
            : existing.usePresetBanner,
        autoActivate:
          typeof body.autoActivate === "boolean" ? body.autoActivate : existing.autoActivate,
        startAt: parsedStart,
        endAt: parsedEnd,
        timezone: tz,
        updatedBy: adminId,
        publishedAt:
          nextStatus === "PUBLISHED"
            ? existing.publishedAt || new Date()
            : existing.publishedAt,
      },
    })

    if (nextStatus === "PUBLISHED") {
      await getOrCreateHolidayGlobalConfig()
      await prisma.holidayGlobalConfig.update({
        where: { id: "default" },
        data: {
          activeThemeId: updated.id,
          updatedBy: adminId,
        },
      })
    }

    await recordHolidayAudit({
      adminUserId: adminId,
      themeId: updated.id,
      action:
        nextStatus === "PUBLISHED" && existing.status !== "PUBLISHED"
          ? "PUBLISH_THEME"
          : nextStatus === "DRAFT"
            ? "SAVE_DRAFT"
            : "UPDATE_THEME",
      summary: `Updated holiday theme "${updated.name}" (status: ${updated.status})`,
    })

    return NextResponse.json({ theme: updated })
  } catch (error) {
    console.error("[PATCH /api/admin/holiday-themes/[themeId]]", error)
    return NextResponse.json(
      { error: "Failed to update holiday theme" },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/admin/holiday-themes/[themeId]
 * Deletes a holiday theme and clears activeThemeId if it was selected.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ themeId: string }> }
) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { themeId } = await params
    const existing = await prisma.holidayTheme.findUnique({ where: { id: themeId } })
    if (!existing) {
      return NextResponse.json({ error: "Holiday theme not found" }, { status: 404 })
    }

    const globalCfg = await getOrCreateHolidayGlobalConfig()
    if (globalCfg.activeThemeId === themeId) {
      await prisma.holidayGlobalConfig.update({
        where: { id: "default" },
        data: { activeThemeId: null, updatedBy: adminId },
      })
    }

    await recordHolidayAudit({
      adminUserId: adminId,
      themeId: null,
      action: "DELETE_THEME",
      summary: `Deleted holiday theme "${existing.name}" (${existing.holidayKey})`,
    })

    await prisma.holidayTheme.delete({ where: { id: themeId } })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[DELETE /api/admin/holiday-themes/[themeId]]", error)
    return NextResponse.json(
      { error: "Failed to delete holiday theme" },
      { status: 500 }
    )
  }
}
