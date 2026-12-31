"use client"

import React, { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CalendarDays,
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { buildFullJoinUrl, buildShortJoinLink } from "@/lib/meetings/constants"
import { formatEatDateTime } from "@/lib/meetings/timezone"
import type { AdminMeetingData, MeetingStatusValue } from "@/lib/meetings/types"

export default function AdminMeetingsPage() {
  const router = useRouter()
  const [meetings, setMeetings] = useState<AdminMeetingData[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"ALL" | MeetingStatusValue>("ALL")
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadMeetings = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch("/api/admin/meetings", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load meetings")
      setMeetings(data.meetings ?? [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load meetings")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMeetings()
  }, [loadMeetings])

  const handleCopyLink = async (meeting: AdminMeetingData) => {
    try {
      await navigator.clipboard.writeText(buildFullJoinUrl(meeting.slug))
      setCopiedId(meeting.id)
      toast.success(`Copied ${buildShortJoinLink(meeting.slug)}`)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      toast.error("Failed to copy link")
    }
  }

  const handleDuplicate = async (meeting: AdminMeetingData) => {
    try {
      setBusyId(meeting.id)
      const res = await fetch(`/api/admin/meetings/${meeting.id}/duplicate`, {
        method: "POST",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to duplicate meeting")
      toast.success("Meeting duplicated as draft")
      router.push(`/admin/meetings/${data.meeting.id}/edit`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Duplicate failed")
    } finally {
      setBusyId(null)
    }
  }

  const handleStatusChange = async (
    meeting: AdminMeetingData,
    nextStatus: MeetingStatusValue
  ) => {
    try {
      setBusyId(meeting.id)
      const res = await fetch(`/api/admin/meetings/${meeting.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to update status")
      setMeetings((prev) =>
        prev.map((m) => (m.id === meeting.id ? data.meeting : m))
      )
      toast.success(
        nextStatus === "PUBLISHED"
          ? "Meeting published"
          : nextStatus === "CLOSED"
            ? "Registration closed"
            : "Moved to draft"
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Status update failed")
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (meeting: AdminMeetingData) => {
    const confirmed = window.confirm(
      `Delete "${meeting.theme}" and all ${meeting._count?.registrations ?? 0} registration(s)? This cannot be undone.`
    )
    if (!confirmed) return
    try {
      setBusyId(meeting.id)
      const res = await fetch(`/api/admin/meetings/${meeting.id}`, {
        method: "DELETE",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to delete meeting")
      setMeetings((prev) => prev.filter((m) => m.id !== meeting.id))
      toast.success("Meeting deleted")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed")
    } finally {
      setBusyId(null)
    }
  }

  const filtered = meetings.filter((m) => {
    if (statusFilter !== "ALL" && m.status !== statusFilter) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      m.theme.toLowerCase().includes(q) ||
      m.seriesName.toLowerCase().includes(q) ||
      m.slug.toLowerCase().includes(q) ||
      m.platform.toLowerCase().includes(q)
    )
  })

  const totalRegs = meetings.reduce(
    (sum, m) => sum + (m._count?.registrations ?? 0),
    0
  )
  const publishedCount = meetings.filter((m) => m.status === "PUBLISHED").length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <CalendarDays className="h-6 w-6 text-[#D4A017]" />
            Meetings & Registration Pages
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Create shareable <span className="text-[#F3C754] font-mono">/join/&lt;slug&gt;</span>{" "}
            pages with auto-generated posters, speaker bios, and registration tracking.
          </p>
        </div>

        <Link href="/admin/meetings/new">
          <Button className="bg-[#D4A017] text-[#0A1F44] font-bold hover:bg-[#e5b32a]">
            <Plus className="mr-2 h-4 w-4" />
            New Meeting
          </Button>
        </Link>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Total Meetings
          </p>
          <p className="mt-1 text-2xl font-bold text-white">{meetings.length}</p>
        </div>
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Live / Published
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">{publishedCount}</p>
        </div>
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Total Registrations
          </p>
          <p className="mt-1 text-2xl font-bold text-[#F3C754]">{totalRegs}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by theme, series, or slug..."
            className="pl-9 bg-slate-800 border-slate-700 text-white"
          />
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 p-1">
          {(["ALL", "PUBLISHED", "DRAFT", "CLOSED"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? "bg-[#D4A017] text-[#0A1F44]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-700 bg-slate-800/60 py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#D4A017]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-800/40 py-16 text-center px-4">
          <CalendarDays className="mx-auto h-10 w-10 text-slate-500 mb-3" />
          <p className="text-base font-semibold text-white">No meetings found</p>
          <p className="text-sm text-slate-400 mt-1 mb-5">
            Create your first meeting to generate a poster and public registration link.
          </p>
          <Link href="/admin/meetings/new">
            <Button className="bg-[#D4A017] text-[#0A1F44] font-bold hover:bg-[#e5b32a]">
              <Plus className="mr-2 h-4 w-4" />
              Create Meeting
            </Button>
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-700/80 bg-slate-800/80">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-700 bg-slate-900/60 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3.5">Meeting</th>
                <th className="px-4 py-3.5">Date & Time (EAT)</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-center">Registrations</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/70">
              {filtered.map((meeting) => {
                const isBusy = busyId === meeting.id
                const previewHref =
                  meeting.status === "DRAFT"
                    ? `/join/${meeting.slug}?preview=1`
                    : `/join/${meeting.slug}`
                return (
                  <tr key={meeting.id} className="hover:bg-slate-700/30 transition-colors">
                    <td className="px-5 py-4 max-w-md">
                      <p className="font-semibold text-white leading-snug">
                        {meeting.theme}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {meeting.seriesName} · {meeting.platform} ·{" "}
                        {meeting._count?.speakers ?? meeting.speakers.length} speaker(s)
                      </p>
                      <p className="mt-1 font-mono text-xs text-[#F3C754]">
                        {buildShortJoinLink(meeting.slug)}
                      </p>
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap text-slate-200 text-xs sm:text-sm">
                      {formatEatDateTime(meeting.startsAt)}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <span
                        className={
                          meeting.status === "PUBLISHED"
                            ? "inline-flex items-center rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300"
                            : meeting.status === "CLOSED"
                              ? "inline-flex items-center rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-300"
                              : "inline-flex items-center rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
                        }
                      >
                        {meeting.status}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-center">
                      <Link
                        href={`/admin/meetings/${meeting.id}/registrations`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:border-[#D4A017] hover:text-[#F3C754]"
                      >
                        <Users className="h-3.5 w-3.5 text-[#D4A017]" />
                        {meeting._count?.registrations ?? 0}
                      </Link>
                    </td>

                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(meeting)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                          title="Copy join link"
                        >
                          {copiedId === meeting.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy
                        </button>

                        <Link
                          href={previewHref}
                          target="_blank"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                          title="Open join page"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>

                        <Link
                          href={`/admin/meetings/${meeting.id}/edit`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                          title="Edit meeting"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Link>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDuplicate(meeting)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                          title="Duplicate meeting"
                        >
                          <CopyPlus className="h-3.5 w-3.5" />
                        </button>

                        {meeting.status === "PUBLISHED" ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(meeting, "CLOSED")}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                            title="Close registration"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Close
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(meeting, "PUBLISHED")}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                            title="Publish meeting"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Publish
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(meeting)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
                          title="Delete meeting"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
