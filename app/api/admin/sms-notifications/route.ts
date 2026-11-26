import { NextRequest, NextResponse } from "next/server"
import { getAdminUserId } from "@/lib/admin-auth"
import { prisma } from "@/lib/prisma"
import { maskPhoneE164 } from "@/lib/phone"

/**
 * GET /api/admin/sms-notifications
 * Protected admin endpoint for monitoring automated booking & enrollment SMS delivery logs.
 * Phone numbers are masked in responses to protect personal contact data.
 */
export async function GET(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const status = searchParams.get("status") || undefined
    const notificationType = searchParams.get("type") || undefined
    const instructorApplicationId = searchParams.get("applicationId") || undefined
    const limit = Math.min(Math.max(Number(searchParams.get("limit") || "50"), 1), 200)

    const where: Record<string, unknown> = {}
    if (status) where.status = status
    if (notificationType) where.notificationType = notificationType
    if (instructorApplicationId) where.instructorApplicationId = instructorApplicationId

    const [logs, groupedCounts] = await Promise.all([
      prisma.smsNotificationLog.findMany({
        where: where as any,
        orderBy: { createdAt: "desc" },
        take: limit,
        include: {
          recipientUser: {
            select: { id: true, name: true, role: true },
          },
        },
      }),
      prisma.smsNotificationLog.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ])

    const sanitizedLogs = logs.map((log) => ({
      id: log.id,
      notificationType: log.notificationType,
      eventName: log.eventName,
      referenceCode: log.referenceCode,
      recipientUserId: log.recipientUserId,
      recipientName: log.recipientUser?.name || null,
      recipientPhoneMasked: log.recipientPhone
        ? maskPhoneE164(log.recipientPhone)
        : null,
      bookingId: log.bookingId,
      enrollmentId: log.enrollmentId,
      courseId: log.courseId,
      instructorApplicationId: log.instructorApplicationId,
      templateKey: log.templateKey,
      provider: log.provider,
      providerReference: log.providerReference,
      status: log.status,
      retryCount: log.retryCount,
      maxRetries: log.maxRetries,
      nextRetryAt: log.nextRetryAt,
      errorMessage: log.errorMessage,
      createdAt: log.createdAt,
      sentAt: log.sentAt,
      deliveredAt: log.deliveredAt,
    }))

    const stats = Object.fromEntries(
      groupedCounts.map((g) => [g.status, g._count._all])
    )

    return NextResponse.json({ stats, logs: sanitizedLogs })
  } catch (error) {
    console.error("[ADMIN_SMS_NOTIFICATIONS_GET]", error)
    return NextResponse.json(
      { error: "Failed to fetch SMS notification logs" },
      { status: 500 }
    )
  }
}

