import { prisma } from "@/lib/prisma"
import { maskPhoneE164, normalizePhoneInputToE164 } from "@/lib/phone"
import {
  dispatchSmsNotificationById,
  type SmsEventOutcome,
} from "@/lib/services/sms-notification-service"
import {
  getPlatformBrandName,
  renderSmsTemplate,
  SMS_TEMPLATE_KEYS,
  type SmsTemplateKey,
} from "@/lib/services/sms-templates"
import type { SmsNotificationLog, SmsNotificationType } from "@/lib/generated/client"

const DEFAULT_MAX_RETRIES = 3

export interface EffectiveTeachYifSmsSettings {
  enabled: boolean
  sendApplicantSubmission: boolean
  sendAdminSubmission: boolean
  sendApproval: boolean
  sendMoreInfo: boolean
  sendRejection: boolean
  sendAdminResubmission: boolean
  designatedAdminUserIds: string[]
}

export function formatTeachApplicationReference(applicationId: string): string {
  const compact = applicationId.replace(/-/g, "").slice(0, 8).toUpperCase()
  return `YIF-TCH-${compact}`
}

function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
  )
}

export async function getTeachYifSmsSettings(): Promise<EffectiveTeachYifSmsSettings> {
  try {
    const config = await prisma.teachYifSmsConfig.findUnique({
      where: { id: "default" },
    })
    if (!config) {
      return {
        enabled: true,
        sendApplicantSubmission: true,
        sendAdminSubmission: true,
        sendApproval: true,
        sendMoreInfo: true,
        sendRejection: true,
        sendAdminResubmission: true,
        designatedAdminUserIds: [],
      }
    }
    return {
      enabled: config.enabled,
      sendApplicantSubmission: config.sendApplicantSubmission,
      sendAdminSubmission: config.sendAdminSubmission,
      sendApproval: config.sendApproval,
      sendMoreInfo: config.sendMoreInfo,
      sendRejection: config.sendRejection,
      sendAdminResubmission: config.sendAdminResubmission,
      designatedAdminUserIds: config.designatedAdminUserIds ?? [],
    }
  } catch (err) {
    console.warn("[TeachYif SMS] Falling back to default SMS settings:", err)
    return {
      enabled: true,
      sendApplicantSubmission: true,
      sendAdminSubmission: true,
      sendApproval: true,
      sendMoreInfo: true,
      sendRejection: true,
      sendAdminResubmission: true,
      designatedAdminUserIds: [],
    }
  }
}

interface ResolvedAdminRecipient {
  userId: string | null
  name: string
  phoneE164: string
  recipientKey: string
}

/**
 * Resolves designated administrator recipients from existing ADMIN user accounts
 * (or admin-selected designatedAdminUserIds) plus optional TEACH_YIF_ADMIN_PHONES env variable.
 * Never uses hardcoded phone numbers and deduplicates by normalized E.164 number.
 */
async function resolveDesignatedAdminRecipients(
  settings: EffectiveTeachYifSmsSettings
): Promise<{
  recipients: ResolvedAdminRecipient[]
  invalidAdminErrors: string[]
}> {
  const whereClause: Record<string, unknown> = { role: "ADMIN" }
  if (settings.designatedAdminUserIds.length > 0) {
    whereClause.id = { in: settings.designatedAdminUserIds }
  }

  const adminUsers = await prisma.user.findMany({
    where: whereClause as any,
    select: { id: true, name: true, phoneNumber: true },
    orderBy: { createdAt: "asc" },
  })

  const byPhone = new Map<string, ResolvedAdminRecipient>()
  const invalidAdminErrors: string[] = []

  for (const admin of adminUsers) {
    const raw = admin.phoneNumber?.trim() || ""
    if (!raw) {
      invalidAdminErrors.push(`Admin ${admin.name} (${admin.id.slice(0, 8)}) has no phone number`)
      continue
    }
    const parsed = normalizePhoneInputToE164(raw)
    if (!parsed.ok) {
      invalidAdminErrors.push(
        `Admin ${admin.name} (${admin.id.slice(0, 8)}) has invalid phone (${parsed.error})`
      )
      continue
    }
    if (!byPhone.has(parsed.e164)) {
      byPhone.set(parsed.e164, {
        userId: admin.id,
        name: admin.name || "Administrator",
        phoneE164: parsed.e164,
        recipientKey: admin.id,
      })
    }
  }

  // Optional environment-configured fallback/additional designated admin numbers (no hardcoding)
  const envPhonesRaw = process.env.TEACH_YIF_ADMIN_PHONES?.trim() || ""
  if (envPhonesRaw) {
    const parts = envPhonesRaw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
    for (const part of parts) {
      const parsed = normalizePhoneInputToE164(part)
      if (parsed.ok && !byPhone.has(parsed.e164)) {
        byPhone.set(parsed.e164, {
          userId: null,
          name: "Administrator",
          phoneE164: parsed.e164,
          recipientKey: `env:${parsed.e164}`,
        })
      }
    }
  }

  return {
    recipients: Array.from(byPhone.values()),
    invalidAdminErrors,
  }
}

