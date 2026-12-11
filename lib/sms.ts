/**
 * Transactional & OTP SMS delivery:
 * 1) Beem Africa — BEEM_API_KEY + BEEM_SECRET_KEY (recommended for TZ/Africa)
 * 2) Twilio — TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_PHONE_NUMBER
 * If neither is configured in development, logs to console only.
 */

import { maskPhoneE164 } from "./phone"

export interface SmsSendResult {
  provider: "beem" | "twilio" | "dev"
  providerReference: string | null
}

export class SmsDeliveryError extends Error {
  readonly retryable: boolean
  readonly uncertainDelivery: boolean
  readonly statusCode?: number
  readonly provider?: string

  constructor(
    message: string,
    opts: {
      retryable: boolean
      uncertainDelivery?: boolean
      statusCode?: number
      provider?: string
    }
  ) {
    super(message)
    this.name = "SmsDeliveryError"
    this.retryable = opts.retryable
    this.uncertainDelivery = Boolean(opts.uncertainDelivery)
    this.statusCode = opts.statusCode
    this.provider = opts.provider
  }
}

export type SmsTransportOverrideFn = (
  phoneE164: string,
  message: string
) => Promise<SmsSendResult>

let smsTransportOverride: SmsTransportOverrideFn | null = null

/**
 * Allows automated server-side tests to intercept outbound SMS calls
 * without sending live messages or spending SMS provider balance.
 */
export function setSmsTransportOverrideForTests(
  fn: SmsTransportOverrideFn | null
): void {
  smsTransportOverride = fn
}

const OTP_MESSAGE = (code: string) =>
  `Your YIF Capital verification code is: ${code}. Valid for 5 minutes. Do not share this code.`

function destAddrFromE164(e164: string): string {
  return e164.replace(/^\+/, "").replace(/\s/g, "")
}

function isRetryableHttpStatus(status: number): boolean {
  return (
    status === 408 ||
    status === 425 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  )
}

