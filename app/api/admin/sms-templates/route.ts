import { NextRequest, NextResponse } from "next/server"
import { getAdminUserId } from "@/lib/admin-auth"
import {
  DEFAULT_SMS_TEMPLATES,
  listSmsTemplatesForAdmin,
  type SmsTemplateKey,
  upsertSmsTemplateForAdmin,
} from "@/lib/services/sms-templates"

/**
 * GET /api/admin/sms-templates
 * Lists centralized SMS templates (with custom overrides and variable metadata) for administrators.
 */
export async function GET() {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const templates = await listSmsTemplatesForAdmin()
    return NextResponse.json({ templates })
  } catch (error) {
    console.error("[ADMIN_SMS_TEMPLATES_GET]", error)
    return NextResponse.json(
      { error: "Failed to load SMS templates" },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/admin/sms-templates
 * Allows administrators to customize SMS notification wording without changing booking/enrollment code.
 */
export async function PUT(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { key, messageBody, name, isActive } = body as {
      key?: string
      messageBody?: string
      name?: string
      isActive?: boolean
    }

    if (!key || !Object.prototype.hasOwnProperty.call(DEFAULT_SMS_TEMPLATES, key)) {
      return NextResponse.json(
        { error: "Invalid SMS template key" },
        { status: 400 }
      )
    }

    if (typeof messageBody !== "string" || !messageBody.trim()) {
      return NextResponse.json(
        { error: "Template messageBody is required" },
        { status: 400 }
      )
    }

    const saved = await upsertSmsTemplateForAdmin({
      key: key as SmsTemplateKey,
      body: messageBody,
      name,
      isActive,
      updatedBy: adminId,
    })

    return NextResponse.json({ message: "Template saved", template: saved })
  } catch (error) {
    console.error("[ADMIN_SMS_TEMPLATES_PUT]", error)
    return NextResponse.json(
      { error: "Failed to update SMS template" },
      { status: 500 }
    )
  }
}