async function createAndDispatchSingleSms(params: {
  idempotencyKey: string
  notificationType: SmsNotificationType
  eventName: string
  instructorApplicationId: string
  referenceCode: string
  recipientUserId: string | null
  rawPhone: string
  recipientLabelForError: string
  templateKey: SmsTemplateKey
  templateVars: Record<string, string>
}): Promise<{ sent: boolean; deduplicated: boolean; log: SmsNotificationLog | null }> {
  const existing = await prisma.smsNotificationLog.findUnique({
    where: { idempotencyKey: params.idempotencyKey },
  })

  if (existing) {
    if (existing.status === "PENDING") {
      const dispatched = await dispatchSmsNotificationById(existing.id)
      return {
        sent: dispatched?.status === "SENT",
        deduplicated: true,
        log: dispatched ?? existing,
      }
    }
    return {
      sent: false,
      deduplicated: true,
      log: existing,
    }
  }

  const trimmedPhone = params.rawPhone.trim()
  const phoneParsed = normalizePhoneInputToE164(trimmedPhone)

  if (!phoneParsed.ok) {
    const errReason = trimmedPhone
      ? `${params.recipientLabelForError} phone number is invalid (${phoneParsed.error})`
      : `${params.recipientLabelForError} has no registered phone number`

    console.warn(
      `[TeachYif SMS] Cannot send (${params.eventName}) ref=${params.referenceCode}: ${errReason}`
    )

    try {
      const failedLog = await prisma.smsNotificationLog.create({
        data: {
          idempotencyKey: params.idempotencyKey,
          notificationType: params.notificationType,
          eventName: params.eventName,
          recipientUserId: params.recipientUserId,
          recipientPhone: trimmedPhone ? maskPhoneE164(trimmedPhone) : null,
          instructorApplicationId: params.instructorApplicationId,
          referenceCode: params.referenceCode,
          templateKey: params.templateKey,
          status: "FAILED",
          maxRetries: 0,
          errorMessage: errReason,
        },
      })
      return { sent: false, deduplicated: false, log: failedLog }
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        const race = await prisma.smsNotificationLog.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        })
        return { sent: false, deduplicated: true, log: race }
      }
      throw err
    }
  }

  const message = await renderSmsTemplate(params.templateKey, params.templateVars)

  let created: SmsNotificationLog
  try {
    created = await prisma.smsNotificationLog.create({
      data: {
        idempotencyKey: params.idempotencyKey,
        notificationType: params.notificationType,
        eventName: params.eventName,
        recipientUserId: params.recipientUserId,
        recipientPhone: phoneParsed.e164,
        instructorApplicationId: params.instructorApplicationId,
        referenceCode: params.referenceCode,
        templateKey: params.templateKey,
        message,
        status: "PENDING",
        maxRetries: DEFAULT_MAX_RETRIES,
      },
    })
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      const race = await prisma.smsNotificationLog.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      })
      return { sent: false, deduplicated: true, log: race }
    }
    throw err
  }

  const finalLog = await dispatchSmsNotificationById(created.id)
  return {
    sent: finalLog?.status === "SENT",
    deduplicated: false,
    log: finalLog ?? created,
  }
}

