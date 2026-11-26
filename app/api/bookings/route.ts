import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cookies } from "next/headers"
import {
  formatBookingReference,
  triggerExpertBookingSmsAsync,
  validateBookingSchedule,
} from "@/lib/services/sms-notification-service"

async function getCurrentUserId() {
  const cookieStore = await cookies()
  return cookieStore.get("user_id")?.value || null
}

// GET — Fetch bookings for the current user (as learner or expert)
export async function GET(req: NextRequest) {
  try {
    const userId = await getCurrentUserId()
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const role = searchParams.get("role") || "user" // "user" or "expert"
    const status = searchParams.get("status") // PENDING, CONFIRMED, COMPLETED, CANCELLED

    let bookings

    if (role === "expert") {
      // Fetch expert's profile first
      const expertProfile = await prisma.expertProfile.findUnique({
        where: { userId },
        select: { id: true }
      })

      if (!expertProfile) {
        return NextResponse.json({ error: "No expert profile found" }, { status: 404 })
      }

      const where: any = { expertId: expertProfile.id }
      if (status) where.status = status

      bookings = await prisma.expertBooking.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, phoneNumber: true, avatar: true }
          }
        },
        orderBy: { scheduledDate: "desc" }
      })
    } else {
      // Fetch as learner/investor
      const where: any = { userId }
      if (status) where.status = status

      bookings = await prisma.expertBooking.findMany({
        where,
        include: {
          expert: {
            include: {
              user: {
                select: { id: true, name: true, email: true, avatar: true }
              }
            }
          }
        },
        orderBy: { scheduledDate: "desc" }
      })
    }

    return NextResponse.json(bookings)
  } catch (error) {
    console.error("Fetch bookings error:", error)
    return NextResponse.json({ error: "Failed to fetch bookings" }, { status: 500 })
  }
}

// POST — Create a new booking (learner books an expert session)
export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId()
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const {
      expertId,
      sessionType,
      category,
      topic,
      scheduledDate,
      startTime,
      endTime,
      price,
      notes,
      location,
    } = body

    // Validate required fields
    if (!expertId || !sessionType || !category || !scheduledDate || !startTime || !endTime) {
      return NextResponse.json(
        { error: "Missing required fields: expertId, sessionType, category, scheduledDate, startTime, endTime" },
        { status: 400 }
      )
    }

    const scheduleCheck = validateBookingSchedule(scheduledDate, startTime, endTime)
    if (!scheduleCheck.valid || !scheduleCheck.parsedDate) {
      return NextResponse.json(
        { error: scheduleCheck.error || "Invalid appointment date or time" },
        { status: 400 }
      )
    }

    const customer = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true }
    })
    if (!customer) {
      return NextResponse.json({ error: "Customer account not found" }, { status: 401 })
    }

    // Verify the expert exists and is approved
    const expert = await prisma.expertProfile.findUnique({
      where: { id: expertId },
      select: { id: true, userId: true, approvalStatus: true, hourlyRate: true, currency: true }
    })

    if (!expert) {
      return NextResponse.json({ error: "Expert not found" }, { status: 404 })
    }

    if (expert.approvalStatus !== "APPROVED") {
      return NextResponse.json({ error: "Expert is not currently accepting bookings" }, { status: 400 })
    }

    // Generate a YIF Meet room URL for online sessions
    const bookingId = crypto.randomUUID()
    const roomSlug = `yif-${bookingId.replace(/-/g, "").substring(0, 10)}`
    const meetingUrl =
      sessionType === "ONLINE" || sessionType === "VIP_PRIVATE"
        ? `https://meet.yifcapital.co.tz/rooms/${roomSlug}`
        : null

    const resolvedPrice =
      typeof price === "number" && Number.isFinite(price) ? price : expert.hourlyRate

    // Create the booking
    const booking = await prisma.expertBooking.create({
      data: {
        id: bookingId,
        userId,
        expertId,
        sessionType: sessionType as any,
        category: category as any,
        topic: topic || null,
        scheduledDate: scheduleCheck.parsedDate,
        startTime: scheduleCheck.normalizedStartTime || startTime,
        endTime: scheduleCheck.normalizedEndTime || endTime,
        price: resolvedPrice,
        currency: expert.currency,
        meetingUrl,
        location: location || null,
        notes: notes || null,
        status: "PENDING"
      },
      include: {
        expert: {
          include: {
            user: { select: { name: true, email: true } }
          }
        }
      }
    })

    // Only notify immediately if no payment is required (resolvedPrice <= 0).
    // Paid bookings trigger notifications once Snippe payment is verified.
    if (resolvedPrice <= 0) {
      await prisma.notification.create({
        data: {
          userId: expert.userId,
          type: "BOOKING",
          title: "New Booking Request",
          message: `A new ${sessionType.toLowerCase()} consultation booking has been requested for ${scheduleCheck.parsedDate.toLocaleDateString()}.`,
          actionUrl: `/expert/bookings`
        }
      })

      triggerExpertBookingSmsAsync(booking.id)
    }

    return NextResponse.json({
      ...booking,
      bookingReference: formatBookingReference(bookingId)
    })
  } catch (error) {
    console.error("Create booking error:", error)
    return NextResponse.json({ error: "Failed to create booking" }, { status: 500 })
  }
}
