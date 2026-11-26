import { prisma } from "@/lib/prisma"

export const SMS_TEMPLATE_KEYS = {
  EXPERT_BOOKING_NEW: "EXPERT_BOOKING_NEW",
  COURSE_ENROLLMENT_NEW: "COURSE_ENROLLMENT_NEW",
  TEACH_YIF_SUBMITTED_APPLICANT: "TEACH_YIF_SUBMITTED_APPLICANT",
  TEACH_YIF_SUBMITTED_ADMIN: "TEACH_YIF_SUBMITTED_ADMIN",
  TEACH_YIF_APPROVED_APPLICANT: "TEACH_YIF_APPROVED_APPLICANT",
  TEACH_YIF_MORE_INFO_APPLICANT: "TEACH_YIF_MORE_INFO_APPLICANT",
  TEACH_YIF_REJECTED_APPLICANT: "TEACH_YIF_REJECTED_APPLICANT",
  TEACH_YIF_RESUBMITTED_ADMIN: "TEACH_YIF_RESUBMITTED_ADMIN",
} as const

export type SmsTemplateKey =
  (typeof SMS_TEMPLATE_KEYS)[keyof typeof SMS_TEMPLATE_KEYS]

export interface SmsTemplateDefinition {
  key: SmsTemplateKey
  name: string
  description: string
  defaultBody: string
  availableVariables: string[]
}

export const DEFAULT_SMS_TEMPLATES: Record<SmsTemplateKey, SmsTemplateDefinition> = {
  EXPERT_BOOKING_NEW: {
    key: "EXPERT_BOOKING_NEW",
    name: "New Expert Appointment Booking",
    description:
      "Sent automatically to an approved expert when a customer submits an actionable appointment booking.",
    defaultBody: [
      "Hello {{expertName}}, you have received a new appointment booking request on {{platformName}}.",
      "",
      "Student: {{studentName}}",
      "Service: {{serviceName}}",
      "Date: {{appointmentDate}}",
      "Time: {{startTime}} - {{endTime}}",
      "",
      "Booking Ref: {{bookingReference}}",
      "",
      "Please sign in to your dashboard to review the booking and respond.",
      "",
      "Thank you.",
    ].join("\n"),
    availableVariables: [
      "expertName",
      "platformName",
      "studentName",
      "serviceName",
      "appointmentDate",
      "startTime",
      "endTime",
      "bookingReference",
    ],
  },
  COURSE_ENROLLMENT_NEW: {
    key: "COURSE_ENROLLMENT_NEW",
    name: "New Course Enrollment Activated",
    description:
      "Sent automatically to the assigned approved instructor when a student's course enrollment is activated after payment verification (or free course activation).",
    defaultBody: [
      "Hello {{instructorName}},",
      "",
      "Good news! A new student has successfully enrolled in your course on {{platformName}}.",
      "",
      "Student: {{studentName}}",
      "Course: {{courseTitle}}",
      "Enrollment Ref: {{enrollmentReference}}",
      "Status: {{enrollmentStatus}}",
      "",
      "{{paymentConfirmationNote}}",
      "",
      "Please visit your instructor dashboard to view the student's enrollment.",
      "",
      "Thank you.",
    ].join("\n"),
    availableVariables: [
      "instructorName",
      "platformName",
      "studentName",
      "courseTitle",
      "enrollmentReference",
      "enrollmentStatus",
      "paymentConfirmationNote",
    ],
  },
  TEACH_YIF_SUBMITTED_APPLICANT: {
    key: "TEACH_YIF_SUBMITTED_APPLICANT",
    name: "Teach on YIF — Application Received (Applicant)",
    description:
      "Acknowledgement SMS sent automatically to the applicant when a Teach on YIF application is submitted.",
    defaultBody:
      "Hello {{applicantName}}, thank you for applying to teach on {{platformName}}! Your application ({{applicationReference}}) has been received and is under review. We'll notify you once a decision is made. Thank you!",
    availableVariables: [
      "applicantName",
      "platformName",
      "applicationReference",
    ],
  },
  TEACH_YIF_SUBMITTED_ADMIN: {
    key: "TEACH_YIF_SUBMITTED_ADMIN",
    name: "Teach on YIF — New Application Alert (Admin)",
    description:
      "Alert SMS sent automatically to designated administrators when a new Teach on YIF application is submitted.",
    defaultBody:
      "{{platformName}}: A new Teach on YIF application has been submitted by {{applicantName}}. Ref: {{applicationReference}}. Please log in to the Admin Dashboard to review the applicant's qualifications and take action.",
    availableVariables: [
      "applicantName",
      "platformName",
      "applicationReference",
    ],
  },
  TEACH_YIF_APPROVED_APPLICANT: {
    key: "TEACH_YIF_APPROVED_APPLICANT",
    name: "Teach on YIF — Application Approved (Applicant)",
    description:
      "Congratulations SMS sent automatically to the applicant after administrator approval and instructor activation succeed.",
    defaultBody:
      "Congratulations {{applicantName}}! 🎉 Your application to teach on {{platformName}} has been approved. Welcome aboard! You can now access your teaching dashboard and proceed with the next steps. Thank you for joining {{platformName}}.",
    availableVariables: [
      "applicantName",
      "platformName",
      "applicationReference",
    ],
  },
  TEACH_YIF_MORE_INFO_APPLICANT: {
    key: "TEACH_YIF_MORE_INFO_APPLICANT",
    name: "Teach on YIF — Additional Information Required (Applicant)",
    description:
      "Sent automatically to the applicant when an administrator saves review feedback requesting additional information.",
    defaultBody:
      "Hello {{applicantName}}, we need a little more information to complete your Teach on YIF application ({{applicationReference}}). Please log in to your {{platformName}} account and check the review feedback for the next steps.",
    availableVariables: [
      "applicantName",
      "platformName",
      "applicationReference",
    ],
  },
  TEACH_YIF_REJECTED_APPLICANT: {
    key: "TEACH_YIF_REJECTED_APPLICANT",
    name: "Teach on YIF — Application Decision (Applicant)",
    description:
      "Respectful notification SMS sent automatically to the applicant after an application rejection is recorded.",
    defaultBody:
      "Hello {{applicantName}}, thank you for your interest in teaching on {{platformName}}. Unfortunately, your application ({{applicationReference}}) was not approved at this time. Please check your account for the review feedback. We appreciate your interest.",
    availableVariables: [
      "applicantName",
      "platformName",
      "applicationReference",
    ],
  },
  TEACH_YIF_RESUBMITTED_ADMIN: {
    key: "TEACH_YIF_RESUBMITTED_ADMIN",
    name: "Teach on YIF — Additional Information Resubmitted (Admin)",
    description:
      "Alert SMS sent automatically to designated administrators when an applicant updates and resubmits their Teach on YIF application.",
    defaultBody:
      "{{platformName}}: {{applicantName}} has submitted additional information for Teach on YIF application {{applicationReference}}. Please review the updated application in your Admin Dashboard.",
    availableVariables: [
      "applicantName",
      "platformName",
      "applicationReference",
    ],
  },
}

