import type { NextRequest } from "next/server"

const WINDOW_MS = 10 * 60 * 1000 // 10 minutes
const MAX_REQUESTS_PER_WINDOW = 10

const buckets = new Map<string, number[]>()

function prune(timestamps: number[], now: number): number[] {
  return timestamps.filter((t) => now - t < WINDOW_MS)
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }
  const realIp = req.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp
  return "unknown"
}

export function checkMeetingRegistrationRateLimit(
  ip: string,
  slug: string
): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const now = Date.now()
  const key = `${ip}:${slug}`
  const arr = prune(buckets.get(key) ?? [], now)

  if (arr.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = arr[0]!
    const retryAfterMs = Math.max(1000, WINDOW_MS - (now - oldest))
    buckets.set(key, arr)
    return { ok: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) }
  }

  arr.push(now)
  buckets.set(key, arr)

  // Periodically trim stale keys to keep memory bounded
  if (buckets.size > 5000) {
    for (const [k, v] of buckets.entries()) {
      const fresh = prune(v, now)
      if (fresh.length === 0) buckets.delete(k)
      else buckets.set(k, fresh)
    }
  }

  return { ok: true }
}
