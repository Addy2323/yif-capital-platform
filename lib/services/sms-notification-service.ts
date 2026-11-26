import { prisma } from "@/lib/prisma"
import { maskPhoneE164, normalizePhoneInputToE164 } from "@/lib/phone"
import { sendTransactionalSms, SmsDeliveryError } from "@/lib/sms"
import {
  getPlatformBrandName,
  renderSmsTemplate,
  SMS_TEMPLATE_KEYS,
} from "@/lib/services/sms-templates"
import type { SmsNotificationLog } from "@/lib/generated/client"

const DEFAULT_MAX_RETRIES = 3

/** Exponential backoff schedule in milliseconds (30s, 2m, 10m) */
let retryBackoffMsSchedule = [30_000, 120_000, 600_000]

export function setRetryBackoffScheduleForTests(msList: number[] | null): void {
  retryBackoffMsSchedule = msList ?? [30_000, 120_000, 600_000]
}

function getRetryDelayMs(retryAttemptNumber: number): number {
  const idx = Math.max(
    0,
    Math.min(retryAttemptNumber - 1, retryBackoffMsSchedule.length - 1)
  )
  return retryBackoffMsSchedule[idx] ?? 60_000
}

export interface ScheduleValidationResult {
  valid: boolean
  error?: string
  parsedDate?: Date
  normalizedStartTime?: string
  normalizedEndTime?: string
}

function parseTimeToMinutes(raw: unknown): { minutes: number; formatted: string } | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // 24-hour HH:MM
  const match24 = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)$/)
  if (match24) {
    const h = Number(match24[1])
    const m = Number(match24[2])
    return {
      minutes: h * 60 + m,
      formatted: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    }
  }

  // 12-hour h:mm AM/PM
  const match12 = trimmed.match(/^(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)$/i)
  if (match12) {
    let h = Number(match12[1])
    const m = Number(match12[2])
    const meridiem = match12[3].toUpperCase()
    if (meridiem === "PM" && h !== 12) h += 12
    if (meridiem === "AM" && h === 12) h = 0
    return {
      minutes: h * 60 + m,
      formatted: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    }
  }

  return null
}

/**
 * Validates appointment date, session starting time, and session ending time.
 * Ensures startTime < endTime and scheduledDate is a valid calendar date.
 */
export function validateBookingSchedule(
  scheduledDate: unknown,
  startTime: unknown,
  endTime: unknown
): ScheduleValidationResult {
  if (!scheduledDate) {
    return { valid: false, error: "Appointment date is required" }
  }

  const parsedDate =
    scheduledDate instanceof Date ? scheduledDate : new Date(String(scheduledDate))
  if (Number.isNaN(parsedDate.getTime())) {
    return { valid: false, error: "Invalid appointment date" }
  }

  const start = parseTimeToMinutes(startTime)
  if (!start) {
    return { valid: false, error: "Invalid or missing session start time" }
  }

  const end = parseTimeToMinutes(endTime)
  if (!end) {
    return { valid: false, error: "Invalid or missing session end time" }
  }

  if (end.minutes <= start.minutes) {
    return { valid: false, error: "Session end time must be after start time" }
  }

  return {
    valid: true,
    parsedDate,
    normalizedStartTime: start.formatted,
    normalizedEndTime: end.formatted,
  }
}

export function formatBookingReference(bookingId: string): string {
  const compact = bookingId.replace(/-/g, "").slice(0, 8).toUpperCase()
  return `YIF-BK-${compact}`
}

export function formatEnrollmentReference(enrollmentId: string): string {
  const compact = enrollmentId.replace(/-/g, "").slice(0, 8).toUpperCase()
  return `YIF-EN-${compact}`
}

function formatAppointmentDateForSms(date: Date): string {
  // Date-only ISO strings (YYYY-MM-DD) parse as 00:00:00Z; formatting in Africa/Dar_es_Salaam (+03:00)
  // preserves the intended calendar day in Tanzania.
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Dar_es_Salaam",
  }).format(date)
}