async function sendViaBeem(phoneE164: string, message: string): Promise<SmsSendResult> {
  const apiKey = process.env.BEEM_API_KEY
  const secret = process.env.BEEM_SECRET_KEY
  const sourceAddr = process.env.BEEM_SENDER_ID || "INFO"
  const url = process.env.BEEM_SMS_URL || "https://apisms.beem.africa/v1/send"

  if (!apiKey || !secret) {
    throw new SmsDeliveryError("BEEM_NOT_CONFIGURED", {
      retryable: false,
      provider: "beem",
    })
  }

  const destAddr = destAddrFromE164(phoneE164)
  const maskedPhone = maskPhoneE164(phoneE164)

  console.info(`[SMS] Sending via Beem to ${maskedPhone} (source: ${sourceAddr})`)

  // Beem dashboard may provide the secret as a base64-encoded string.
  // Determine the actual secret to use: try the raw value first;
  // if it looks like base64 (ends with =), also prepare the decoded variant.
  const isBase64 = /^[A-Za-z0-9+/]+=+$/.test(secret) || /^[A-Za-z0-9+/]{4,}$/.test(secret)
  const decodedSecret = isBase64
    ? Buffer.from(secret, "base64").toString("utf-8")
    : null

  // Build the request body once
  const body = JSON.stringify({
    source_addr: sourceAddr,
    schedule_time: null,
    encoding: 0,
    message,
    recipients: [{ recipient_id: 1, dest_addr: destAddr }],
  })

  // Try with the raw secret first
  const secretsToTry = [secret, ...(decodedSecret && decodedSecret !== secret ? [decodedSecret] : [])]

  let lastData: Record<string, unknown> = {}
  let lastRawBody = ""

  for (const s of secretsToTry) {
    const auth = Buffer.from(`${apiKey}:${s}`).toString("base64")

    let res: Response
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${auth}`,
        },
        body,
        signal: AbortSignal.timeout(20_000),
      })
    } catch (networkErr) {
      const errName = (networkErr as Error)?.name || ""
      const errMsg = (networkErr as Error)?.message || String(networkErr)
      // If request timed out after transmission, delivery may be uncertain; avoid blind duplicate sends
      const isTimeoutAfterSend = errName === "TimeoutError" || errName === "AbortError"
      console.error(`[SMS] Beem network/fetch error for ${maskedPhone}:`, errMsg)
      throw new SmsDeliveryError(`Beem SMS network error: ${errMsg}`, {
        retryable: !isTimeoutAfterSend,
        uncertainDelivery: isTimeoutAfterSend,
        provider: "beem",
      })
    }

    let data: Record<string, unknown> = {}
    let rawBody = ""
    let bodyReadFailed = false
    try {
      rawBody = await res.text()
    } catch (readErr) {
      bodyReadFailed = true
      console.error(`[SMS] Beem response stream error (${res.status}) for ${maskedPhone}:`, readErr)
    }

    if (!bodyReadFailed && rawBody) {
      try {
        data = JSON.parse(rawBody) as Record<string, unknown>
      } catch {
        console.error("[SMS] Beem non-JSON response:", res.status, rawBody.slice(0, 500))
      }
    }

    // If auth succeeded (not 401), process the response
    if (res.status !== 401) {
      if (!res.ok) {
        const detail = data.message || data.error || rawBody.slice(0, 200) || "(no body)"
        console.error(`[SMS] Beem HTTP ${res.status} for ${maskedPhone}:`, detail)
        throw new SmsDeliveryError(`Beem SMS failed (HTTP ${res.status}): ${detail}`, {
          retryable: isRetryableHttpStatus(res.status),
          statusCode: res.status,
          provider: "beem",
        })
      }

      if (bodyReadFailed) {
        throw new SmsDeliveryError(
          "Beem returned HTTP 2xx but response body could not be read; delivery uncertain",
          {
            retryable: false,
            uncertainDelivery: true,
            statusCode: res.status,
            provider: "beem",
          }
        )
      }

      if (data.successful === false) {
        const detail = String(data.message || data.error || JSON.stringify(data))
        console.error(`[SMS] Beem API rejected for ${maskedPhone}:`, detail)
        throw new SmsDeliveryError(`Beem SMS rejected: ${detail}`, {
          retryable: false,
          statusCode: res.status,
          provider: "beem",
        })
      }

      const refCandidate =
        data.request_id ??
        (data.data as Record<string, unknown> | undefined)?.request_id ??
        data.code
      const providerReference = refCandidate != null ? String(refCandidate) : null

      console.info(`[SMS] Beem send OK for ${maskedPhone}:`, providerReference || "accepted")
      return {
        provider: "beem",
        providerReference,
      }
    }

    // 401 — save for potential retry with decoded secret
    console.warn(`[SMS] Beem 401 with secret variant (len=${s.length}), trying next...`)
    lastData = data
    lastRawBody = rawBody
  }

  // All variants failed with 401
  const detail = lastData.message || lastData.error || lastRawBody.slice(0, 200) || "(no body)"
  console.error(`[SMS] Beem 401 with all secret variants for ${maskedPhone}:`, detail)
  throw new SmsDeliveryError(`Beem SMS failed (HTTP 401): ${detail}`, {
    retryable: false,
    statusCode: 401,
    provider: "beem",
  })
}

export async function requestBeemOtp(phoneE164: string): Promise<string> {
  const apiKey = (process.env.BEEM_OTP_API_KEY || process.env.BEEM_API_KEY || "").trim()
  const secret = (process.env.BEEM_OTP_SECRET_KEY || process.env.BEEM_SECRET_KEY || "").trim()
  const appId = (process.env.BEEM_APP_ID || "").trim()

  if (!apiKey || !secret || !appId) {
    throw new Error("BEEM_OTP_NOT_CONFIGURED")
  }

  const destAddr = destAddrFromE164(phoneE164)
  console.info(`[SMS] Requesting Beem OTP pin for ${destAddr.slice(0, 6)}*** (appId: ${appId})`)

  const isBase64 = /^[A-Za-z0-9+/]+=+$/.test(secret) || /^[A-Za-z0-9+/]{4,}$/.test(secret)
  const decodedSecret = isBase64
    ? Buffer.from(secret, "base64").toString("utf-8")
    : null

  const secretsToTry = [secret, ...(decodedSecret && decodedSecret !== secret ? [decodedSecret] : [])]
  const body = JSON.stringify({
    appId: Number(appId),
    msisdn: destAddr,
  })

  let lastRes: Response | null = null
  let lastData: Record<string, unknown> = {}
  let lastRawBody = ""

  for (const s of secretsToTry) {
    const auth = Buffer.from(`${apiKey}:${s}`).toString("base64")
    let res: Response
    try {
      res = await fetch("https://apiotp.beem.africa/v1/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${auth}`,
        },
        body,
      })
    } catch (networkErr) {
      console.error("[SMS] Beem OTP network/fetch error:", networkErr)
      throw new Error(`Beem OTP request network error: ${(networkErr as Error).message}`)
    }

    let data: Record<string, unknown> = {}
    let rawBody = ""
    try {
      rawBody = await res.text()
      data = JSON.parse(rawBody) as Record<string, unknown>
    } catch {
      console.error("[SMS] Beem OTP request non-JSON response:", res.status, rawBody.slice(0, 500))
    }

    if (res.status !== 401) {
      if (!res.ok) {
        const detail = data.message || (data.message as any)?.message || rawBody.slice(0, 200) || "(no body)"
        console.error(`[SMS] Beem OTP HTTP ${res.status}:`, detail, data)
        throw new Error(`Beem OTP request failed (HTTP ${res.status}): ${detail}`)
      }

      const pinId = (data.data as any)?.pinId || data.pinId || (data.data as any)?.pin_id || data.pin_id
      if (!pinId) {
        console.error("[SMS] Beem OTP request succeeded but returned no pinId:", data)
        throw new Error("Beem OTP request returned no pinId")
      }

      console.info("[SMS] Beem OTP requested OK, pinId:", pinId)
      return String(pinId)
    }

    console.warn(`[SMS] Beem OTP 401 with secret variant (len=${s.length}), trying next...`)
    lastRes = res
    lastData = data
    lastRawBody = rawBody
  }

  const detail = lastData.message || lastRawBody.slice(0, 200) || "(no body)"
  console.error("[SMS] Beem OTP 401 with all secret variants:", detail, lastData)
  throw new Error(`Beem OTP request failed (HTTP 401): ${detail}`)
}

