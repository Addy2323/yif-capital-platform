import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cookies } from "next/headers"
import {
  formatTeachApplicationReference,
  triggerTeachApplicationResubmittedAsync,
  triggerTeachApplicationSubmittedAsync,
} from "@/lib/services/teach-yif-sms-service"

function sanitizeApplicationForApplicant<T extends Record<string, any>>(app: T) {
  const { internalNote: _internalNote, ...publicFields } = app
  return {
    ...publicFields,
    applicationReference: formatTeachApplicationReference(app.id),
  }
}

export async function GET() {
  try {
    const cookieStore = await cookies()
    const userId = cookieStore.get("user_id")?.value
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Find the latest application for this user
    const application = await prisma.instructorApplication.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    })

    return NextResponse.json({
      application: application ? sanitizeApplicationForApplicant(application) : null,
    })
  } catch (error) {
    console.error("GET become-instructor error:", error)
    return NextResponse.json({ error: "Failed to fetch application" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies()
    const userId = cookieStore.get("user_id")?.value
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, role: true },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    // If user is already an expert, no need to apply
    if (user.role === "EXPERT") {
      return NextResponse.json(
        { error: "You are already an approved instructor" },
        { status: 400 }
      )
    }

    // Check if there is an active application for this user
    const existing = await prisma.instructorApplication.findFirst({
      where: {
        userId,
        status: { in: ["PENDING", "UNDER_REVIEW", "MORE_INFO"] },
      },
      orderBy: { createdAt: "desc" },
    })

    if (existing && (existing.status === "PENDING" || existing.status === "UNDER_REVIEW")) {
      return NextResponse.json(
        { error: "You already have a pending application" },
        { status: 400 }
      )
    }

    const body = await req.json()
    const {
      occupation,
      company,
      experienceYears,
      expertise,
      courseTitle,
      courseCategory,
      courseDescription,
      education,
      certifications,
      linkedin,
      website,
      cvUrl,
      certificatesUrl,
      motivation,
    } = body

    const parsedExperience = Number(experienceYears)
    if (
      !occupation?.trim() ||
      experienceYears === undefined ||
      experienceYears === null ||
      experienceYears === "" ||
      Number.isNaN(parsedExperience) ||
      parsedExperience < 0 ||
      !expertise?.trim() ||
      !courseTitle?.trim() ||
      !courseCategory?.trim() ||
      !courseDescription?.trim() ||
      !education?.trim() ||
      !motivation?.trim()
    ) {
      return NextResponse.json({ error: "Required fields are missing" }, { status: 400 })
    }

    const now = new Date()

    // RESUBMISSION WORKFLOW: Update existing MORE_INFO application in-place & preserve audit history
    if (existing && existing.status === "MORE_INFO") {
      const nextCycle = (existing.reviewCycle ?? 1) + 1
      const priorHistory = Array.isArray(existing.reviewHistory)
        ? (existing.reviewHistory as unknown[])
        : []

      const updatedHistory = [
        ...priorHistory,
        {
          cycle: nextCycle,
          action: "APPLICANT_RESUBMITTED",
          previousStatus: existing.status,
          previousAdminNote: existing.adminNote,
          previousReviewedBy: existing.reviewedBy,
          previousReviewedAt: existing.reviewedAt,
          at: now.toISOString(),
        },
      ]

      const updatedApplication = await prisma.instructorApplication.update({
        where: { id: existing.id },
        data: {
          occupation: occupation.trim(),
          company: company?.trim() || null,
          experienceYears: parsedExperience,
          expertise: expertise.trim(),
          courseTitle: courseTitle.trim(),
          courseCategory: courseCategory.trim(),
          courseDescription: courseDescription.trim(),
          education: education.trim(),
          certifications: certifications?.trim() || null,
          linkedin: linkedin?.trim() || null,
          website: website?.trim() || null,
          cvUrl: cvUrl || existing.cvUrl || null,
          certificatesUrl: certificatesUrl || existing.certificatesUrl || null,
          motivation: motivation.trim(),
          status: "PENDING",
          reviewCycle: nextCycle,
          resubmittedAt: now,
          reviewHistory: updatedHistory as any,
        },
      })

      // Event: teach_yif.application_resubmitted -> Notify designated administrators asynchronously
      triggerTeachApplicationResubmittedAsync(updatedApplication.id, nextCycle)

      return NextResponse.json({
        success: true,
        resubmitted: true,
        application: sanitizeApplicationForApplicant(updatedApplication),
      })
    }

    // NEW SUBMISSION WORKFLOW
    const application = await prisma.instructorApplication.create({
      data: {
        userId,
        occupation: occupation.trim(),
        company: company?.trim() || null,
        experienceYears: parsedExperience,
        expertise: expertise.trim(),
        courseTitle: courseTitle.trim(),
        courseCategory: courseCategory.trim(),
        courseDescription: courseDescription.trim(),
        education: education.trim(),
        certifications: certifications?.trim() || null,
        linkedin: linkedin?.trim() || null,
        website: website?.trim() || null,
        cvUrl: cvUrl || null,
        certificatesUrl: certificatesUrl || null,
        motivation: motivation.trim(),
        status: "PENDING",
        reviewCycle: 1,
        reviewHistory: [
          {
            cycle: 1,
            action: "SUBMITTED",
            at: now.toISOString(),
          },
        ] as any,
      },
    })

    // Event: teach_yif.application_submitted -> Notify applicant & designated administrators asynchronously
    triggerTeachApplicationSubmittedAsync(application.id, 1)

    return NextResponse.json({
      success: true,
      resubmitted: false,
      application: sanitizeApplicationForApplicant(application),
    })
  } catch (error) {
    console.error("POST become-instructor error:", error)
    return NextResponse.json({ error: "Failed to submit application" }, { status: 500 })
  }
}
