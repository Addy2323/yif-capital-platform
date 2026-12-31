"use client"

import React, { useState } from "react"
import { Download, Loader2, Calendar, Clock, Monitor, Globe, Phone, Mail } from "lucide-react"
import { toast } from "sonner"
import { buildShortJoinLink } from "@/lib/meetings/constants"
import { formatEatDate, formatEatDayTime } from "@/lib/meetings/timezone"
import { downloadMeetingPosterPng } from "@/lib/meetings/export-poster-png"
import type { PosterPreviewData } from "@/lib/meetings/types"
import { cn } from "@/lib/utils"

interface MeetingPosterProps {
  poster: PosterPreviewData
  showDownloadButton?: boolean
  className?: string
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "YIF"
  )
}

export function MeetingPoster({
  poster,
  showDownloadButton = false,
  className,
}: MeetingPosterProps) {
  const [downloading, setDownloading] = useState(false)

  const handleDownloadPng = async () => {
    try {
      setDownloading(true)
      await downloadMeetingPosterPng(poster)
      toast.success("Poster downloaded as PNG")
    } catch (err) {
      console.error("Poster PNG download failed:", err)
      toast.error(err instanceof Error ? err.message : "Failed to download poster PNG")
    } finally {
      setDownloading(false)
    }
  }

  const speakers = (poster.speakers ?? []).slice(0, 4)
  const speakerCount = speakers.length
  const themeText = poster.theme?.trim() || "Your Meeting Theme Appears Here"
  const themeSizeClass =
    themeText.length > 95
      ? "text-xl sm:text-2xl leading-snug"
      : themeText.length > 55
        ? "text-2xl sm:text-[1.7rem] leading-tight"
        : "text-2xl sm:text-3xl leading-tight"

  const footerItems = [
    poster.footerSocial?.trim() ? { icon: Globe, value: poster.footerSocial.trim() } : null,
    poster.footerPhone?.trim() ? { icon: Phone, value: poster.footerPhone.trim() } : null,
    poster.footerEmail?.trim() ? { icon: Mail, value: poster.footerEmail.trim() } : null,
  ].filter(Boolean) as { icon: React.ElementType; value: string }[]

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {poster.posterMode === "UPLOADED" && poster.posterUrl ? (
        <div className="relative overflow-hidden rounded-2xl border border-[#D4A017]/30 bg-[#0A1F44] shadow-2xl">
          <img
            src={poster.posterUrl}
            alt={poster.theme || "Meeting Poster"}
            className="w-full h-auto max-h-[760px] object-contain bg-[#0A1F44]"
          />
        </div>
      ) : (
        <div
          className="relative overflow-hidden rounded-2xl border border-[#D4A017]/30 bg-[#0A1F44] text-white shadow-2xl select-none"
          style={{
            background:
              "linear-gradient(155deg, #0A1F44 0%, #0D2857 52%, #071530 100%)",
          }}
        >
          {/* Decorative ambient accents */}
          <div
            className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-25 blur-3xl"
            style={{ background: "radial-gradient(circle, #D4A017 0%, transparent 70%)" }}
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full opacity-20 blur-3xl"
            style={{ background: "radial-gradient(circle, #3B82F6 0%, transparent 70%)" }}
          />

          {/* Top gold bar */}
          <div className="h-1.5 w-full bg-gradient-to-r from-[#D4A017] via-[#F3C754] to-[#D4A017]" />

          <div className="relative z-10 flex flex-col items-center px-5 py-6 sm:px-7 sm:py-7 text-center">
            {/* 1. YIF Logo */}
            <div className="mb-3 flex flex-col items-center">
              <div className="h-16 w-16 overflow-hidden rounded-full border-2 border-[#D4A017]/80 bg-white/5 shadow-lg">
                <img
                  src="/logo.png"
                  alt="YIF Capital"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            {/* 2. Series Name */}
            <div className="mb-3 inline-flex max-w-full items-center rounded-full border border-[#D4A017]/50 bg-[#D4A017]/15 px-4 py-1">
              <span className="truncate text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[#F3C754]">
                {poster.seriesName?.trim() || "YIF CAPITAL WEBINAR SERIES"}
              </span>
            </div>

            {/* 3. Theme (large, wraps cleanly) */}
            <h2
              className={cn(
                "w-full max-w-[30ch] font-extrabold tracking-tight text-white break-words [overflow-wrap:anywhere]",
                themeSizeClass
              )}
            >
              {themeText}
            </h2>

            {/* Gold divider */}
            <div className="my-4 h-1 w-16 rounded-full bg-[#D4A017]" />

            {/* 4. Speakers Grid (1 to 4 speakers) */}
            {speakerCount > 0 ? (
              <div
                className={cn(
                  "grid w-full gap-3 mb-5",
                  speakerCount === 1 && "grid-cols-1 max-w-xs mx-auto",
                  speakerCount === 2 && "grid-cols-2",
                  speakerCount === 3 && "grid-cols-1 sm:grid-cols-3",
                  speakerCount >= 4 && "grid-cols-2"
                )}
              >
                {speakers.map((speaker, idx) => (
                  <div
                    key={speaker.id || `${speaker.name}-${idx}`}
                    className="flex flex-col items-center rounded-xl border border-white/12 bg-white/[0.06] px-3 py-3.5 backdrop-blur-sm"
                  >
                    <div
                      className={cn(
                        "mb-2.5 overflow-hidden rounded-full border-2 border-[#D4A017] bg-[#1A3A6E] flex items-center justify-center shrink-0 shadow-md",
                        speakerCount === 1
                          ? "h-24 w-24"
                          : speakerCount === 3
                            ? "h-16 w-16 sm:h-18 sm:w-18"
                            : "h-20 w-20"
                      )}
                    >
                      {speaker.photoUrl ? (
                        <img
                          src={speaker.photoUrl}
                          alt={speaker.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-lg font-bold text-[#F3C754]">
                          {getInitials(speaker.name || "Speaker")}
                        </span>
                      )}
                    </div>
                    <p className="w-full font-bold text-sm sm:text-[15px] text-white leading-snug break-words">
                      {speaker.name || "Speaker Name"}
                    </p>
                    {speaker.role && (
                      <p className="w-full mt-0.5 text-xs font-semibold text-[#F3C754] leading-snug break-words">
                        {speaker.role}
                      </p>
                    )}
                    {speaker.credentials && (
                      <p className="w-full mt-0.5 text-[11px] text-slate-300/85 leading-snug break-words">
                        {speaker.credentials}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mb-5 w-full rounded-xl border border-dashed border-white/20 bg-white/[0.03] px-4 py-6 text-xs text-white/50">
                Add 1 to 4 speakers to display them here
              </div>
            )}

            {/* 5. Join Short Link */}
            <div className="mb-3 w-full rounded-xl bg-[#D4A017] px-4 py-2.5 text-[#0A1F44] shadow-md">
              <p className="text-xs sm:text-sm font-extrabold tracking-tight break-all">
                Join: {buildShortJoinLink(poster.slug)}
              </p>
            </div>

            {/* 6. Platform | Date | Day, Time (EAT) */}
            <div className="mb-4 grid w-full grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#D4A017]/35 rounded-xl border border-white/15 bg-white/[0.07] text-xs font-semibold text-white">
              <div className="flex items-center justify-center gap-1.5 px-2.5 py-2.5">
                <Monitor className="h-3.5 w-3.5 shrink-0 text-[#F3C754]" />
                <span className="truncate">{poster.platform?.trim() || "Online"}</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2.5 py-2.5">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#F3C754]" />
                <span className="truncate">{formatEatDate(poster.startsAt)}</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2.5 py-2.5">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#F3C754]" />
                <span className="truncate">{formatEatDayTime(poster.startsAt)}</span>
              </div>
            </div>

            {/* 7. Footer: Social · Phone · Email */}
            {footerItems.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] sm:text-xs text-slate-200/85">
                {footerItems.map((item, idx) => (
                  <React.Fragment key={item.value + idx}>
                    {idx > 0 && <span className="text-[#D4A017]">·</span>}
                    <span className="inline-flex items-center gap-1 break-all">
                      <item.icon className="h-3 w-3 shrink-0 text-[#F3C754]" />
                      {item.value}
                    </span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {/* Bottom gold bar */}
          <div className="h-1.5 w-full bg-gradient-to-r from-[#D4A017] via-[#F3C754] to-[#D4A017]" />
        </div>
      )}

      {showDownloadButton && (
        <button
          type="button"
          onClick={handleDownloadPng}
          disabled={downloading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4A017]/50 bg-[#0A1F44] px-4 py-2.5 text-sm font-semibold text-[#F3C754] transition-colors hover:bg-[#102c5c] disabled:opacity-60"
        >
          {downloading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Rendering PNG...
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              Download as PNG (WhatsApp & Social)
            </>
          )}
        </button>
      )}
    </div>
  )
}
