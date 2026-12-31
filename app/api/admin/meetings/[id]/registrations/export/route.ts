import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import { buildRegistrationsCsv } from "@/lib/meetings/csv"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    const meeting = await prisma.meeting.findUnique({
      where: { id },
      select: { id: true, slug: true },
    })

    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    const registrations = await prisma.meetingRegistration.findMany({
      where: { meetingId: id },
      orderBy: { createdAt: "desc" },
    })

    const csv = buildRegistrationsCsv(
      registrations.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      }))
    )

    const safeSlug = meeting.slug.replace(/[^a-z0-9-]/gi, "_")
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-registrations.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("[GET /api/admin/meetings/[id]/registrations/export]", error)
    return NextResponse.json({ error: "Failed to export CSV" }, { status: 500 })
  }
}
