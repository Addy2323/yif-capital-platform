export type MeetingStatusValue = "DRAFT" | "PUBLISHED" | "CLOSED"
export type MeetingPosterModeValue = "GENERATED" | "UPLOADED"

export interface SpeakerData {
  id?: string
  name: string
  credentials?: string | null
  role: string
  photoUrl?: string | null
  order: number
}

/**
 * Public-safe meeting payload. Intentionally omits `meetingUrl` so it can never
 * be serialized into public SSR props or public API responses before registration.
 */
export interface PublicMeetingData {
  id: string
  slug: string
  theme: string
  seriesName: string
  startsAt: string // ISO UTC string
  platform: string
  posterMode: MeetingPosterModeValue
  posterUrl?: string | null
  footerSocial?: string | null
  footerPhone?: string | null
  footerEmail?: string | null
  status: MeetingStatusValue
  speakers: SpeakerData[]
}

export interface AdminMeetingData extends PublicMeetingData {
  meetingUrl: string
  createdBy?: string | null
  createdAt: string
  updatedAt: string
  _count?: {
    registrations: number
    speakers: number
  }
}

export interface MeetingRegistrationData {
  id: string
  meetingId: string
  fullName: string
  address: string
  phone: string
  email: string
  joinIntent: string
  createdAt: string
}

export interface PosterPreviewData {
  slug: string
  theme: string
  seriesName: string
  startsAt: string | Date
  platform: string
  posterMode: MeetingPosterModeValue
  posterUrl?: string | null
  footerSocial?: string | null
  footerPhone?: string | null
  footerEmail?: string | null
  speakers: SpeakerData[]
}
