import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { publicRegistrationSchema } from "@/lib/meetings/validation"
import {
  checkMeetingRegistrationRateLimit,
  getClientIp,
} from "@/lib/meetings/rate-limit"

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const ip = getClientIp(req)
    const rate = checkMeetingRegistrationRateLimit(ip, slug)

    if (!rate.ok) {
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please try again in ${Math.ceil(
            rate.retryAfterSeconds / 60
          )} minute(s).`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      )
    }

    const meeting = await prisma.meeting.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        status: true,
        meetingUrl: true,
      },
    })

    if (!meeting || meeting.status === "DRAFT") {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 })
    }

    if (meeting.status === "CLOSED") {
      return NextResponse.json(
        { error: "Registration for this meeting is closed." },
        { status: 403 }
      )
    }

    const raw = await req.json()
    const parsed = publicRegistrationSchema.safeParse(raw)
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]
      return NextResponse.json(
        {
          error: firstIssue?.message || "Please check your registration details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      )
    }

    const data = parsed.data

    // Unique per meeting + email: upsert gracefully so returning registrants can
    // retrieve their meeting link / calendar invite without duplicate rows.
    const registration = await prisma.meetingRegistration.upsert({
      where: {
        meetingId_email: {
          meetingId: meeting.id,
          email: data.email,
        },
      },
      update: {
        fullName: data.fullName,
        address: data.address,
        phone: data.phone,
        joinIntent: data.joinIntent,
      },
      create: {
        meetingId: meeting.id,
        fullName: data.fullName,
        address: data.address,
        phone: data.phone,
        email: data.email,
        joinIntent: data.joinIntent,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        joinIntent: true,
        createdAt: true,
      },
    })

    return NextResponse.json(
      {
        ok: true,
        meetingUrl: meeting.meetingUrl,
        registration,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    )
  } catch (error) {
    console.error("[POST /api/meetings/[slug]/register]", error)
    return NextResponse.json(
      { error: "Could not complete registration. Please try again." },
      { status: 500 }
    )
  }
}
