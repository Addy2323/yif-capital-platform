import { NextRequest, NextResponse } from "next/server"
import { getAdminUserId } from "@/lib/admin-auth"
import { prisma } from "@/lib/prisma"
import { maskPhoneE164, normalizePhoneInputToE164 } from "@/lib/phone"
import { getTeachYifSmsSettings } from "@/lib/services/teach-yif-sms-service"
import { listSmsTemplatesForAdmin } from "@/lib/services/sms-templates"

/**
 * GET /api/admin/teach-sms-settings
 * Returns Teach on YIF SMS notification preferences, eligible ADMIN users, and Teach on YIF SMS templates.
 */
export async function GET() {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const [settings, adminUsers, allTemplates] = await Promise.all([
      getTeachYifSmsSettings(),
      prisma.user.findMany({
        where: { role: "ADMIN" },
        select: { id: true, name: true, email: true, phoneNumber: true },
        orderBy: { createdAt: "asc" },
      }),
      listSmsTemplatesForAdmin(),
    ])

    const admins = adminUsers.map((u) => {
      const raw = u.phoneNumber?.trim() || ""
      const parsed = normalizePhoneInputToE164(raw)
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        phoneMasked: raw ? maskPhoneE164(parsed.ok ? parsed.e164 : raw) : null,
        hasValidPhone: parsed.ok,
      }
    })

    const teachTemplates = allTemplates.filter((t) => t.key.startsWith("TEACH_YIF_"))

    return NextResponse.json({
      settings,
      admins,
      templates: teachTemplates,
    })
  } catch (error) {
    console.error("[ADMIN_TEACH_SMS_SETTINGS_GET]", error)
    return NextResponse.json(
      { error: "Failed to load Teach on YIF SMS settings" },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/admin/teach-sms-settings
 * Updates Teach on YIF SMS notification preferences and designated administrator recipients.
 */
export async function PUT(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const {
      enabled,
      sendApplicantSubmission,
      sendAdminSubmission,
      sendApproval,
      sendMoreInfo,
      sendRejection,
      sendAdminResubmission,
      designatedAdminUserIds,
    } = body as {
      enabled?: boolean
      sendApplicantSubmission?: boolean
      sendAdminSubmission?: boolean
      sendApproval?: boolean
      sendMoreInfo?: boolean
      sendRejection?: boolean
      sendAdminResubmission?: boolean
      designatedAdminUserIds?: string[]
    }

    let validAdminIds: string[] | undefined
    if (Array.isArray(designatedAdminUserIds)) {
      const verifiedAdmins = await prisma.user.findMany({
        where: {
          id: { in: designatedAdminUserIds },
          role: "ADMIN",
        },
        select: { id: true },
      })
      validAdminIds = verifiedAdmins.map((a) => a.id)
    }

    const current = await getTeachYifSmsSettings()

    const updated = await prisma.teachYifSmsConfig.upsert({
      where: { id: "default" },
      update: {
        enabled: typeof enabled === "boolean" ? enabled : current.enabled,
        sendApplicantSubmission:
          typeof sendApplicantSubmission === "boolean"
            ? sendApplicantSubmission
            : current.sendApplicantSubmission,
        sendAdminSubmission:
          typeof sendAdminSubmission === "boolean"
            ? sendAdminSubmission
            : current.sendAdminSubmission,
        sendApproval:
          typeof sendApproval === "boolean" ? sendApproval : current.sendApproval,
        sendMoreInfo:
          typeof sendMoreInfo === "boolean" ? sendMoreInfo : current.sendMoreInfo,
        sendRejection:
          typeof sendRejection === "boolean" ? sendRejection : current.sendRejection,
        sendAdminResubmission:
          typeof sendAdminResubmission === "boolean"
            ? sendAdminResubmission
            : current.sendAdminResubmission,
        designatedAdminUserIds: validAdminIds ?? current.designatedAdminUserIds,
        updatedBy: adminId,
      },
      create: {
        id: "default",
        enabled: typeof enabled === "boolean" ? enabled : true,
        sendApplicantSubmission:
          typeof sendApplicantSubmission === "boolean" ? sendApplicantSubmission : true,
        sendAdminSubmission:
          typeof sendAdminSubmission === "boolean" ? sendAdminSubmission : true,
        sendApproval: typeof sendApproval === "boolean" ? sendApproval : true,
        sendMoreInfo: typeof sendMoreInfo === "boolean" ? sendMoreInfo : true,
        sendRejection: typeof sendRejection === "boolean" ? sendRejection : true,
        sendAdminResubmission:
          typeof sendAdminResubmission === "boolean" ? sendAdminResubmission : true,
        designatedAdminUserIds: validAdminIds ?? [],
        updatedBy: adminId,
      },
    })

    return NextResponse.json({ message: "Teach on YIF SMS settings saved", settings: updated })
  } catch (error) {
    console.error("[ADMIN_TEACH_SMS_SETTINGS_PUT]", error)
    return NextResponse.json(
      { error: "Failed to save Teach on YIF SMS settings" },
      { status: 500 }
    )
  }
}

