"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { Loader2, ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import { MeetingFormWorkspace } from "@/components/admin/meetings/MeetingFormWorkspace"
import type { AdminMeetingData } from "@/lib/meetings/types"

export default function EditMeetingPage() {
  const params = useParams<{ id: string }>()
  const id = params?.id
  const [meeting, setMeeting] = useState<AdminMeetingData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false

    async function load() {
      try {
        setLoading(true)
        const res = await fetch(`/api/admin/meetings/${id}`, { cache: "no-store" })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Failed to load meeting")
        if (!cancelled) setMeeting(data.meeting)
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load meeting"
        if (!cancelled) {
          setError(msg)
          toast.error(msg)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#D4A017]" />
      </div>
    )
  }

  if (error || !meeting) {
    return (
      <div className="rounded-2xl border border-slate-700 bg-slate-800 p-8 text-center">
        <p className="text-lg font-semibold text-white">{error || "Meeting not found"}</p>
        <Link
          href="/admin/meetings"
          className="mt-4 inline-flex items-center gap-2 text-sm text-[#F3C754] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Meetings
        </Link>
      </div>
    )
  }

  return <MeetingFormWorkspace mode="edit" initialMeeting={meeting} />
}