export function getPlatformBrandName(): string {
  const fromEnv =
    process.env.NEXT_PUBLIC_PLATFORM_NAME?.trim() ||
    process.env.PLATFORM_NAME?.trim()
  return fromEnv && fromEnv.length > 0 ? fromEnv : "YIF Capital"
}

export function interpolateTemplate(
  templateBody: string,
  variables: Record<string, string>
): string {
  return templateBody
    .replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, varName: string) => {
      return Object.prototype.hasOwnProperty.call(variables, varName)
        ? variables[varName]
        : ""
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Resolves the active SMS template body from the database if customized by an admin,
 * falling back cleanly to the built-in default template.
 */
export async function renderSmsTemplate(
  key: SmsTemplateKey,
  variables: Record<string, string>
): Promise<string> {
  const def = DEFAULT_SMS_TEMPLATES[key]
  let bodyToUse = def.defaultBody

  try {
    const custom = await prisma.smsTemplate.findUnique({
      where: { key },
    })
    if (custom && custom.isActive && custom.body.trim().length > 0) {
      bodyToUse = custom.body
    }
  } catch (err) {
    console.warn(`[SMS Templates] Falling back to default template for ${key}:`, err)
  }

  return interpolateTemplate(bodyToUse, variables)
}

export async function listSmsTemplatesForAdmin() {
  const dbTemplates = await prisma.smsTemplate.findMany()
  const byKey = new Map(dbTemplates.map((t) => [t.key, t]))

  return (Object.keys(DEFAULT_SMS_TEMPLATES) as SmsTemplateKey[]).map((key) => {
    const def = DEFAULT_SMS_TEMPLATES[key]
    const custom = byKey.get(key)
    return {
      key,
      name: custom?.name || def.name,
      description: custom?.description || def.description,
      body: custom?.body || def.defaultBody,
      defaultBody: def.defaultBody,
      isCustomized: Boolean(custom),
      isActive: custom ? custom.isActive : true,
      availableVariables: def.availableVariables,
      updatedAt: custom?.updatedAt || null,
      updatedBy: custom?.updatedBy || null,
    }
  })
}

export async function upsertSmsTemplateForAdmin(params: {
  key: SmsTemplateKey
  body: string
  name?: string
  isActive?: boolean
  updatedBy: string
}) {
  const def = DEFAULT_SMS_TEMPLATES[params.key]
  if (!def) {
    throw new Error(`Unsupported SMS template key: ${params.key}`)
  }

  const cleanBody = params.body.trim()
  if (!cleanBody) {
    throw new Error("Template message body cannot be empty")
  }

  return prisma.smsTemplate.upsert({
    where: { key: params.key },
    update: {
      body: cleanBody,
      name: params.name?.trim() || def.name,
      isActive: params.isActive ?? true,
      updatedBy: params.updatedBy,
    },
    create: {
      key: params.key,
      name: params.name?.trim() || def.name,
      description: def.description,
      body: cleanBody,
      isActive: params.isActive ?? true,
      updatedBy: params.updatedBy,
    },
  })
}
