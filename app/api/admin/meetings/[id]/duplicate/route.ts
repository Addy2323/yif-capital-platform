import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import { slugifyMeeting } from "@/lib/meetings/constants"

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    const source = await prisma.meeting.findUnique({
      where: { id },
      include: { speakers: { orderBy: { order: "asc" } } },
    })

    if (!source) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    // Generate a guaranteed unique slug for the duplicate
    const baseSlug = slugifyMeeting(`${source.slug}-copy`).slice(0, 70)
    let candidate = baseSlug
    let counter = 2
    while (await prisma.meeting.findUnique({ where: { slug: candidate }, select: { id: true } })) {
      candidate = `${baseSlug}-${counter}`
      counter += 1
    }

    const duplicate = await prisma.meeting.create({
      data: {
        slug: candidate,
        theme: `${source.theme} (Copy)`,
        seriesName: source.seriesName,
        startsAt: source.startsAt,
        platform: source.platform,
        meetingUrl: source.meetingUrl,
        posterMode: source.posterMode,
        posterUrl: source.posterUrl,
        footerSocial: source.footerSocial,
        footerPhone: source.footerPhone,
        footerEmail: source.footerEmail,
        status: "DRAFT",
        createdBy: adminId,
        speakers: {
          create: source.speakers.map((s, idx) => ({
            name: s.name,
            credentials: s.credentials,
            role: s.role,
            photoUrl: s.photoUrl,
            order: idx,
          })),
        },
      },
      include: {
        speakers: { orderBy: { order: "asc" } },
        _count: { select: { registrations: true, speakers: true } },
      },
    })

    return NextResponse.json({ meeting: duplicate }, { status: 201 })
  } catch (error) {
    console.error("[POST /api/admin/meetings/[id]/duplicate]", error)
    return NextResponse.json({ error: "Failed to duplicate meeting" }, { status: 500 })
  }
}
