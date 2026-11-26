import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cookies } from "next/headers"
import {
  formatTeachApplicationReference,
  triggerTeachApplicationApprovedAsync,
  triggerTeachApplicationMoreInfoAsync,
  triggerTeachApplicationRejectedAsync,
} from "@/lib/services/teach-yif-sms-service"

const ALLOWED_STATUSES = new Set([
  "PENDING",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "MORE_INFO",
])

async function getAuthorizedAdminId(): Promise<string | null> {
  const cookieStore = await cookies()
  const userId = cookieStore.get("user_id")?.value
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  })
  return user?.role === "ADMIN" ? userId : null
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ applicationId: string }> }
) {
  try {
    const adminUserId = await getAuthorizedAdminId()
    if (!adminUserId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { applicationId } = await context.params
    const body = await req.json()
    const { status, adminNote, internalNote } = body as {
      status?: string
      adminNote?: string
      internalNote?: string
    }

    if (!status || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Valid application status is required" },
        { status: 400 }
      )
    }

    const application = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: { select: { id: true, role: true } },
      },
    })

    if (!application) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 })
    }

    const resolvedAdminNote =
      adminNote !== undefined ? String(adminNote).trim() : application.adminNote || ""
    const resolvedInternalNote =
      internalNote !== undefined
        ? String(internalNote).trim() || null
        : application.internalNote

    // Phase 4 requirement: ensure meaningful review feedback is saved when requesting MORE_INFO
    if (status === "MORE_INFO" && !resolvedAdminNote) {
      return NextResponse.json(
        {
          error:
            "Please provide review feedback explaining what additional information is needed from the applicant.",
        },
        { status: 400 }
      )
    }

    const statusTransitioned = application.status !== status

    // Detect if a finalized application (APPROVED / REJECTED) is legitimately entering a new review cycle
    const wasFinalized =
      application.status === "APPROVED" || application.status === "REJECTED"
    const isReopeningCycle =
      wasFinalized &&
      statusTransitioned &&
      (status === "PENDING" || status === "UNDER_REVIEW" || status === "MORE_INFO")

    const nextCycle = isReopeningCycle
      ? (application.reviewCycle ?? 1) + 1
      : application.reviewCycle ?? 1

    const now = new Date()
    const priorHistory = Array.isArray(application.reviewHistory)
      ? (application.reviewHistory as unknown[])
      : []

    const updatedHistory = [
      ...priorHistory,
      {
        cycle: nextCycle,
        action: "ADMIN_REVIEW_DECISION",
        fromStatus: application.status,
        toStatus: status,
        adminNote: resolvedAdminNote || null,
        reviewedBy: adminUserId,
        at: now.toISOString(),
      },
    ]

    // Atomic database transaction: status update + instructor activation/deactivation commit together.
    // If any DB operation fails, nothing commits and NO SMS is dispatched.
    const updated = await prisma.$transaction(async (tx) => {
      const savedApp = await tx.instructorApplication.update({
        where: { id: applicationId },
        data: {
          status: status as any,
          adminNote: resolvedAdminNote || null,
          internalNote: resolvedInternalNote,
          reviewCycle: nextCycle,
          reviewHistory: updatedHistory as any,
          reviewedBy: adminUserId,
          reviewedAt: now,
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      })

      if (status === "APPROVED") {
        // 1. Promote User role to EXPERT (unless already ADMIN)
        if (application.user.role !== "ADMIN") {
          await tx.user.update({
            where: { id: application.userId },
            data: { role: "EXPERT" },
          })
        }

        // 2. Create or update ExpertProfile with APPROVED status
        const spec = application.courseCategory
        await tx.expertProfile.upsert({
          where: { userId: application.userId },
          create: {
            userId: application.userId,
            bio: application.motivation || "",
            headline: `${application.occupation} & Instructor`,
            experienceYears: application.experienceYears,
            specializations: [spec as any],
            hourlyRate: 50000,
            location: "Dar es Salaam",
            cvUrl: application.cvUrl,
            certificationsUrl: application.certificatesUrl,
            approvalStatus: "APPROVED",
          },
          update: {
            bio: application.motivation || "",
            headline: `${application.occupation} & Instructor`,
            experienceYears: application.experienceYears,
            specializations: [spec as any],
            cvUrl: application.cvUrl,
            certificationsUrl: application.certificatesUrl,
            approvalStatus: "APPROVED",
          },
        })
      } else if (status === "REJECTED") {
        // Revert role only if currently EXPERT (preserve PRO / INSTITUTIONAL / ADMIN roles)
        if (application.user.role === "EXPERT") {
          await tx.user.update({
            where: { id: application.userId },
            data: { role: "FREE" },
          })
        }
        await tx.expertProfile.updateMany({
          where: { userId: application.userId },
          data: { approvalStatus: "REJECTED" },
        })
      }

      return savedApp
    })

    // Dispatch automated SMS & in-app notifications ONLY after the DB transaction commits
    // and only when the application actually transitions to the target status.
    if (statusTransitioned) {
      if (status === "APPROVED") {
        prisma.notification
          .create({
            data: {
              userId: application.userId,
              type: "EXPERT_RESPONSE",
              title: "Teach on YIF Application Approved",
              message:
                "Congratulations! Your Teach on YIF application has been approved. You can now access your Instructor Dashboard.",
              actionUrl: "/expert",
            },
          })
          .catch((err) => console.warn("In-app approval notification warning:", err))

        triggerTeachApplicationApprovedAsync(updated.id, nextCycle)
      } else if (status === "MORE_INFO") {
        prisma.notification
          .create({
            data: {
              userId: application.userId,
              type: "EXPERT_RESPONSE",
              title: "Additional Information Needed — Teach on YIF",
              message:
                "Please review the feedback on your Teach on YIF application and update your details.",
              actionUrl: "/lms/become-instructor",
            },
          })
          .catch((err) => console.warn("In-app more-info notification warning:", err))

        triggerTeachApplicationMoreInfoAsync(updated.id, nextCycle)
      } else if (status === "REJECTED") {
        prisma.notification
          .create({
            data: {
              userId: application.userId,
              type: "EXPERT_RESPONSE",
              title: "Update on Your Teach on YIF Application",
              message:
                "Your Teach on YIF application has been reviewed. Please check your account for review feedback.",
              actionUrl: "/lms/become-instructor",
            },
          })
          .catch((err) => console.warn("In-app rejection notification warning:", err))

        triggerTeachApplicationRejectedAsync(updated.id, nextCycle)
      }
    }

    return NextResponse.json({
      ...updated,
      applicationReference: formatTeachApplicationReference(updated.id),
    })
  } catch (error) {
    console.error("Update application error:", error)
    return NextResponse.json({ error: "Failed to update application" }, { status: 500 })
  }
}
