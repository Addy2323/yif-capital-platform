import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cookies } from "next/headers"
import { maskPhoneE164 } from "@/lib/phone"
import { formatTeachApplicationReference } from "@/lib/services/teach-yif-sms-service"

async function isAdmin() {
  const cookieStore = await cookies()
  const userId = cookieStore.get("user_id")?.value
  if (!userId) return false
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  return user?.role === "ADMIN"
}

// GET all instructor applications with user info and per-applicant SMS notification history
export async function GET(req: NextRequest) {
  try {
    if (!(await isAdmin())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const status = searchParams.get("status") // PENDING, UNDER_REVIEW, APPROVED, REJECTED, MORE_INFO

    const where = status ? { status: status as any } : {}

    const applications = await prisma.instructorApplication.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, phoneNumber: true, avatar: true } },
        reviewer: { select: { id: true, name: true } },
        smsNotificationLogs: {
          orderBy: { createdAt: "desc" },
          include: {
            recipientUser: { select: { id: true, name: true, role: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    })

    const enriched = applications.map((app) => ({
      ...app,
      applicationReference: formatTeachApplicationReference(app.id),
      smsNotificationLogs: app.smsNotificationLogs.map((log) => ({
        id: log.id,
        notificationType: log.notificationType,
        eventName: log.eventName,
        status: log.status,
        provider: log.provider,
        providerReference: log.providerReference,
        recipientName: log.recipientUser?.name || null,
        recipientRole: log.recipientUser?.role || null,
        recipientPhoneMasked: log.recipientPhone
          ? maskPhoneE164(log.recipientPhone)
          : null,
        retryCount: log.retryCount,
        errorMessage: log.errorMessage,
        createdAt: log.createdAt,
        sentAt: log.sentAt,
        deliveredAt: log.deliveredAt,
      })),
    }))

    return NextResponse.json(enriched)
  } catch (error) {
    console.error("Fetch applications error:", error)
    return NextResponse.json({ error: "Failed to fetch applications" }, { status: 500 })
  }
}
