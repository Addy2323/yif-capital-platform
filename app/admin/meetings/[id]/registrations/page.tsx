"use client"

import React, { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Loader2,
  Pencil,
  Search,
  Users,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { buildFullJoinUrl, buildShortJoinLink } from "@/lib/meetings/constants"
import { formatEatDateTime } from "@/lib/meetings/timezone"
import type { MeetingRegistrationData } from "@/lib/meetings/types"

interface MeetingSummary {
  id: string
  slug: string
  theme: string
  seriesName: string
  startsAt: string
  platform: string
  status: string
}

export default function AdminMeetingRegistrationsPage() {
  const params = useParams<{ id: string }>()
  const id = params?.id

  const [meeting, setMeeting] = useState<MeetingSummary | null>(null)
  const [registrations, setRegistrations] = useState<MeetingRegistrationData[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [copied, setCopied] = useState(false)

  const loadData = useCallback(async () => {
    if (!id) return
    try {
      setLoading(true)
      const res = await fetch(`/api/admin/meetings/${id}/registrations`, {
        cache: "no-store",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load registrations")
      setMeeting(data.meeting)
      setRegistrations(data.registrations ?? [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load registrations")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleCopyLink = async () => {
    if (!meeting) return
    try {
      await navigator.clipboard.writeText(buildFullJoinUrl(meeting.slug))
      setCopied(true)
      toast.success("Join link copied")
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Failed to copy link")
    }
  }

  const filtered = registrations.filter((r) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.phone.toLowerCase().includes(q) ||
      r.address.toLowerCase().includes(q)
    )
  })

  const joinNowCount = registrations.filter((r) => r.joinIntent !== "later").length
  const joinLaterCount = registrations.filter((r) => r.joinIntent === "later").length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            href="/admin/meetings"
            className="mt-1 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            aria-label="Back to meetings"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">
              {meeting?.theme || "Meeting Registrations"}
            </h1>
            {meeting && (
              <p className="text-sm text-slate-400 mt-0.5">
                {meeting.seriesName} · {formatEatDateTime(meeting.startsAt)} ·{" "}
                <span className="font-mono text-[#F3C754]">
                  {buildShortJoinLink(meeting.slug)}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {meeting && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyLink}
                className="border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                {copied ? (
                  <Check className="mr-2 h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="mr-2 h-4 w-4" />
                )}
                Copy Link
              </Button>
              <Link href={`/admin/meetings/${meeting.id}/edit`}>
                <Button
                  variant="outline"
                  className="border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit Meeting
                </Button>
              </Link>
              <a href={`/api/admin/meetings/${meeting.id}/registrations/export`}>
                <Button className="bg-[#D4A017] text-[#0A1F44] font-bold hover:bg-[#e5b32a]">
                  <Download className="mr-2 h-4 w-4" />
                  Export CSV ({registrations.length})
                </Button>
              </a>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Total Registered
          </p>
          <p className="mt-1 text-2xl font-bold text-white">{registrations.length}</p>
        </div>
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Joined Immediately
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">{joinNowCount}</p>
        </div>
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Saved for Later (.ics)
          </p>
          <p className="mt-1 text-2xl font-bold text-[#F3C754]">{joinLaterCount}</p>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search registrants by name, email, phone, or address..."
          className="pl-9 bg-slate-800 border-slate-700 text-white"
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-700 bg-slate-800/60 py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#D4A017]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-800/40 py-16 text-center px-4">
          <Users className="mx-auto h-10 w-10 text-slate-500 mb-3" />
          <p className="text-base font-semibold text-white">No registrations yet</p>
          <p className="text-sm text-slate-400 mt-1">
            Share the meeting join link to start collecting registrations.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-700/80 bg-slate-800/80">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-700 bg-slate-900/60 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3.5">Full Name</th>
                <th className="px-4 py-3.5">Email</th>
                <th className="px-4 py-3.5">Phone</th>
                <th className="px-4 py-3.5">Address</th>
                <th className="px-4 py-3.5">Choice</th>
                <th className="px-5 py-3.5">Registered (EAT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/70">
              {filtered.map((reg) => (
                <tr key={reg.id} className="hover:bg-slate-700/30 transition-colors">
                  <td className="px-5 py-3.5 font-medium text-white">{reg.fullName}</td>
                  <td className="px-4 py-3.5 text-slate-200">{reg.email}</td>
                  <td className="px-4 py-3.5 text-slate-200 whitespace-nowrap">
                    {reg.phone}
                  </td>
                  <td className="px-4 py-3.5 text-slate-300">{reg.address}</td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={
                        reg.joinIntent === "later"
                          ? "rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
                          : "rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300"
                      }
                    >
                      {reg.joinIntent === "later" ? "Join later" : "Join now"}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-300 whitespace-nowrap text-xs">
                    {formatEatDateTime(reg.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
