import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"

export async function GET(
  req: NextRequest,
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
      select: {
        id: true,
        slug: true,
        theme: true,
        seriesName: true,
        startsAt: true,
        platform: true,
        status: true,
      },
    })

    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    const q = req.nextUrl.searchParams.get("q")?.trim()

    const registrations = await prisma.meetingRegistration.findMany({
      where: {
        meetingId: id,
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                { phone: { contains: q, mode: "insensitive" } },
                { address: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
    })

    return NextResponse.json({ meeting, registrations })
  } catch (error) {
    console.error("[GET /api/admin/meetings/[id]/registrations]", error)
    return NextResponse.json({ error: "Failed to load registrations" }, { status: 500 })
  }
}