async function recordNoAdminRecipientIssue(params: {
  idempotencyKey: string
  notificationType: SmsNotificationType
  eventName: string
  instructorApplicationId: string
  referenceCode: string
  templateKey: SmsTemplateKey
  invalidAdminErrors: string[]
}): Promise<SmsNotificationLog | null> {
  const existing = await prisma.smsNotificationLog.findUnique({
    where: { idempotencyKey: params.idempotencyKey },
  })
  if (existing) return existing

  const detail =
    params.invalidAdminErrors.length > 0
      ? `No designated administrator with a valid phone number (${params.invalidAdminErrors[0]})`
      : "No designated administrator account with a registered phone number"

  console.warn(`[TeachYif SMS] (${params.eventName}) ref=${params.referenceCode}: ${detail}`)

  try {
    return await prisma.smsNotificationLog.create({
      data: {
        idempotencyKey: params.idempotencyKey,
        notificationType: params.notificationType,
        eventName: params.eventName,
        instructorApplicationId: params.instructorApplicationId,
        referenceCode: params.referenceCode,
        templateKey: params.templateKey,
        status: "FAILED",
        maxRetries: 0,
        errorMessage: detail.slice(0, 500),
      },
    })
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return prisma.smsNotificationLog.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      })
    }
    throw err
  }
}

/**
 * Event: `teach_yif.application_submitted`
 * Dispatches:
 * 1) Acknowledgement SMS to the applicant
 * 2) New application alert SMS to all designated administrators
 */
export async function notifyTeachApplicationSubmitted(
  applicationId: string,
  cycleOverride?: number
): Promise<SmsEventOutcome> {
  try {
    const settings = await getTeachYifSmsSettings()
    if (!settings.enabled) {
      return { triggered: false, reason: "TEACH_YIF_SMS_DISABLED", logs: [] }
    }

    const application = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: {
          select: { id: true, name: true, phoneNumber: true },
        },
      },
    })

    if (!application || !application.user) {
      return { triggered: false, reason: "APPLICATION_NOT_FOUND", logs: [] }
    }

    const cycle = cycleOverride ?? application.reviewCycle ?? 1
    const appRef = formatTeachApplicationReference(application.id)
    const platformName = getPlatformBrandName()
    const applicantName = application.user.name || "Applicant"

    const logs: SmsNotificationLog[] = []
    let anySent = false
    let allDeduplicated = true

    // A. SMS to Applicant
    if (settings.sendApplicantSubmission) {
      const applicantRes = await createAndDispatchSingleSms({
        idempotencyKey: `TEACH_YIF:SUBMITTED_APPLICANT:${application.id}:c${cycle}:${application.user.id}`,
        notificationType: "TEACH_APPLICATION_SUBMITTED_APPLICANT",
        eventName: "teach_yif.application_submitted",
        instructorApplicationId: application.id,
        referenceCode: appRef,
        recipientUserId: application.user.id,
        rawPhone: application.user.phoneNumber || "",
        recipientLabelForError: "Applicant",
        templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_SUBMITTED_APPLICANT,
        templateVars: {
          applicantName,
          platformName,
          applicationReference: appRef,
        },
      })
      if (applicantRes.sent) anySent = true
      if (!applicantRes.deduplicated) allDeduplicated = false
      if (applicantRes.log) logs.push(applicantRes.log)
    }

    // B. SMS to Designated Administrator(s)
    if (settings.sendAdminSubmission) {
      const { recipients, invalidAdminErrors } =
        await resolveDesignatedAdminRecipients(settings)

      if (recipients.length === 0) {
        allDeduplicated = false
        const issue = await recordNoAdminRecipientIssue({
          idempotencyKey: `TEACH_YIF:SUBMITTED_ADMIN:${application.id}:c${cycle}:NO_ADMIN_PHONE`,
          notificationType: "TEACH_APPLICATION_SUBMITTED_ADMIN",
          eventName: "teach_yif.application_submitted",
          instructorApplicationId: application.id,
          referenceCode: appRef,
          templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_SUBMITTED_ADMIN,
          invalidAdminErrors,
        })
        if (issue) logs.push(issue)
      } else {
        for (const admin of recipients) {
          const adminRes = await createAndDispatchSingleSms({
            idempotencyKey: `TEACH_YIF:SUBMITTED_ADMIN:${application.id}:c${cycle}:${admin.recipientKey}`,
            notificationType: "TEACH_APPLICATION_SUBMITTED_ADMIN",
            eventName: "teach_yif.application_submitted",
            instructorApplicationId: application.id,
            referenceCode: appRef,
            recipientUserId: admin.userId,
            rawPhone: admin.phoneE164,
            recipientLabelForError: "Administrator",
            templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_SUBMITTED_ADMIN,
            templateVars: {
              applicantName,
              platformName,
              applicationReference: appRef,
            },
          })
          if (adminRes.sent) anySent = true
          if (!adminRes.deduplicated) allDeduplicated = false
          if (adminRes.log) logs.push(adminRes.log)
        }
      }
    }

    return {
      triggered: anySent,
      deduplicated: logs.length > 0 && allDeduplicated,
      logs,
    }
  } catch (err) {
    console.error("[TeachYif SMS] Isolated error in notifyTeachApplicationSubmitted:", err)
    return { triggered: false, reason: "INTERNAL_NOTIFICATION_ERROR", logs: [] }
  }
}

