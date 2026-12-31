import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import { meetingUpsertSchema } from "@/lib/meetings/validation"
import { z } from "zod"

const statusOnlyPatchSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]),
})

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
      include: {
        speakers: { orderBy: { order: "asc" } },
        _count: { select: { registrations: true, speakers: true } },
      },
    })

    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    return NextResponse.json({ meeting })
  } catch (error) {
    console.error("[GET /api/admin/meetings/[id]]", error)
    return NextResponse.json({ error: "Failed to load meeting" }, { status: 500 })
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    const raw = await req.json()

    // Support quick status toggle (e.g. close / publish / revert to draft from list page)
    if (Object.keys(raw).length === 1 && "status" in raw) {
      const statusCheck = statusOnlyPatchSchema.safeParse(raw)
      if (!statusCheck.success) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 })
      }
      const updated = await prisma.meeting.update({
        where: { id },
        data: { status: statusCheck.data.status },
        include: {
          speakers: { orderBy: { order: "asc" } },
          _count: { select: { registrations: true, speakers: true } },
        },
      })
      return NextResponse.json({ meeting: updated })
    }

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

    if (data.slug !== existing.slug) {
      const slugConflict = await prisma.meeting.findUnique({
        where: { slug: data.slug },
        select: { id: true },
      })
      if (slugConflict && slugConflict.id !== id) {
        return NextResponse.json(
          { error: `Slug "${data.slug}" is already used by another meeting.` },
          { status: 409 }
        )
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.speaker.deleteMany({ where: { meetingId: id } })
      return tx.meeting.update({
        where: { id },
        data: {
          slug: data.slug,
          theme: data.theme,
          seriesName: data.seriesName,
          startsAt: new Date(data.startsAt),
          platform: data.platform,
          meetingUrl: data.meetingUrl,
          posterMode: data.posterMode,
          posterUrl: data.posterUrl || null,
          footerSocial: data.footerSocial || null,
          footerPhone: data.footerPhone || null,
          footerEmail: data.footerEmail || null,
          status: data.status,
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
    })

    return NextResponse.json({ meeting: updated })
  } catch (error) {
    console.error("[PATCH /api/admin/meetings/[id]]", error)
    return NextResponse.json({ error: "Failed to update meeting" }, { status: 500 })
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    const existing = await prisma.meeting.findUnique({ where: { id }, select: { id: true } })
    if (!existing) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    await prisma.meeting.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[DELETE /api/admin/meetings/[id]]", error)
    return NextResponse.json({ error: "Failed to delete meeting" }, { status: 500 })
  }
}