function formatServiceLabel(
  sessionType: string,
  category: string,
  topic?: string | null
): string {
  const sessionLabels: Record<string, string> = {
    ONLINE: "Online Consultation",
    PHYSICAL: "In-Person Consultation",
    GROUP: "Group Session",
    VIP_PRIVATE: "VIP Private Session",
  }
  const categoryLabels: Record<string, string> = {
    STOCK_MARKET: "Stock Market",
    BONDS_FIXED_INCOME: "Bonds & Fixed Income",
    MUTUAL_FUNDS: "Mutual Funds",
    PERSONAL_FINANCE: "Personal Finance",
    REAL_ESTATE_ALT: "Real Estate & Alternatives",
    ENTREPRENEURSHIP_BUSINESS: "Entrepreneurship & Business",
    INSURANCE_RISK: "Insurance & Risk",
    SACCOS_COOPERATIVE: "SACCOS & Cooperatives",
  }

  const base = sessionLabels[sessionType] || sessionType
  const cleanTopic = topic?.trim()
  if (cleanTopic) {
    return `${base} (${cleanTopic.slice(0, 50)})`
  }
  const cat = categoryLabels[category] || category.replace(/_/g, " ")
  return `${base} (${cat})`
}

function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
  )
}

function scheduleNonBlockingTimer(logId: string, delayMs: number): void {
  const timer = setTimeout(() => {
    void dispatchSmsNotificationById(logId).catch((err) => {
      console.error("[SMS Retry] Scheduled retry failed unexpectedly:", err)
    })
  }, delayMs)

  if (typeof timer === "object" && timer !== null && "unref" in timer) {
    timer.unref()
  }
}

export interface SmsEventOutcome {
  triggered: boolean
  deduplicated?: boolean
  reason?: string
  logs: SmsNotificationLog[]
}

/**
 * Atomically claims a PENDING notification log row (locking status -> PROCESSING)
 * and sends it via the configured SMS provider with controlled retry handling.
 */
