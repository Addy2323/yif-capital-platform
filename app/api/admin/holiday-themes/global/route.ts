import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import {
  DEFAULT_HOLIDAY_TIMEZONE,
  getOrCreateHolidayGlobalConfig,
  recordHolidayAudit,
} from "@/lib/services/holiday-service"

/**
 * PUT /api/admin/holiday-themes/global
 * Controls the global Holiday & Seasonal Decorations ON/OFF switch, default timezone, and active published theme.
 */
export async function PUT(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { isEnabled, activeThemeId, defaultTimezone } = body as {
      isEnabled?: boolean
      activeThemeId?: string | null
      defaultTimezone?: string
    }

    const current = await getOrCreateHolidayGlobalConfig()

    if (activeThemeId) {
      const targetTheme = await prisma.holidayTheme.findUnique({
        where: { id: activeThemeId },
        select: { id: true, status: true },
      })
      if (!targetTheme) {
        return NextResponse.json({ error: "Selected theme not found" }, { status: 404 })
      }
      if (targetTheme.status !== "PUBLISHED") {
        return NextResponse.json(
          { error: "Only published themes can be activated globally" },
          { status: 400 }
        )
      }
    }

    const updated = await prisma.holidayGlobalConfig.update({
      where: { id: "default" },
      data: {
        isEnabled: typeof isEnabled === "boolean" ? isEnabled : current.isEnabled,
        activeThemeId:
          activeThemeId !== undefined ? activeThemeId : current.activeThemeId,
        defaultTimezone:
          defaultTimezone?.trim() || current.defaultTimezone || DEFAULT_HOLIDAY_TIMEZONE,
        updatedBy: adminId,
      },
    })

    await recordHolidayAudit({
      adminUserId: adminId,
      themeId: updated.activeThemeId,
      action: "TOGGLE_GLOBAL",
      summary: `Global seasonal decorations ${updated.isEnabled ? "ENABLED" : "DISABLED"} (timezone: ${updated.defaultTimezone})`,
    })

    return NextResponse.json({ globalConfig: updated })
  } catch (error) {
    console.error("[PUT /api/admin/holiday-themes/global]", error)
    return NextResponse.json(
      { error: "Failed to update global holiday settings" },
      { status: 500 }
    )
  }
}
