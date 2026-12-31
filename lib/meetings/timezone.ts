import { MEETING_TIMEZONE } from "./constants"

/**
 * Parses a local date (`YYYY-MM-DD`) and time (`HH:MM`) in Africa/Dar_es_Salaam (UTC+03:00)
 * into an exact UTC Date object.
 */
export function parseEatDateTime(dateStr: string, timeStr: string): Date | null {
  const cleanDate = dateStr.trim()
  const cleanTime = timeStr.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !/^\d{2}:\d{2}$/.test(cleanTime)) {
    return null
  }
  // Africa/Dar_es_Salaam is permanently UTC+03:00 (no DST)
  const isoWithOffset = `${cleanDate}T${cleanTime}:00+03:00`
  const parsed = new Date(isoWithOffset)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Splits a UTC Date / ISO string into `{ date: "YYYY-MM-DD", time: "HH:MM" }`
 * in Africa/Dar_es_Salaam for populating form inputs.
 */
export function splitUtcToEatInputs(value: string | Date): { date: string; time: string } {
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) {
    return { date: "", time: "19:00" }
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MEETING_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d)

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  const hour = map.hour === "24" ? "00" : map.hour
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${hour}:${map.minute}`,
  }
}

/** e.g. "24 May 2026" */
export function formatEatDate(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return "Date TBD"
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: MEETING_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d)
}

/** e.g. "Thursday, 7:00 PM EAT" */
export function formatEatDayTime(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return "Time TBD"
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: MEETING_TIMEZONE,
    weekday: "long",
  }).format(d)
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: MEETING_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d)
  return `${weekday}, ${time} EAT`
}

/** e.g. "24 May 2026, 7:00 PM EAT" */
export function formatEatDateTime(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return "—"
  return `${formatEatDate(d)}, ${new Intl.DateTimeFormat("en-US", {
    timeZone: MEETING_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d)} EAT`
}

/**
 * Formats a UTC Date as local YYYYMMDDTHHMMSS in Africa/Dar_es_Salaam (for ICS DTSTART/DTEND).
 */
export function formatEatIcsLocal(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MEETING_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(value)
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  const hour = map.hour === "24" ? "00" : map.hour
  return `${map.year}${map.month}${map.day}T${hour}${map.minute}${map.second}`
}
