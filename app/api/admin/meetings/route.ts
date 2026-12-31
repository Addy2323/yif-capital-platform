import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import { meetingUpsertSchema } from "@/lib/meetings/validation"

export async function GET() {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const meetings = await prisma.meeting.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        speakers: {
          orderBy: { order: "asc" },
        },
        _count: {
          select: {
            registrations: true,
            speakers: true,
          },
        },
      },
    })

    return NextResponse.json({ meetings })
  } catch (error) {
    console.error("[GET /api/admin/meetings]", error)
    return NextResponse.json({ error: "Failed to load meetings" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const raw = await req.json()
    const parsed = meetingUpsertSchema.safeParse(raw)
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]
      return NextResponse.json(
        {
          error: firstIssue?.message || "Invalid meeting data",
          issues: parsed.error.issues,
        },
        { status: 400 }
      )
    }

    const data = parsed.data

    const existing = await prisma.meeting.findUnique({
      where: { slug: data.slug },
      select: { id: true },
    })
    if (existing) {
      return NextResponse.json(
        { error: `A meeting with slug "${data.slug}" already exists. Choose another slug.` },
        { status: 409 }
      )
    }

    const meeting = await prisma.meeting.create({
      data: {
        slug: data.slug,
        theme: data.theme,
        seriesName: data.seriesName,
        startsAt: new Date(data.startsAt),
        platform: data.platform,
        meetingUrl: data.meetingUrl,
        posterMode: data.posterMode,
        posterUrl: data.posterMode === "UPLOADED" ? data.posterUrl || null : data.posterUrl || null,
        footerSocial: data.footerSocial || null,
        footerPhone: data.footerPhone || null,
        footerEmail: data.footerEmail || null,
        status: data.status,
        createdBy: adminId,
        speakers: {
          create: data.speakers.map((s, idx) => ({
            name: s.name,
            credentials: s.credentials || null,
            role: s.role,
            photoUrl: s.photoUrl || null,
            order: idx,
          })),
        },
      },
      include: {
        speakers: { orderBy: { order: "asc" } },
        _count: { select: { registrations: true, speakers: true } },
      },
    })

    return NextResponse.json({ meeting }, { status: 201 })
  } catch (error) {
    console.error("[POST /api/admin/meetings]", error)
    return NextResponse.json({ error: "Failed to create meeting" }, { status: 500 })
  }
}
