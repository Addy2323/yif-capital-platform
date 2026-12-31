export const MEETING_TIMEZONE = "Africa/Dar_es_Salaam"

export const PUBLIC_JOIN_HOST =
  process.env.NEXT_PUBLIC_JOIN_HOST || "yifcapital.co.tz"

export const DEFAULT_FOOTER_SOCIAL = "@yif_capital"
export const DEFAULT_FOOTER_PHONE = "+255 754 000 000"
export const DEFAULT_FOOTER_EMAIL = "info@yifcapital.co.tz"

export const MEETING_PLATFORMS = [
  "Zoom",
  "Google Meet",
  "YIF Meet",
  "Microsoft Teams",
  "YouTube Live",
  "Other",
] as const

export const MIN_SPEAKERS = 1
export const MAX_SPEAKERS = 4

export function slugifyMeeting(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/['"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
}

export function buildShortJoinLink(slug: string): string {
  const cleanSlug = slug.trim() || "your-slug"
  return `${PUBLIC_JOIN_HOST}/join/${cleanSlug}`
}

export function buildFullJoinUrl(slug: string): string {
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    `https://${PUBLIC_JOIN_HOST}`
  const cleanOrigin = origin.replace(/\/+$/, "")
  return `${cleanOrigin}/join/${slug.trim()}`
}
