"use client"

import React, { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Users,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { MeetingPoster } from "@/components/meetings/MeetingPoster"
import { SpeakerPhotoCropDialog } from "@/components/meetings/SpeakerPhotoCropDialog"
import {
  DEFAULT_FOOTER_EMAIL,
  DEFAULT_FOOTER_PHONE,
  DEFAULT_FOOTER_SOCIAL,
  MAX_SPEAKERS,
  MEETING_PLATFORMS,
  MIN_SPEAKERS,
  buildFullJoinUrl,
  buildShortJoinLink,
  slugifyMeeting,
} from "@/lib/meetings/constants"
import {
  compressPosterImageIfNeeded,
  parseApiJson,
} from "@/lib/meetings/client-helpers"
import { parseEatDateTime, splitUtcToEatInputs } from "@/lib/meetings/timezone"
import type {
  AdminMeetingData,
  MeetingPosterModeValue,
  MeetingStatusValue,
  SpeakerData,
} from "@/lib/meetings/types"

interface MeetingFormWorkspaceProps {
  mode: "create" | "edit"
  initialMeeting?: AdminMeetingData
}

function defaultTomorrowEatDate(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000)
  return splitUtcToEatInputs(d).date
}

export function MeetingFormWorkspace({
  mode,
  initialMeeting,
}: MeetingFormWorkspaceProps) {
  const router = useRouter()

  const initialEat = initialMeeting
    ? splitUtcToEatInputs(initialMeeting.startsAt)
    : { date: defaultTomorrowEatDate(), time: "19:00" }

  const [theme, setTheme] = useState(initialMeeting?.theme ?? "")
  const [seriesName, setSeriesName] = useState(
    initialMeeting?.seriesName ?? "YIF Capital Investor Webinar Series"
  )
  const [slug, setSlug] = useState(initialMeeting?.slug ?? "")
  const [slugTouched, setSlugTouched] = useState(mode === "edit")
  const [dateEat, setDateEat] = useState(initialEat.date)
  const [timeEat, setTimeEat] = useState(initialEat.time)
  const [platform, setPlatform] = useState(initialMeeting?.platform ?? "Zoom")
  const [meetingUrl, setMeetingUrl] = useState(initialMeeting?.meetingUrl ?? "")

  const [speakers, setSpeakers] = useState<SpeakerData[]>(
    initialMeeting?.speakers?.length
      ? initialMeeting.speakers
      : [{ name: "", credentials: "", role: "Keynote Speaker", photoUrl: null, order: 0 }]
  )

  const [posterMode, setPosterMode] = useState<MeetingPosterModeValue>(
    initialMeeting?.posterMode ?? "GENERATED"
  )
  const [posterUrl, setPosterUrl] = useState<string | null>(
    initialMeeting?.posterUrl ?? null
  )
  const [uploadingPoster, setUploadingPoster] = useState(false)

  const [footerSocial, setFooterSocial] = useState(
    initialMeeting?.footerSocial ?? DEFAULT_FOOTER_SOCIAL
  )
  const [footerPhone, setFooterPhone] = useState(
    initialMeeting?.footerPhone ?? DEFAULT_FOOTER_PHONE
  )
  const [footerEmail, setFooterEmail] = useState(
    initialMeeting?.footerEmail ?? DEFAULT_FOOTER_EMAIL
  )

  const [status, setStatus] = useState<MeetingStatusValue>(
    initialMeeting?.status ?? "DRAFT"
  )
  const [saving, setSaving] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)

  // Crop dialog state
  const [cropSpeakerIndex, setCropSpeakerIndex] = useState<number | null>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const posterInputRef = useRef<HTMLInputElement | null>(null)

  const computedStartsAtIso = useMemo(() => {
    const parsed = parseEatDateTime(dateEat, timeEat)
    return parsed ? parsed.toISOString() : new Date().toISOString()
  }, [dateEat, timeEat])

  const handleThemeChange = (value: string) => {
    setTheme(value)
    if (!slugTouched) {
      setSlug(slugifyMeeting(value))
    }
  }

  const updateSpeaker = (idx: number, patch: Partial<SpeakerData>) => {
    setSpeakers((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    )
  }

  const addSpeaker = () => {
    if (speakers.length >= MAX_SPEAKERS) {
      toast.error(`Maximum ${MAX_SPEAKERS} speakers allowed`)
      return
    }
    setSpeakers((prev) => [
      ...prev,
      { name: "", credentials: "", role: "Panelist", photoUrl: null, order: prev.length },
    ])
  }

  const removeSpeaker = (idx: number) => {
    if (speakers.length <= MIN_SPEAKERS) {
      toast.error(`At least ${MIN_SPEAKERS} speaker is required`)
      return
    }
    setSpeakers((prev) =>
      prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i }))
    )
  }

  const moveSpeaker = (idx: number, direction: -1 | 1) => {
    const target = idx + direction
    if (target < 0 || target >= speakers.length) return
    setSpeakers((prev) => {
      const next = [...prev]
      const temp = next[idx]!
      next[idx] = next[target]!
      next[target] = temp
      return next.map((s, i) => ({ ...s, order: i }))
    })
  }

  const handleSpeakerFileSelect = (idx: number, file: File | null) => {
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPG, PNG, and WebP images are allowed")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be 5 MB or smaller")
      return
    }
    setCropSpeakerIndex(idx)
    setCropFile(file)
  }

  const handlePosterFileUpload = async (file: File | null) => {
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPG, PNG, and WebP images are allowed")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Poster image must be 5 MB or smaller")
      return
    }

    try {
      setUploadingPoster(true)
      const optimizedFile = await compressPosterImageIfNeeded(file)
      const formData = new FormData()
      formData.append("file", optimizedFile)
      formData.append("kind", "posters")

      const res = await fetch("/api/admin/meetings/upload", {
        method: "POST",
        body: formData,
      })
      const data = await parseApiJson<{ url: string }>(res, "Failed to upload poster")
      setPosterUrl(data.url)
      setPosterMode("UPLOADED")
      toast.success("Custom poster uploaded")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploadingPoster(false)
    }
  }

  const handleCopyLink = async () => {
    const cleanSlug = slugifyMeeting(slug)
    if (!cleanSlug) {
      toast.error("Enter a meeting slug first")
      return
    }
    try {
      await navigator.clipboard.writeText(buildFullJoinUrl(cleanSlug))
      setCopiedLink(true)
      toast.success("Join link copied to clipboard")
      setTimeout(() => setCopiedLink(false), 2000)
    } catch {
      toast.error("Could not copy link")
    }
  }

  const submitMeeting = async (
    targetStatus: MeetingStatusValue,
    openPreviewAfter = false
  ) => {
    const parsedStart = parseEatDateTime(dateEat, timeEat)
    if (!parsedStart) {
      toast.error("Please select a valid date and time (Africa/Dar_es_Salaam)")
      return
    }

    const cleanSlug = slugifyMeeting(slug)
    if (!cleanSlug) {
      toast.error("Please enter a valid URL slug")
      return
    }

    const payload = {
      slug: cleanSlug,
      theme: theme.trim(),
      seriesName: seriesName.trim(),
      startsAt: parsedStart.toISOString(),
      platform: platform.trim(),
      meetingUrl: meetingUrl.trim(),
      posterMode,
      posterUrl,
      footerSocial: footerSocial.trim() || null,
      footerPhone: footerPhone.trim() || null,
      footerEmail: footerEmail.trim() || null,
      status: targetStatus,
      speakers: speakers.map((s, idx) => ({
        name: s.name.trim(),
        credentials: s.credentials?.trim() || null,
        role: s.role.trim(),
        photoUrl: s.photoUrl || null,
        order: idx,
      })),
    }

    try {
      setSaving(true)
      const endpoint =
        mode === "create"
          ? "/api/admin/meetings"
          : `/api/admin/meetings/${initialMeeting!.id}`
      const res = await fetch(endpoint, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await parseApiJson<{ meeting: AdminMeetingData }>(
        res,
        "Failed to save meeting"
      )

      setStatus(data.meeting.status)
      setSlug(data.meeting.slug)

      const label =
        targetStatus === "PUBLISHED"
          ? "Meeting published!"
          : targetStatus === "CLOSED"
            ? "Meeting registration closed"
            : "Draft saved"
      toast.success(label)

      if (openPreviewAfter) {
        const previewUrl =
          data.meeting.status === "DRAFT"
            ? `/join/${data.meeting.slug}?preview=1`
            : `/join/${data.meeting.slug}`
        window.open(previewUrl, "_blank", "noopener,noreferrer")
      }

      if (mode === "create") {
        router.push(`/admin/meetings/${data.meeting.id}/edit`)
        router.refresh()
      } else {
        router.refresh()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save meeting")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/meetings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            aria-label="Back to meetings"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-white">
                {mode === "create" ? "New Meeting" : "Edit Meeting"}
              </h1>
              <span
                className={
                  status === "PUBLISHED"
                    ? "rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300"
                    : status === "CLOSED"
                      ? "rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-300"
                      : "rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
                }
              >
                {status}
              </span>
            </div>
            <p className="text-sm text-slate-400">
              Fill in the form on the left — the shareable poster updates live on the right.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" && initialMeeting && (
            <Link
              href={`/admin/meetings/${initialMeeting.id}/registrations`}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
            >
              <Users className="h-4 w-4 text-[#D4A017]" />
              Registrations ({initialMeeting._count?.registrations ?? 0})
            </Link>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyLink}
            className="border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            {copiedLink ? (
              <Check className="mr-2 h-4 w-4 text-emerald-400" />
            ) : (
              <Copy className="mr-2 h-4 w-4" />
            )}
            Copy Join Link
          </Button>
        </div>
      </div>

      {/* Two-column Workspace: Form Left, Live Poster Right */}
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
        {/* LEFT: Form Steps */}
        <div className="space-y-6 xl:col-span-7">
          {/* Step 1: Details */}
          <section className="rounded-2xl border border-slate-700/80 bg-slate-800/80 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-700 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D4A017] text-xs font-bold text-[#0A1F44]">
                1
              </span>
              <h2 className="text-base font-semibold text-white">Meeting Details</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-slate-200">Meeting Theme *</Label>
                <Textarea
                  value={theme}
                  onChange={(e) => handleThemeChange(e.target.value)}
                  placeholder="e.g. Building Passive Income with Tanzania Treasury Bonds & Mutual Funds"
                  rows={2}
                  className="bg-slate-900 border-slate-700 text-white placeholder:text-slate-500"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-slate-200">Series Name *</Label>
                <Input
                  value={seriesName}
                  onChange={(e) => setSeriesName(e.target.value)}
                  placeholder="YIF Capital Investor Webinar Series"
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-slate-200">URL Slug *</Label>
                <Input
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true)
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))
                  }}
                  placeholder="treasury-bonds-2026"
                  className="bg-slate-900 border-slate-700 text-white font-mono text-sm"
                />
                <p className="text-xs text-slate-400">
                  Link: <span className="text-[#F3C754]">{buildShortJoinLink(slug)}</span>
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-slate-200">Date (Africa/Dar_es_Salaam) *</Label>
                <Input
                  type="date"
                  value={dateEat}
                  onChange={(e) => setDateEat(e.target.value)}
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-slate-200">Time (EAT / UTC+3) *</Label>
                <Input
                  type="time"
                  value={timeEat}
                  onChange={(e) => setTimeEat(e.target.value)}
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-slate-200">Platform *</Label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {MEETING_PLATFORMS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPlatform(p)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        platform === p
                          ? "bg-[#D4A017] text-[#0A1F44]"
                          : "bg-slate-900 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <Input
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  placeholder="Zoom, Google Meet, YIF Meet..."
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-slate-200">Meeting Join URL (Hidden until registered) *</Label>
                <Input
                  type="url"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder="https://zoom.us/j/123456789"
                  className="bg-slate-900 border-slate-700 text-white"
                />
                <p className="text-xs text-slate-400">
                  Never exposed publicly; only revealed after a visitor registers.
                </p>
              </div>
            </div>
          </section>

          {/* Step 2: Speakers (1 to 4) */}
          <section className="rounded-2xl border border-slate-700/80 bg-slate-800/80 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-700 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D4A017] text-xs font-bold text-[#0A1F44]">
                  2
                </span>
                <h2 className="text-base font-semibold text-white">
                  Speakers ({speakers.length}/{MAX_SPEAKERS})
                </h2>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={addSpeaker}
                disabled={speakers.length >= MAX_SPEAKERS}
                className="bg-[#D4A017] text-[#0A1F44] font-semibold hover:bg-[#e5b32a]"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Speaker
              </Button>
            </div>

            <div className="space-y-4">
              {speakers.map((speaker, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-700 bg-slate-900/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#F3C754]">
                      Speaker {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSpeaker(idx, -1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSpeaker(idx, 1)}
                        disabled={idx === speakers.length - 1}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSpeaker(idx)}
                        disabled={speakers.length <= MIN_SPEAKERS}
                        className="rounded p-1 text-rose-400 hover:bg-rose-500/20 disabled:opacity-30"
                        title="Remove speaker"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {/* Photo Upload + Crop trigger */}
                    <div className="flex flex-col items-center gap-2 shrink-0">
                      <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-[#D4A017] bg-slate-800 flex items-center justify-center">
                        {speaker.photoUrl ? (
                          <img
                            src={speaker.photoUrl}
                            alt={speaker.name || "Speaker"}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Camera className="h-6 w-6 text-slate-500" />
                        )}
                      </div>
                      <label className="cursor-pointer rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700">
                        {speaker.photoUrl ? "Change Photo" : "Upload & Crop"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null
                            handleSpeakerFileSelect(idx, f)
                            e.target.value = ""
                          }}
                        />
                      </label>
                      {speaker.photoUrl && (
                        <button
                          type="button"
                          onClick={() => updateSpeaker(idx, { photoUrl: null })}
                          className="text-[11px] text-rose-400 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Speaker text fields */}
                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 w-full">
                      <div className="space-y-1">
                        <Label className="text-xs text-slate-300">Full Name *</Label>
                        <Input
                          value={speaker.name}
                          onChange={(e) => updateSpeaker(idx, { name: e.target.value })}
                          placeholder="e.g. Dr. Asha Mwangi"
                          className="bg-slate-800 border-slate-700 text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-slate-300">Role *</Label>
                        <Input
                          value={speaker.role}
                          onChange={(e) => updateSpeaker(idx, { role: e.target.value })}
                          placeholder="e.g. Keynote Speaker / Moderator"
                          className="bg-slate-800 border-slate-700 text-white"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-xs text-slate-300">Credentials / Title</Label>
                        <Input
                          value={speaker.credentials ?? ""}
                          onChange={(e) =>
                            updateSpeaker(idx, { credentials: e.target.value })
                          }
                          placeholder="e.g. CFA, Head of Fixed Income at YIF Capital"
                          className="bg-slate-800 border-slate-700 text-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Step 3: Poster Mode */}
          <section className="rounded-2xl border border-slate-700/80 bg-slate-800/80 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-700 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D4A017] text-xs font-bold text-[#0A1F44]">
                3
              </span>
              <h2 className="text-base font-semibold text-white">Poster Design</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPosterMode("GENERATED")}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                  posterMode === "GENERATED"
                    ? "border-[#D4A017] bg-[#D4A017]/10 text-white"
                    : "border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-600"
                }`}
              >
                <Sparkles className="h-5 w-5 text-[#D4A017] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">A) Generate from Steps 1–2</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Auto-built YIF navy poster with live preview & PNG download.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPosterMode("UPLOADED")}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                  posterMode === "UPLOADED"
                    ? "border-[#D4A017] bg-[#D4A017]/10 text-white"
                    : "border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-600"
                }`}
              >
                <ImageIcon className="h-5 w-5 text-[#D4A017] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">B) Upload Finished Design</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Upload a custom JPG, PNG, or WebP flyer (max 5 MB).
                  </p>
                </div>
              </button>
            </div>

            {posterMode === "UPLOADED" && (
              <div className="rounded-xl border border-dashed border-slate-600 bg-slate-900/50 p-5 text-center space-y-3">
                <input
                  ref={posterInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null
                    handlePosterFileUpload(f)
                    e.target.value = ""
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => posterInputRef.current?.click()}
                  disabled={uploadingPoster}
                  className="border-slate-600 bg-slate-800 text-white hover:bg-slate-700"
                >
                  {uploadingPoster ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Uploading Poster...
                    </>
                  ) : (
                    <>
                      <Upload className="mr-2 h-4 w-4" />
                      {posterUrl ? "Replace Poster Image" : "Choose Poster Image"}
                    </>
                  )}
                </Button>
                <p className="text-xs text-slate-400">
                  JPG, PNG, or WebP · Max 5 MB · Stored in persistent upload storage
                </p>
              </div>
            )}
          </section>

          {/* Step 4: Footer Contacts */}
          <section className="rounded-2xl border border-slate-700/80 bg-slate-800/80 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-700 pb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D4A017] text-xs font-bold text-[#0A1F44]">
                4
              </span>
              <h2 className="text-base font-semibold text-white">Poster Footer Contacts</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-slate-200">Social Handle</Label>
                <Input
                  value={footerSocial}
                  onChange={(e) => setFooterSocial(e.target.value)}
                  placeholder="@yif_capital"
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-slate-200">Phone</Label>
                <Input
                  value={footerPhone}
                  onChange={(e) => setFooterPhone(e.target.value)}
                  placeholder="+255 754 000 000"
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-slate-200">Email</Label>
                <Input
                  type="email"
                  value={footerEmail}
                  onChange={(e) => setFooterEmail(e.target.value)}
                  placeholder="info@yifcapital.co.tz"
                  className="bg-slate-900 border-slate-700 text-white"
                />
              </div>
            </div>
          </section>

          {/* Step 5: Save Draft / Preview / Publish */}
          <section className="rounded-2xl border border-slate-700/80 bg-slate-800/80 p-5 sm:p-6">
            <div className="flex items-center gap-2.5 border-b border-slate-700 pb-3 mb-4">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D4A017] text-xs font-bold text-[#0A1F44]">
                5
              </span>
              <h2 className="text-base font-semibold text-white">Save, Preview & Publish</h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => submitMeeting("DRAFT")}
                className="border-slate-600 bg-slate-900 text-white hover:bg-slate-700"
              >
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Save Draft
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => submitMeeting(status, true)}
                className="border-[#D4A017]/50 bg-[#D4A017]/10 text-[#F3C754] hover:bg-[#D4A017]/20"
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                Save & Preview
              </Button>

              <Button
                type="button"
                disabled={saving}
                onClick={() => submitMeeting("PUBLISHED")}
                className="bg-[#D4A017] text-[#0A1F44] font-bold hover:bg-[#e5b32a]"
              >
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                {status === "PUBLISHED" ? "Update Published Meeting" : "Publish Meeting"}
              </Button>

              {mode === "edit" && status !== "CLOSED" && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => submitMeeting("CLOSED")}
                  className="ml-auto border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                >
                  <XCircle className="mr-2 h-4 w-4" />
                  Close Registration
                </Button>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT: Live Sticky Poster Preview */}
        <div className="xl:col-span-5">
          <div className="xl:sticky xl:top-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                Live Poster Preview
              </h3>
              <span className="text-xs text-slate-400">
                {posterMode === "UPLOADED" ? "Uploaded Design" : "Auto-Generated"}
              </span>
            </div>

            <MeetingPoster
              showDownloadButton
              poster={{
                slug: slug || "your-slug",
                theme,
                seriesName,
                startsAt: computedStartsAtIso,
                platform,
                posterMode,
                posterUrl,
                footerSocial,
                footerPhone,
                footerEmail,
                speakers,
              }}
            />
          </div>
        </div>
      </div>

      {/* Speaker Photo Crop Modal */}
      <SpeakerPhotoCropDialog
        open={cropSpeakerIndex !== null && cropFile !== null}
        file={cropFile}
        onClose={() => {
          setCropSpeakerIndex(null)
          setCropFile(null)
        }}
        onUploaded={(url) => {
          if (cropSpeakerIndex !== null) {
            updateSpeaker(cropSpeakerIndex, { photoUrl: url })
          }
        }}
      />
    </div>
  )
}
