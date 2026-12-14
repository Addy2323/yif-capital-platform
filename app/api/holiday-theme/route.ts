import { NextResponse } from "next/server"
import { resolveActiveHolidayTheme } from "@/lib/services/holiday-service"

export const dynamic = "force-dynamic"
export const revalidate = 0

/**
 * GET /api/holiday-theme
 * Public endpoint returning the currently active & published holiday theme (if enabled and within schedule).
 * Never exposes draft themes, admin IDs, or private settings.
 */
export async function GET() {
  try {
    const result = await resolveActiveHolidayTheme()
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
      },
    })
  } catch (error) {
    console.error("[GET /api/holiday-theme]", error)
    return NextResponse.json(
      { enabled: false, theme: null },
      { status: 200 }
    )
  }
}