export async function dispatchSmsNotificationById(
  logId: string
): Promise<SmsNotificationLog | null> {
  const now = new Date()

  // Atomic optimistic lock prevents duplicate concurrent sends
  const claimed = await prisma.smsNotificationLog.updateMany({
    where: {
      id: logId,
      status: "PENDING",
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    data: {
      status: "PROCESSING",
    },
  })

  if (claimed.count === 0) {
    return prisma.smsNotificationLog.findUnique({ where: { id: logId } })
  }

  const current = await prisma.smsNotificationLog.findUnique({
    where: { id: logId },
  })
  if (!current) return null

  if (!current.recipientPhone || !current.message) {
    return prisma.smsNotificationLog.update({
      where: { id: logId },
      data: {
        status: "FAILED",
        nextRetryAt: null,
        errorMessage:
          current.errorMessage || "Missing recipient phone number or SMS message body",
      },
    })
  }

  const maskedPhone = maskPhoneE164(current.recipientPhone)

  try {
    const result = await sendTransactionalSms(current.recipientPhone, current.message)

    // Note: SENT means accepted by the SMS gateway (DELIVERED is reserved for confirmed handset delivery receipts)
    const updated = await prisma.smsNotificationLog.update({
      where: { id: logId },
      data: {
        status: "SENT",
        provider: result.provider,
        providerReference: result.providerReference,
        sentAt: new Date(),
        nextRetryAt: null,
        errorMessage: null,
      },
    })

    console.info(
      `[SMS Notification] SENT (${current.eventName}) ref=${current.referenceCode} to=${maskedPhone} provider=${result.provider}`
    )
    return updated
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    const isSmsErr = err instanceof SmsDeliveryError
    const uncertain = isSmsErr && err.uncertainDelivery
    const retryable = isSmsErr ? err.retryable && !uncertain : false
    const nextRetryCount = current.retryCount + 1

    if (retryable && current.retryCount < current.maxRetries) {
      const delayMs = getRetryDelayMs(nextRetryCount)
      const nextRetryAt = new Date(Date.now() + delayMs)

      const scheduled = await prisma.smsNotificationLog.update({
        where: { id: logId },
        data: {
          status: "PENDING",
          provider: isSmsErr ? err.provider ?? current.provider : current.provider,
          retryCount: nextRetryCount,
          nextRetryAt,
          errorMessage: errMsg.slice(0, 500),
        },
      })

      console.warn(
        `[SMS Notification] Temporary failure (${current.eventName}) to ${maskedPhone}; retry ${nextRetryCount}/${current.maxRetries} scheduled in ${Math.round(delayMs / 1000)}s: ${errMsg}`
      )
      scheduleNonBlockingTimer(logId, delayMs)
      return scheduled
    }

    const finalError = uncertain
      ? `${errMsg} (automatic retry suppressed because provider delivery is uncertain)`
      : errMsg

    const failed = await prisma.smsNotificationLog.update({
      where: { id: logId },
      data: {
        status: "FAILED",
        provider: isSmsErr ? err.provider ?? current.provider : current.provider,
        retryCount: uncertain ? current.retryCount : nextRetryCount,
        nextRetryAt: null,
        errorMessage: finalError.slice(0, 500),
      },
    })

    console.error(
      `[SMS Notification] FAILED (${current.eventName}) to ${maskedPhone}: ${finalError}`
    )
    return failed
  }
}

/**
 * Sweeps due PENDING retries from the database (e.g., after server restart or cron tick).
 */
export async function processDueSmsRetries(limit = 25): Promise<number> {
  const now = new Date()
  const dueLogs = await prisma.smsNotificationLog.findMany({
    where: {
      status: "PENDING",
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true },
  })

  for (const item of dueLogs) {
    await dispatchSmsNotificationById(item.id)
  }

  return dueLogs.length
}

/**
 * Event handler: `booking.actionable`
 * Verifies that an appointment booking is saved, valid, assigned to an APPROVED expert,
 * and actionable according to payment rules before notifying the expert once.
 */
export async function notifyExpertBookingActionable(
  bookingId: string
): Promise<SmsEventOutcome> {
  try {
    const booking = await prisma.expertBooking.findUnique({
      where: { id: bookingId },
      include: {
        user: {
          select: { id: true, name: true },
        },
        payment: {
          select: { id: true, status: true, amount: true },
        },
        expert: {
          include: {
            user: {
              select: { id: true, name: true, phoneNumber: true },
            },
          },
        },
      },
    })

    if (!booking) {
      return { triggered: false, reason: "BOOKING_NOT_FOUND", logs: [] }
    }

    // 1. Validate schedule integrity
    const scheduleCheck = validateBookingSchedule(
      booking.scheduledDate,
      booking.startTime,
      booking.endTime
    )
    if (!scheduleCheck.valid) {
      return {
        triggered: false,
        reason: `INVALID_BOOKING_SCHEDULE:${scheduleCheck.error}`,
        logs: [],
      }
    }

    // 2. Reject cancelled / completed / non-actionable bookings
    if (
      booking.status === "CANCELLED" ||
      booking.status === "NO_SHOW" ||
      booking.status === "COMPLETED"
    ) {
      return {
        triggered: false,
        reason: `BOOKING_STATUS_${booking.status}`,
        logs: [],
      }
    }

    // 3. Enforce existing booking payment lifecycle:
    // Paid bookings (price > 0) start as PENDING checkout drafts and only become actionable
    // once Snippe payment is verified (payment.status === "success" and booking.status === "CONFIRMED").
    const requiresPayment = (booking.price ?? 0) > 0
    if (requiresPayment) {
      const paymentVerified =
        booking.status === "CONFIRMED" && booking.payment?.status === "success"
      if (!paymentVerified) {
        return {
          triggered: false,
          reason: "BOOKING_AWAITING_VERIFIED_PAYMENT",
          logs: [],
        }
      }
    }

    // 4. Verify assigned expert exists and is APPROVED
    if (!booking.expert || booking.expert.approvalStatus !== "APPROVED" || !booking.expert.user) {
      const noExpertKey = `BOOKING_ACTIONABLE:${booking.id}:INELIGIBLE_EXPERT`
      const existingIssue = await prisma.smsNotificationLog.findUnique({
        where: { idempotencyKey: noExpertKey },
      })
      if (existingIssue) {
        return {
          triggered: false,
          deduplicated: true,
          reason: "INELIGIBLE_EXPERT",
          logs: [existingIssue],
        }
      }
      const issueLog = await prisma.smsNotificationLog.create({
        data: {
          idempotencyKey: noExpertKey,
          notificationType: "EXPERT_BOOKING_NEW",
          eventName: "booking.actionable",
          recipientUserId: booking.expert?.userId ?? null,
          bookingId: booking.id,
          referenceCode: formatBookingReference(booking.id),
          templateKey: SMS_TEMPLATE_KEYS.EXPERT_BOOKING_NEW,
          status: "FAILED",
          maxRetries: 0,
          errorMessage: "Assigned expert is missing or not in APPROVED status",
        },
      })
      return { triggered: false, reason: "INELIGIBLE_EXPERT", logs: [issueLog] }
    }

    const expertUser = booking.expert.user
    const idempotencyKey = `BOOKING_ACTIONABLE:${booking.id}:${expertUser.id}`
    const bookingRef = formatBookingReference(booking.id)

    // 5. Idempotency check
    const existingLog = await prisma.smsNotificationLog.findUnique({
      where: { idempotencyKey },
    })
    if (existingLog) {
      if (existingLog.status === "PENDING") {
        const dispatched = await dispatchSmsNotificationById(existingLog.id)
        return {
          triggered: dispatched?.status === "SENT",
          deduplicated: true,
          logs: dispatched ? [dispatched] : [existingLog],
        }
      }
      return {
        triggered: false,
        deduplicated: true,
        reason: "DUPLICATE_EVENT_IGNORED",
        logs: [existingLog],
      }
    }

    // 6. Validate & normalize expert's registered phone number
    const rawPhone = expertUser.phoneNumber?.trim() || ""
    const phoneParsed = normalizePhoneInputToE164(rawPhone)

    if (!phoneParsed.ok) {
      const errReason = rawPhone
        ? `Expert phone number is invalid (${phoneParsed.error})`
        : "Expert has no registered phone number"
      console.warn(
        `[SMS Notification] Cannot notify expert userId=${expertUser.id} for booking=${bookingRef}: ${errReason}`
      )
      try {
        const failedLog = await prisma.smsNotificationLog.create({
          data: {
            idempotencyKey,
            notificationType: "EXPERT_BOOKING_NEW",
            eventName: "booking.actionable",
            recipientUserId: expertUser.id,
            recipientPhone: rawPhone ? maskPhoneE164(rawPhone) : null,
            bookingId: booking.id,
            referenceCode: bookingRef,
            templateKey: SMS_TEMPLATE_KEYS.EXPERT_BOOKING_NEW,
            status: "FAILED",
            maxRetries: 0,
            errorMessage: errReason,
          },
        })
        return { triggered: false, reason: "INVALID_EXPERT_PHONE", logs: [failedLog] }
      } catch (createErr) {
        if (isUniqueConstraintError(createErr)) {
          const raceLog = await prisma.smsNotificationLog.findUnique({
            where: { idempotencyKey },
          })
          return {
            triggered: false,
            deduplicated: true,
            logs: raceLog ? [raceLog] : [],
          }
        }
        throw createErr
      }
    }

    // 7. Render centralized SMS template
    const message = await renderSmsTemplate(SMS_TEMPLATE_KEYS.EXPERT_BOOKING_NEW, {
      expertName: expertUser.name || "Expert",
      platformName: getPlatformBrandName(),
      studentName: booking.user?.name || "Customer",
      serviceName: formatServiceLabel(
        booking.sessionType,
        booking.category,
        booking.topic
      ),
      appointmentDate: formatAppointmentDateForSms(booking.scheduledDate),
      startTime: scheduleCheck.normalizedStartTime || booking.startTime,
      endTime: scheduleCheck.normalizedEndTime || booking.endTime,
      bookingReference: bookingRef,
    })

    // 8. Persist PENDING notification record with unique idempotency constraint
    let createdLog: SmsNotificationLog
    try {
      createdLog = await prisma.smsNotificationLog.create({
        data: {
          idempotencyKey,
          notificationType: "EXPERT_BOOKING_NEW",
          eventName: "booking.actionable",
          recipientUserId: expertUser.id,
          recipientPhone: phoneParsed.e164,
          bookingId: booking.id,
          referenceCode: bookingRef,
          templateKey: SMS_TEMPLATE_KEYS.EXPERT_BOOKING_NEW,
          message,
          status: "PENDING",
          maxRetries: DEFAULT_MAX_RETRIES,
        },
      })
    } catch (createErr) {
      if (isUniqueConstraintError(createErr)) {
        const raceLog = await prisma.smsNotificationLog.findUnique({
          where: { idempotencyKey },
        })
        return {
          triggered: false,
          deduplicated: true,
          reason: "DUPLICATE_EVENT_IGNORED",
          logs: raceLog ? [raceLog] : [],
        }
      }
      throw createErr
    }

    const finalLog = await dispatchSmsNotificationById(createdLog.id)
    return {
      triggered: finalLog?.status === "SENT",
      logs: [finalLog ?? createdLog],
    }
  } catch (err) {
    // Strict failure isolation: never throw out into booking/payment callers
    console.error("[SMS Notification] Isolated error in notifyExpertBookingActionable:", err)
    return {
      triggered: false,
      reason: "INTERNAL_NOTIFICATION_ERROR",
      logs: [],
    }
  }
}

/**
 * Event handler: `enrollment.activated`
 * Strictly verifies backend payment status (for paid courses) and instructor eligibility
 * before notifying each assigned approved instructor exactly once.
 */
export async function notifyCourseEnrollmentActivated(
  enrollmentId: string
): Promise<SmsEventOutcome> {
  try {
    const enrollment = await prisma.lmsCourseEnrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        user: {
          select: { id: true, name: true },
        },
        payment: {
          select: {
            id: true,
            userId: true,
            courseId: true,
            status: true,
            paymentType: true,
            amount: true,
          },
        },
        course: {
          include: {
            expert: {
              include: {
                user: {
                  select: { id: true, name: true, phoneNumber: true },
                },
              },
            },
          },
        },
      },
    })

    if (!enrollment || !enrollment.course) {
      return { triggered: false, reason: "ENROLLMENT_NOT_FOUND", logs: [] }
    }

    const course = enrollment.course
    const requiresPayment = !course.isFree && (course.price ?? 0) > 0

    // 1. Critical backend payment verification for paid courses
    if (requiresPayment) {
      const payment = enrollment.payment
      const isVerifiedPayment =
        Boolean(payment) &&
        payment!.status === "success" &&
        payment!.userId === enrollment.userId &&
        (!payment!.courseId || payment!.courseId === course.id)

      if (!isVerifiedPayment) {
        return {
          triggered: false,
          reason: "COURSE_PAYMENT_NOT_VERIFIED",
          logs: [],
        }
      }
    }

    const enrollmentRef = formatEnrollmentReference(enrollment.id)

    // 2. Resolve assigned and APPROVED instructors (supports 1 or multiple unique instructors)
    const assignedProfiles = course.expert ? [course.expert] : []
    const uniqueEligibleByUser = new Map<
      string,
      NonNullable<typeof course.expert>
    >()
    for (const profile of assignedProfiles) {
      if (profile && profile.approvalStatus === "APPROVED" && profile.user) {
        uniqueEligibleByUser.set(profile.user.id, profile)
      }
    }

    const eligibleInstructors = Array.from(uniqueEligibleByUser.values())

    if (eligibleInstructors.length === 0) {
      const issueKey = `ENROLLMENT_ACTIVATED:${enrollment.id}:NO_ELIGIBLE_INSTRUCTOR`
      const existingIssue = await prisma.smsNotificationLog.findUnique({
        where: { idempotencyKey: issueKey },
      })
      if (existingIssue) {
        return {
          triggered: false,
          deduplicated: true,
          reason: "NO_ELIGIBLE_INSTRUCTOR",
          logs: [existingIssue],
        }
      }

      const assignedStatus = assignedProfiles[0]?.approvalStatus
      const reasonMsg =
        assignedProfiles.length === 0
          ? "Course has no assigned instructor"
          : `Assigned instructor is not approved (status: ${assignedStatus})`

      console.warn(
        `[SMS Notification] Skipping instructor SMS for enrollment=${enrollmentRef} course=${course.id}: ${reasonMsg}`
      )

      try {
        const issueLog = await prisma.smsNotificationLog.create({
          data: {
            idempotencyKey: issueKey,
            notificationType: "COURSE_ENROLLMENT_NEW",
            eventName: "enrollment.activated",
            recipientUserId: assignedProfiles[0]?.userId ?? null,
            enrollmentId: enrollment.id,
            courseId: course.id,
            referenceCode: enrollmentRef,
            templateKey: SMS_TEMPLATE_KEYS.COURSE_ENROLLMENT_NEW,
            status: "FAILED",
            maxRetries: 0,
            errorMessage: reasonMsg,
          },
        })
        return {
          triggered: false,
          reason: "NO_ELIGIBLE_INSTRUCTOR",
          logs: [issueLog],
        }
      } catch (createErr) {
        if (isUniqueConstraintError(createErr)) {
          const raceIssue = await prisma.smsNotificationLog.findUnique({
            where: { idempotencyKey: issueKey },
          })
          return {
            triggered: false,
            deduplicated: true,
            reason: "NO_ELIGIBLE_INSTRUCTOR",
            logs: raceIssue ? [raceIssue] : [],
          }
        }
        throw createErr
      }
    }

    // 3. Notify each eligible assigned instructor exactly once
    const resultLogs: SmsNotificationLog[] = []
    let anySent = false
    let allDeduplicated = true

    for (const instructorProfile of eligibleInstructors) {
      const instructorUser = instructorProfile.user
      const idempotencyKey = `ENROLLMENT_ACTIVATED:${enrollment.id}:${instructorUser.id}`

      const existingLog = await prisma.smsNotificationLog.findUnique({
        where: { idempotencyKey },
      })

      if (existingLog) {
        if (existingLog.status === "PENDING") {
          const dispatched = await dispatchSmsNotificationById(existingLog.id)
          if (dispatched?.status === "SENT") anySent = true
          resultLogs.push(dispatched ?? existingLog)
        } else {
          resultLogs.push(existingLog)
        }
        continue
      }

      allDeduplicated = false

      const rawPhone = instructorUser.phoneNumber?.trim() || ""
      const phoneParsed = normalizePhoneInputToE164(rawPhone)

      if (!phoneParsed.ok) {
        const errReason = rawPhone
          ? `Instructor phone number is invalid (${phoneParsed.error})`
          : "Instructor has no registered phone number"
        console.warn(
          `[SMS Notification] Cannot notify instructor userId=${instructorUser.id} for enrollment=${enrollmentRef}: ${errReason}`
        )

        try {
          const failedLog = await prisma.smsNotificationLog.create({
            data: {
              idempotencyKey,
              notificationType: "COURSE_ENROLLMENT_NEW",
              eventName: "enrollment.activated",
              recipientUserId: instructorUser.id,
              recipientPhone: rawPhone ? maskPhoneE164(rawPhone) : null,
              enrollmentId: enrollment.id,
              courseId: course.id,
              referenceCode: enrollmentRef,
              templateKey: SMS_TEMPLATE_KEYS.COURSE_ENROLLMENT_NEW,
              status: "FAILED",
              maxRetries: 0,
              errorMessage: errReason,
            },
          })
          resultLogs.push(failedLog)
        } catch (createErr) {
          if (isUniqueConstraintError(createErr)) {
            const raceLog = await prisma.smsNotificationLog.findUnique({
              where: { idempotencyKey },
            })
            if (raceLog) resultLogs.push(raceLog)
          } else {
            throw createErr
          }
        }
        continue
      }

      const message = await renderSmsTemplate(SMS_TEMPLATE_KEYS.COURSE_ENROLLMENT_NEW, {
        instructorName: instructorUser.name || "Instructor",
        platformName: getPlatformBrandName(),
        studentName: enrollment.user?.name || "Student",
        courseTitle: course.title,
        enrollmentReference: enrollmentRef,
        enrollmentStatus: "Successfully Enrolled",
        paymentConfirmationNote: requiresPayment
          ? "The student's payment has been confirmed."
          : "The student's free course enrollment has been activated.",
      })

      let createdLog: SmsNotificationLog | null = null
      try {
        createdLog = await prisma.smsNotificationLog.create({
          data: {
            idempotencyKey,
            notificationType: "COURSE_ENROLLMENT_NEW",
            eventName: "enrollment.activated",
            recipientUserId: instructorUser.id,
            recipientPhone: phoneParsed.e164,
            enrollmentId: enrollment.id,
            courseId: course.id,
            referenceCode: enrollmentRef,
            templateKey: SMS_TEMPLATE_KEYS.COURSE_ENROLLMENT_NEW,
            message,
            status: "PENDING",
            maxRetries: DEFAULT_MAX_RETRIES,
          },
        })
      } catch (createErr) {
        if (isUniqueConstraintError(createErr)) {
          const raceLog = await prisma.smsNotificationLog.findUnique({
            where: { idempotencyKey },
          })
          if (raceLog) resultLogs.push(raceLog)
          continue
        }
        throw createErr
      }

      const finalLog = await dispatchSmsNotificationById(createdLog.id)
      if (finalLog?.status === "SENT") anySent = true
      resultLogs.push(finalLog ?? createdLog)
    }

    return {
      triggered: anySent,
      deduplicated: allDeduplicated,
      logs: resultLogs,
    }
  } catch (err) {
    // Strict failure isolation: never interrupt enrollment or payment processing
    console.error("[SMS Notification] Isolated error in notifyCourseEnrollmentActivated:", err)
    return {
      triggered: false,
      reason: "INTERNAL_NOTIFICATION_ERROR",
      logs: [],
    }
  }
}

/**
 * Non-blocking async fire-and-forget wrapper for `booking.actionable`
 * so API endpoints never block on external SMS gateway latency.
 */
export function triggerExpertBookingSmsAsync(bookingId: string): void {
  setImmediate(() => {
    void notifyExpertBookingActionable(bookingId).catch((err) => {
      console.error("[SMS Notification] Async booking trigger error:", err)
    })
  })
}

/**
 * Non-blocking async fire-and-forget wrapper for `enrollment.activated`
 * so API & webhook endpoints never block on external SMS gateway latency.
 */
export function triggerCourseEnrollmentSmsAsync(enrollmentId: string): void {
  setImmediate(() => {
    void notifyCourseEnrollmentActivated(enrollmentId).catch((err) => {
      console.error("[SMS Notification] Async enrollment trigger error:", err)
    })
  })
}