export async function verifyBeemOtp(pinId: string, pin: string): Promise<boolean> {
  const apiKey = (process.env.BEEM_OTP_API_KEY || process.env.BEEM_API_KEY || "").trim()
  const secret = (process.env.BEEM_OTP_SECRET_KEY || process.env.BEEM_SECRET_KEY || "").trim()

  if (!apiKey || !secret) {
    throw new Error("BEEM_NOT_CONFIGURED")
  }

  console.info(`[SMS] Verifying Beem OTP (pinId: ${pinId})`)

  const isBase64 = /^[A-Za-z0-9+/]+=+$/.test(secret) || /^[A-Za-z0-9+/]{4,}$/.test(secret)
  const decodedSecret = isBase64
    ? Buffer.from(secret, "base64").toString("utf-8")
    : null

  const secretsToTry = [secret, ...(decodedSecret && decodedSecret !== secret ? [decodedSecret] : [])]
  const body = JSON.stringify({
    pinId,
    pin,
  })

  let lastRes: Response | null = null
  let lastData: Record<string, unknown> = {}
  let lastRawBody = ""

  for (const s of secretsToTry) {
    const auth = Buffer.from(`${apiKey}:${s}`).toString("base64")
    let res: Response
    try {
      res = await fetch("https://apiotp.beem.africa/v1/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${auth}`,
        },
        body,
      })
    } catch (networkErr) {
      console.error("[SMS] Beem OTP verify network/fetch error:", networkErr)
      throw new Error(`Beem OTP verify network error: ${(networkErr as Error).message}`)
    }

    let data: Record<string, unknown> = {}
    let rawBody = ""
    try {
      rawBody = await res.text()
      data = JSON.parse(rawBody) as Record<string, unknown>
    } catch {
      console.error("[SMS] Beem OTP verify non-JSON response:", res.status, rawBody.slice(0, 500))
    }

    if (res.status !== 401) {
      if (!res.ok) {
        const detail = data.message || (data.message as any)?.message || rawBody.slice(0, 200) || "(no body)"
        console.error(`[SMS] Beem OTP verify HTTP ${res.status}:`, detail, data)
        return false
      }

      const msgObj = (data.data as any)?.message || data.message
      const code = msgObj?.code || data.code || (data.data as any)?.code
      
      console.info(`[SMS] Beem OTP verify response code: ${code}`, data)
      if (code === 117) {
        return true
      }
      return false
    }

    console.warn(`[SMS] Beem OTP verify 401 with secret variant (len=${s.length}), trying next...`)
    lastRes = res
    lastData = data
    lastRawBody = rawBody
  }

  console.error("[SMS] Beem OTP verify 401 with all secret variants:", lastRawBody || lastData)
  return false
}

