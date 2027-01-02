"use client"

import React, { useState } from "react"
import Link from "next/link"
import {
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MeetingPoster } from "@/components/meetings/MeetingPoster"
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  downloadMeetingIcsFile,
} from "@/lib/meetings/ics"
import { formatEatDateTime } from "@/lib/meetings/timezone"
import { parseApiJson } from "@/lib/meetings/client-helpers"
import type { PublicMeetingData } from "@/lib/meetings/types"

interface JoinMeetingClientProps {
  meeting: PublicMeetingData
  isAdminDraftPreview?: boolean
}

export function JoinMeetingClient({
  meeting,
  isAdminDraftPreview = false,
}: JoinMeetingClientProps) {
  const [fullName, setFullName] = useState("")
  const [address, setAddress] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [submittingMode, setSubmittingMode] = useState<"now" | "later" | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Populated ONLY after a successful registration POST
  const [confirmed, setConfirmed] = useState<{
    joinIntent: "now" | "later"
    meetingUrl: string
    fullName: string
    alreadyRegistered: boolean
  } | null>(null)

  const handleSubmit = async (intent: "now" | "later") => {
    setErrorMsg(null)

    if (isAdminDraftPreview) {
      toast.info("This is a Draft Preview. Publish the meeting to accept real registrations.")
      return
    }

    if (!fullName.trim() || !address.trim() || !phone.trim() || !email.trim()) {
      setErrorMsg("Please fill in all fields to complete your registration.")
      return
    }

    try {
      setSubmittingMode(intent)
      const res = await fetch(`/api/meetings/${encodeURIComponent(meeting.slug)}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          joinIntent: intent,
        }),
      })

      const data = await parseApiJson<{
        meetingUrl: string
        alreadyRegistered?: boolean
        registration?: { fullName?: string }
      }>(res, "Could not complete registration.")

      const returnedUrl: string = data.meetingUrl
      const isDuplicate = Boolean(data.alreadyRegistered)
      const displayName = data.registration?.fullName || fullName.trim()

      setConfirmed({
        joinIntent: intent,
        meetingUrl: returnedUrl,
        fullName: displayName,
        alreadyRegistered: isDuplicate,
      })

      if (intent === "now") {
        toast.success(
          isDuplicate
            ? "You're already registered! Redirecting to the meeting..."
            : "Registered! Redirecting to the meeting..."
        )
        // Redirect immediately; confirmation card also provides a direct fallback button
        window.location.assign(returnedUrl)
      } else {
        toast.success(
          isDuplicate
            ? "You're already registered! Your calendar options are ready below."
            : "Registration confirmed! Add this session to your calendar below."
        )
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error. Please check your connection and try again."
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setSubmittingMode(null)
    }
  }

  const calendarParams = confirmed
    ? {
        slug: meeting.slug,
        theme: meeting.theme,
        seriesName: meeting.seriesName,
        startsAt: meeting.startsAt,
        platform: meeting.platform,
        meetingUrl: confirmed.meetingUrl,
        speakers: meeting.speakers,
      }
    : null

  const googleCalendarUrl = calendarParams
    ? buildGoogleCalendarUrl(calendarParams)
    : ""
  const outlookCalendarUrl = calendarParams
    ? buildOutlookCalendarUrl(calendarParams)
    : ""

  const handleDownloadIcs = () => {
    if (!calendarParams) return
    downloadMeetingIcsFile(calendarParams)
    toast.success("Calendar invite (.ics) downloaded")
  }

  return (
    <div className="join-meeting-root min-h-dvh bg-slate-50 text-[#0A1F44]">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt="YIF Capital"
              className="h-9 w-9 shrink-0 rounded-full object-cover border border-[#D4A017]/60"
            />
            <div className="leading-tight min-w-0">
              <span className="block truncate text-base font-extrabold tracking-tight text-[#0A1F44]">
                YIF Capital
              </span>
              <span className="block truncate text-[11px] font-medium text-slate-500">
                Investor Sessions & Events
              </span>
            </div>
          </Link>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0A1F44]/5 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-[#0A1F44]">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#D4A017]" />
            <span className="whitespace-nowrap">{formatEatDateTime(meeting.startsAt)}</span>
          </span>
        </div>
      </header>

      {isAdminDraftPreview && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2.5 text-center text-xs sm:text-sm font-semibold text-amber-900">
          Admin Draft Preview — Public visitors receive a 404 page until this meeting is published.
        </div>
      )}

      {/* Main Content: Poster Left, Form Right (stacked on mobile) */}
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8 lg:py-12">
        <div className="grid grid-cols-1 items-start gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-10">
          {/* LEFT: Poster */}
          <div className="lg:col-span-6 xl:col-span-6">
            <MeetingPoster
              poster={{
                slug: meeting.slug,
                theme: meeting.theme,
                seriesName: meeting.seriesName,
                startsAt: meeting.startsAt,
                platform: meeting.platform,
                posterMode: meeting.posterMode,
                posterUrl: meeting.posterUrl,
                footerSocial: meeting.footerSocial,
                footerPhone: meeting.footerPhone,
                footerEmail: meeting.footerEmail,
                speakers: meeting.speakers,
              }}
            />
          </div>

          {/* RIGHT: Registration Form / Closed / Confirmation */}
          <div className="lg:col-span-6 xl:col-span-6">
            {meeting.status === "CLOSED" ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-lg text-center space-y-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                  <Lock className="h-7 w-7" />
                </div>
                <h1 className="text-2xl font-extrabold text-[#0A1F44]">
                  Registration closed
                </h1>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Registration for <span className="font-semibold">{meeting.theme}</span> is
                  no longer accepting new attendees. Follow YIF Capital for upcoming investor
                  sessions.
                </p>
                <div className="pt-2">
                  <Link href="/">
                    <Button className="bg-[#0A1F44] text-white hover:bg-[#132d5e]">
                      Explore YIF Capital
                    </Button>
                  </Link>
                </div>
              </div>
            ) : confirmed ? (
              <div className="rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8 shadow-lg space-y-6">
                {confirmed.alreadyRegistered && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm font-medium text-amber-900">
                    This email is already registered for this session — no duplicate entry was created.
                  </div>
                )}

                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-extrabold text-[#0A1F44]">
                      {confirmed.alreadyRegistered
                        ? `You're already registered, ${confirmed.fullName.split(" ")[0]}!`
                        : `You're registered, ${confirmed.fullName.split(" ")[0]}!`}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      {confirmed.joinIntent === "now"
                        ? "Redirecting you to the meeting room now. If nothing happened, use the button below."
                        : confirmed.alreadyRegistered
                          ? "Here are your calendar options and meeting link so you don't miss the session."
                          : "Your seat is confirmed. Add this session to your calendar so you don't miss it."}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-sm">
                  <p className="font-bold text-[#0A1F44]">{meeting.theme}</p>
                  <p className="text-slate-600">
                    {formatEatDateTime(meeting.startsAt)} · {meeting.platform}
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  {confirmed.joinIntent === "later" ? (
                    <>
                      <a
                        href={googleCalendarUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#D4A017] px-4 text-base font-bold text-[#0A1F44] transition-colors hover:bg-[#e5b32a]"
                      >
                        <CalendarPlus className="h-5 w-5" />
                        Add to Google Calendar
                        <ExternalLink className="h-4 w-4 opacity-80" />
                      </a>

                      <div className="grid grid-cols-2 gap-2.5">
                        <a
                          href={outlookCalendarUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-[#0A1F44] transition-colors hover:bg-slate-50"
                        >
                          <CalendarPlus className="h-4 w-4 text-[#D4A017]" />
                          Outlook
                        </a>

                        <button
                          type="button"
                          onClick={handleDownloadIcs}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-[#0A1F44] transition-colors hover:bg-slate-50"
                        >
                          <CalendarPlus className="h-4 w-4 text-[#D4A017]" />
                          Apple / Other (.ics)
                        </button>
                      </div>

                      <a
                        href={confirmed.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#0A1F44]/20 bg-white px-4 text-sm font-semibold text-[#0A1F44] hover:bg-slate-50"
                      >
                        Open Meeting Room Now
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </>
                  ) : (
                    <>
                      <a
                        href={confirmed.meetingUrl}
                        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0A1F44] px-4 text-base font-bold text-white hover:bg-[#132d5e]"
                      >
                        Join Meeting Now
                        <ExternalLink className="h-4 w-4" />
                      </a>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <a
                          href={googleCalendarUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0A1F44] hover:bg-slate-50"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-[#D4A017]" />
                          Google Calendar
                        </a>
                        <a
                          href={outlookCalendarUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0A1F44] hover:bg-slate-50"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-[#D4A017]" />
                          Outlook
                        </a>
                        <button
                          type="button"
                          onClick={handleDownloadIcs}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0A1F44] hover:bg-slate-50"
                        >
                          <CalendarPlus className="h-3.5 w-3.5 text-[#D4A017]" />
                          Apple (.ics)
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-lg">
                <div className="mb-6">
                  <span className="inline-flex items-center rounded-full bg-[#D4A017]/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#9A7209]">
                    Free Registration
                  </span>
                  <h1 className="mt-2.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A1F44]">
                    Reserve Your Seat
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Register below to join immediately or save a calendar invite for{" "}
                    <span className="font-semibold text-[#0A1F44]">
                      {formatEatDateTime(meeting.startsAt)}
                    </span>
                    .
                  </p>
                </div>

                {errorMsg && (
                  <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                    {errorMsg}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleSubmit("now")
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="fullName" className="text-sm font-semibold text-[#0A1F44]">
                      Full Name *
                    </Label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        id="fullName"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Neema Juma"
                        className="h-12 pl-10 text-base sm:text-sm border-slate-300 bg-white text-[#0A1F44]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="address" className="text-sm font-semibold text-[#0A1F44]">
                      Address / City *
                    </Label>
                    <div className="relative">
                      <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        id="address"
                        required
                        autoComplete="street-address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="e.g. Kinondoni, Dar es Salaam"
                        className="h-12 pl-10 text-base sm:text-sm border-slate-300 bg-white text-[#0A1F44]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className="text-sm font-semibold text-[#0A1F44]">
                      Phone Number *
                    </Label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        id="phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. +255 712 345 678"
                        className="h-12 pl-10 text-base sm:text-sm border-slate-300 bg-white text-[#0A1F44]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="email" className="text-sm font-semibold text-[#0A1F44]">
                      Email Address *
                    </Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        id="email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. neema@example.com"
                        className="h-12 pl-10 text-base sm:text-sm border-slate-300 bg-white text-[#0A1F44]"
                      />
                    </div>
                  </div>

                  <div className="pt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button
                      type="submit"
                      disabled={submittingMode !== null}
                      className="h-12 bg-[#0A1F44] text-white font-bold hover:bg-[#132d5e]"
                    >
                      {submittingMode === "now" ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Registering...
                        </>
                      ) : (
                        <>
                          Join Now
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      disabled={submittingMode !== null}
                      onClick={() => handleSubmit("later")}
                      className="h-12 bg-[#D4A017] text-[#0A1F44] font-bold hover:bg-[#e5b32a]"
                    >
                      {submittingMode === "later" ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <CalendarPlus className="mr-2 h-4 w-4" />
                          Join Later
                        </>
                      )}
                    </Button>
                  </div>

                  <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-slate-500">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                    The meeting link is unlocked immediately after registration.
                  </p>
                </form>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