/**
 * Event: `teach_yif.application_approved`
 * Strictly verifies that BOTH the application status is APPROVED and the user's
 * instructor permissions (`role === "EXPERT"` & `expertProfile.approvalStatus === "APPROVED"`)
 * are persisted in the database before sending the congratulations SMS.
 */
export async function notifyTeachApplicationApproved(
  applicationId: string,
  cycleOverride?: number
): Promise<SmsEventOutcome> {
  try {
    const settings = await getTeachYifSmsSettings()
    if (!settings.enabled || !settings.sendApproval) {
      return { triggered: false, reason: "APPROVAL_SMS_DISABLED", logs: [] }
    }

    const application = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phoneNumber: true,
            role: true,
            expertProfile: {
              select: { id: true, approvalStatus: true },
            },
          },
        },
      },
    })

    if (!application || !application.user) {
      return { triggered: false, reason: "APPLICATION_NOT_FOUND", logs: [] }
    }

    // Critical safeguard: verify DB status AND activated teaching eligibility
    const isEligibilityActivated =
      application.status === "APPROVED" &&
      application.user.role === "EXPERT" &&
      application.user.expertProfile?.approvalStatus === "APPROVED"

    if (!isEligibilityActivated) {
      return {
        triggered: false,
        reason: "APPROVAL_OR_ELIGIBILITY_NOT_COMMITTED",
        logs: [],
      }
    }

    const cycle = cycleOverride ?? application.reviewCycle ?? 1
    const appRef = formatTeachApplicationReference(application.id)

    const res = await createAndDispatchSingleSms({
      idempotencyKey: `TEACH_YIF:APPROVED_APPLICANT:${application.id}:c${cycle}:${application.user.id}`,
      notificationType: "TEACH_APPLICATION_APPROVED",
      eventName: "teach_yif.application_approved",
      instructorApplicationId: application.id,
      referenceCode: appRef,
      recipientUserId: application.user.id,
      rawPhone: application.user.phoneNumber || "",
      recipientLabelForError: "Applicant",
      templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_APPROVED_APPLICANT,
      templateVars: {
        applicantName: application.user.name || "Applicant",
        platformName: getPlatformBrandName(),
        applicationReference: appRef,
      },
    })

    return {
      triggered: res.sent,
      deduplicated: res.deduplicated,
      logs: res.log ? [res.log] : [],
    }
  } catch (err) {
    console.error("[TeachYif SMS] Isolated error in notifyTeachApplicationApproved:", err)
    return { triggered: false, reason: "INTERNAL_NOTIFICATION_ERROR", logs: [] }
  }
}

/**
 * Event: `teach_yif.additional_information_requested`
 * Verifies status is MORE_INFO and meaningful review feedback (`adminNote`) is saved in the DB.
 * Never includes private documents or internal notes in the SMS text.
 */
