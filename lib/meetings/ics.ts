import { MEETING_TIMEZONE } from "./constants"
import { formatEatIcsLocal } from "./timezone"
import type { SpeakerData } from "./types"

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
}

function formatUtcStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

export interface MeetingIcsParams {
  slug: string
  theme: string
  seriesName: string
  startsAt: string | Date
  platform: string
  meetingUrl: string
  speakers?: SpeakerData[]
  durationMinutes?: number
}

/**
 * Generates an RFC 5545 .ics calendar file anchored in Africa/Dar_es_Salaam (EAT, UTC+03:00).
 */
export function buildMeetingIcs(params: MeetingIcsParams): string {
  const start =
    typeof params.startsAt === "string" ? new Date(params.startsAt) : params.startsAt
  const durationMs = (params.durationMinutes ?? 60) * 60 * 1000
  const end = new Date(start.getTime() + durationMs)

  const speakerList = (params.speakers ?? [])
    .filter((s) => s.name?.trim())
    .map((s) => `${s.name}${s.role ? ` (${s.role})` : ""}`)
    .join(", ")

  const descriptionLines = [
    params.seriesName ? `Series: ${params.seriesName}` : null,
    `Platform: ${params.platform}`,
    speakerList ? `Speakers: ${speakerList}` : null,
    `Join Meeting: ${params.meetingUrl}`,
    "Hosted by YIF Capital (yifcapital.co.tz)",
  ].filter(Boolean)

  const uid = `${params.slug}-${start.getTime()}@yifcapital.co.tz`
  const dtStamp = formatUtcStamp(new Date())
  const dtStart = formatEatIcsLocal(start)
  const dtEnd = formatEatIcsLocal(end)

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//YIF Capital//Meeting Registration//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VTIMEZONE",
    `TZID:${MEETING_TIMEZONE}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0300",
    "TZOFFSETTO:+0300",
    "TZNAME:EAT",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;TZID=${MEETING_TIMEZONE}:${dtStart}`,
    `DTEND;TZID=${MEETING_TIMEZONE}:${dtEnd}`,
    `SUMMARY:${escapeIcsText(params.theme)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join("\n"))}`,
    `LOCATION:${escapeIcsText(params.platform)}`,
    `URL:${params.meetingUrl}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ]

  return `${lines.join("\r\n")}\r\n`
}

export function downloadMeetingIcsFile(params: MeetingIcsParams): void {
  const ics = buildMeetingIcs(params)
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${params.slug || "yif-meeting"}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