async function sendViaTwilio(phoneE164: string, message: string): Promise<SmsSendResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const from = process.env.TWILIO_PHONE_NUMBER
  const maskedPhone = maskPhoneE164(phoneE164)

  if (!sid || !token || !from) {
    throw new SmsDeliveryError("TWILIO_NOT_CONFIGURED", {
      retryable: false,
      provider: "twilio",
    })
  }

  const auth = Buffer.from(`${sid}:${token}`).toString("base64")
  const params = new URLSearchParams({
    To: phoneE164,
    From: from,
    Body: message,
  })

  let res: Response
  try {
    res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(20_000),
    })
  } catch (networkErr) {
    const errName = (networkErr as Error)?.name || ""
    const errMsg = (networkErr as Error)?.message || String(networkErr)
    const isTimeoutAfterSend = errName === "TimeoutError" || errName === "AbortError"
    console.error(`[SMS] Twilio network error for ${maskedPhone}:`, errMsg)
    throw new SmsDeliveryError(`Twilio SMS network error: ${errMsg}`, {
      retryable: !isTimeoutAfterSend,
      uncertainDelivery: isTimeoutAfterSend,
      provider: "twilio",
    })
  }

  const text = await res.text().catch(() => "")
  if (!res.ok) {
    console.error(`[SMS] Twilio HTTP ${res.status} for ${maskedPhone}:`, text.slice(0, 300))
    throw new SmsDeliveryError(`Twilio SMS failed (HTTP ${res.status})`, {
      retryable: isRetryableHttpStatus(res.status),
      statusCode: res.status,
      provider: "twilio",
    })
  }

  let providerReference: string | null = null
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    if (parsed.sid) providerReference = String(parsed.sid)
  } catch {
    // Non-JSON 2xx; accepted by Twilio
  }

  return {
    provider: "twilio",
    providerReference,
  }
}

function hasBeem(): boolean {
  return Boolean(process.env.BEEM_API_KEY && process.env.BEEM_SECRET_KEY)
}

function hasTwilio(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER
  )
}

export function isSmsProviderConfigured(): boolean {
  return hasBeem() || hasTwilio()
}

/**
 * Sends a transactional SMS and returns provider metadata (provider name + reference ID).
 * Reuses the platform's configured Beem Africa or Twilio integration.
 */
export async function sendTransactionalSms(
  phoneE164: string,
  message: string
): Promise<SmsSendResult> {
  if (smsTransportOverride) {
    return smsTransportOverride(phoneE164, message)
  }

  if (hasBeem()) {
    return sendViaBeem(phoneE164, message)
  }

  if (hasTwilio()) {
    return sendViaTwilio(phoneE164, message)
  }

  const maskedPhone = maskPhoneE164(phoneE164)
  if (process.env.NODE_ENV === "production") {
    console.error(`[SMS] No Beem or Twilio credentials; cannot send SMS to ${maskedPhone} in production`)
    throw new SmsDeliveryError("SMS service is not configured", {
      retryable: false,
    })
  }

  console.info(`[DEV SMS] → ${maskedPhone}: ${message}`)
  return {
    provider: "dev",
    providerReference: `dev-${Date.now()}`,
  }
}

export async function sendGeneralSms(phoneE164: string, message: string): Promise<void> {
  await sendTransactionalSms(phoneE164, message)
}

export async function sendOtpSms(phoneE164: string, plainCode: string): Promise<void> {
  const message = OTP_MESSAGE(plainCode)
  await sendGeneralSms(phoneE164, message)
}