export async function notifyTeachApplicationMoreInfo(
  applicationId: string,
  cycleOverride?: number
): Promise<SmsEventOutcome> {
  try {
    const settings = await getTeachYifSmsSettings()
    if (!settings.enabled || !settings.sendMoreInfo) {
      return { triggered: false, reason: "MORE_INFO_SMS_DISABLED", logs: [] }
    }

    const application = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: {
          select: { id: true, name: true, phoneNumber: true },
        },
      },
    })

    if (!application || !application.user) {
      return { triggered: false, reason: "APPLICATION_NOT_FOUND", logs: [] }
    }

    if (
      application.status !== "MORE_INFO" ||
      !application.adminNote ||
      !application.adminNote.trim()
    ) {
      return {
        triggered: false,
        reason: "MORE_INFO_STATUS_OR_FEEDBACK_MISSING",
        logs: [],
      }
    }

    const cycle = cycleOverride ?? application.reviewCycle ?? 1
    const appRef = formatTeachApplicationReference(application.id)

    const res = await createAndDispatchSingleSms({
      idempotencyKey: `TEACH_YIF:MORE_INFO_APPLICANT:${application.id}:c${cycle}:${application.user.id}`,
      notificationType: "TEACH_APPLICATION_MORE_INFO",
      eventName: "teach_yif.additional_information_requested",
      instructorApplicationId: application.id,
      referenceCode: appRef,
      recipientUserId: application.user.id,
      rawPhone: application.user.phoneNumber || "",
      recipientLabelForError: "Applicant",
      templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_MORE_INFO_APPLICANT,
      templateVars: {
        applicantName: application.user.name || "Applicant",
        platformName: getPlatformBrandName(),
        applicationReference: appRef,
      },
    })

    return {
      triggered: res.sent,
      deduplicated: res.deduplicated,
      logs: res.log ? [res.log] : [],
    }
  } catch (err) {
    console.error("[TeachYif SMS] Isolated error in notifyTeachApplicationMoreInfo:", err)
    return { triggered: false, reason: "INTERNAL_NOTIFICATION_ERROR", logs: [] }
  }
}

/**
 * Event: `teach_yif.application_rejected`
 * Verifies rejection is committed in the DB (`status === "REJECTED"`).
 * Never sends for pending/under-review records and never exposes internal admin notes in SMS.
 */
export async function notifyTeachApplicationRejected(
  applicationId: string,
  cycleOverride?: number
): Promise<SmsEventOutcome> {
  try {
    const settings = await getTeachYifSmsSettings()
    if (!settings.enabled || !settings.sendRejection) {
      return { triggered: false, reason: "REJECTION_SMS_DISABLED", logs: [] }
    }

    const application = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: {
          select: { id: true, name: true, phoneNumber: true },
        },
      },
    })

    if (!application || !application.user) {
      return { triggered: false, reason: "APPLICATION_NOT_FOUND", logs: [] }
    }

    if (application.status !== "REJECTED") {
      return {
        triggered: false,
        reason: "APPLICATION_NOT_REJECTED",
        logs: [],
      }
    }

    const cycle = cycleOverride ?? application.reviewCycle ?? 1
    const appRef = formatTeachApplicationReference(application.id)

    const res = await createAndDispatchSingleSms({
      idempotencyKey: `TEACH_YIF:REJECTED_APPLICANT:${application.id}:c${cycle}:${application.user.id}`,
      notificationType: "TEACH_APPLICATION_REJECTED",
      eventName: "teach_yif.application_rejected",
      instructorApplicationId: application.id,
      referenceCode: appRef,
      recipientUserId: application.user.id,
      rawPhone: application.user.phoneNumber || "",
      recipientLabelForError: "Applicant",
      templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_REJECTED_APPLICANT,
      templateVars: {
        applicantName: application.user.name || "Applicant",
        platformName: getPlatformBrandName(),
        applicationReference: appRef,
      },
    })

    return {
      triggered: res.sent,
      deduplicated: res.deduplicated,
      logs: res.log ? [res.log] : [],
    }
  } catch (err) {
    console.error("[TeachYif SMS] Isolated error in notifyTeachApplicationRejected:", err)
    return { triggered: false, reason: "INTERNAL_NOTIFICATION_ERROR", logs: [] }
  }
}

/**
 * Event: `teach_yif.application_resubmitted`
 * Dispatches updated-application alert SMS to designated administrators when an applicant
 * provides additional information and resubmits their application.
 */
