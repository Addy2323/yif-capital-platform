import React from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAdminUserId } from "@/lib/admin-auth"
import { JoinMeetingClient } from "@/components/meetings/JoinMeetingClient"
import { formatEatDateTime } from "@/lib/meetings/timezone"
import type { PublicMeetingData } from "@/lib/meetings/types"

export const dynamic = "force-dynamic"

interface JoinPageProps {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ preview?: string }>
}

/**
 * Fetches a meeting for the public /join/[slug] route.
 * Explicitly selects only public-safe fields — `meetingUrl` is NEVER selected here.
 */
async function getPublicMeeting(slug: string) {
  return prisma.meeting.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      theme: true,
      seriesName: true,
      startsAt: true,
      platform: true,
      posterMode: true,
      posterUrl: true,
      footerSocial: true,
      footerPhone: true,
      footerEmail: true,
      status: true,
      speakers: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          name: true,
          credentials: true,
          role: true,
          photoUrl: true,
          order: true,
        },
      },
    },
  })
}

export async function generateMetadata({ params }: JoinPageProps): Promise<Metadata> {
  const { slug } = await params
  const meeting = await getPublicMeeting(slug)

  if (!meeting || meeting.status === "DRAFT") {
    return {
      title: "Meeting Not Found | YIF Capital",
      robots: { index: false, follow: false },
    }
  }

  const description = `${meeting.seriesName} · ${formatEatDateTime(meeting.startsAt)} on ${meeting.platform}. Register to join.`
  const ogImage =
    meeting.posterMode === "UPLOADED" && meeting.posterUrl
      ? meeting.posterUrl
      : "/logo.png"

  return {
    title: meeting.theme,
    description,
    openGraph: {
      title: `${meeting.theme} | YIF Capital`,
      description,
      images: [{ url: ogImage }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${meeting.theme} | YIF Capital`,
      description,
      images: [ogImage],
    },
  }
}

export default async function JoinMeetingPage({
  params,
  searchParams,
}: JoinPageProps) {
  const { slug } = await params
  const query = await searchParams
  const meeting = await getPublicMeeting(slug)

  if (!meeting) {
    notFound()
  }

  let isAdminDraftPreview = false
  if (meeting.status === "DRAFT") {
    const wantsPreview = query?.preview === "1"
    const adminId = wantsPreview ? await getAdminUserId() : null
    if (!adminId) {
      notFound()
    }
    isAdminDraftPreview = true
  }

  const serialized: PublicMeetingData = {
    id: meeting.id,
    slug: meeting.slug,
    theme: meeting.theme,
    seriesName: meeting.seriesName,
    startsAt: meeting.startsAt.toISOString(),
    platform: meeting.platform,
    posterMode: meeting.posterMode,
    posterUrl: meeting.posterUrl,
    footerSocial: meeting.footerSocial,
    footerPhone: meeting.footerPhone,
    footerEmail: meeting.footerEmail,
    status: meeting.status,
    speakers: meeting.speakers,
  }

  return (
    <JoinMeetingClient
      meeting={serialized}
      isAdminDraftPreview={isAdminDraftPreview}
    />
  )
}