export async function notifyTeachApplicationResubmitted(
  applicationId: string,
  cycleOverride?: number
): Promise<SmsEventOutcome> {
  try {
    const settings = await getTeachYifSmsSettings()
    if (!settings.enabled || !settings.sendAdminResubmission) {
      return { triggered: false, reason: "RESUBMISSION_SMS_DISABLED", logs: [] }
    }

    const application = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: {
          select: { id: true, name: true },
        },
      },
    })

    if (!application || !application.user) {
      return { triggered: false, reason: "APPLICATION_NOT_FOUND", logs: [] }
    }

    if (application.status !== "PENDING" || !application.resubmittedAt) {
      return {
        triggered: false,
        reason: "APPLICATION_NOT_IN_RESUBMITTED_STATE",
        logs: [],
      }
    }

    const cycle = cycleOverride ?? application.reviewCycle ?? 2
    const appRef = formatTeachApplicationReference(application.id)
    const platformName = getPlatformBrandName()
    const applicantName = application.user.name || "Applicant"

    const { recipients, invalidAdminErrors } =
      await resolveDesignatedAdminRecipients(settings)

    const logs: SmsNotificationLog[] = []
    let anySent = false
    let allDeduplicated = true

    if (recipients.length === 0) {
      allDeduplicated = false
      const issue = await recordNoAdminRecipientIssue({
        idempotencyKey: `TEACH_YIF:RESUBMITTED_ADMIN:${application.id}:c${cycle}:NO_ADMIN_PHONE`,
        notificationType: "TEACH_APPLICATION_RESUBMITTED_ADMIN",
        eventName: "teach_yif.application_resubmitted",
        instructorApplicationId: application.id,
        referenceCode: appRef,
        templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_RESUBMITTED_ADMIN,
        invalidAdminErrors,
      })
      if (issue) logs.push(issue)
    } else {
      for (const admin of recipients) {
        const adminRes = await createAndDispatchSingleSms({
          idempotencyKey: `TEACH_YIF:RESUBMITTED_ADMIN:${application.id}:c${cycle}:${admin.recipientKey}`,
          notificationType: "TEACH_APPLICATION_RESUBMITTED_ADMIN",
          eventName: "teach_yif.application_resubmitted",
          instructorApplicationId: application.id,
          referenceCode: appRef,
          recipientUserId: admin.userId,
          rawPhone: admin.phoneE164,
          recipientLabelForError: "Administrator",
          templateKey: SMS_TEMPLATE_KEYS.TEACH_YIF_RESUBMITTED_ADMIN,
          templateVars: {
            applicantName,
            platformName,
            applicationReference: appRef,
          },
        })
        if (adminRes.sent) anySent = true
        if (!adminRes.deduplicated) allDeduplicated = false
        if (adminRes.log) logs.push(adminRes.log)
      }
    }

    return {
      triggered: anySent,
      deduplicated: logs.length > 0 && allDeduplicated,
      logs,
    }
  } catch (err) {
    console.error("[TeachYif SMS] Isolated error in notifyTeachApplicationResubmitted:", err)
    return { triggered: false, reason: "INTERNAL_NOTIFICATION_ERROR", logs: [] }
  }
}

export function triggerTeachApplicationSubmittedAsync(
  applicationId: string,
  cycle?: number
): void {
  setImmediate(() => {
    void notifyTeachApplicationSubmitted(applicationId, cycle).catch((err) => {
      console.error("[TeachYif SMS] Async submitted trigger error:", err)
    })
  })
}

export function triggerTeachApplicationApprovedAsync(
  applicationId: string,
  cycle?: number
): void {
  setImmediate(() => {
    void notifyTeachApplicationApproved(applicationId, cycle).catch((err) => {
      console.error("[TeachYif SMS] Async approved trigger error:", err)
    })
  })
}

export function triggerTeachApplicationMoreInfoAsync(
  applicationId: string,
  cycle?: number
): void {
  setImmediate(() => {
    void notifyTeachApplicationMoreInfo(applicationId, cycle).catch((err) => {
      console.error("[TeachYif SMS] Async more-info trigger error:", err)
    })
  })
}

export function triggerTeachApplicationRejectedAsync(
  applicationId: string,
  cycle?: number
): void {
  setImmediate(() => {
    void notifyTeachApplicationRejected(applicationId, cycle).catch((err) => {
      console.error("[TeachYif SMS] Async rejected trigger error:", err)
    })
  })
}

export function triggerTeachApplicationResubmittedAsync(
  applicationId: string,
  cycle?: number
): void {
  setImmediate(() => {
    void notifyTeachApplicationResubmitted(applicationId, cycle).catch((err) => {
      console.error("[TeachYif SMS] Async resubmitted trigger error:", err)
    })
  })
}

