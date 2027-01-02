"use client"

import React, { useEffect, useRef, useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Loader2, ZoomIn, ZoomOut, Move } from "lucide-react"
import { toast } from "sonner"
import { parseApiJson } from "@/lib/meetings/client-helpers"

interface SpeakerPhotoCropDialogProps {
  open: boolean
  file: File | null
  onClose: () => void
  onUploaded: (url: string) => void
}

const PREVIEW_SIZE = 280
const OUTPUT_SIZE = 600

export function SpeakerPhotoCropDialog({
  open,
  file,
  onClose,
  onUploaded,
}: SpeakerPhotoCropDialogProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 })
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    if (!file || !open) {
      setImgEl(null)
      return
    }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      setImgEl(img)
      setZoom(1)
      setOffset({ x: 0, y: 0 })
    }
    img.onerror = () => {
      toast.error("Could not load selected image")
      onClose()
    }
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [file, open, onClose])

  const drawCrop = (
    ctx: CanvasRenderingContext2D,
    size: number,
    withOverlay: boolean
  ) => {
    if (!imgEl) return
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = "#0A1F44"
    ctx.fillRect(0, 0, size, size)

    const baseScale = Math.max(size / imgEl.naturalWidth, size / imgEl.naturalHeight)
    const scale = baseScale * zoom
    const drawW = imgEl.naturalWidth * scale
    const drawH = imgEl.naturalHeight * scale
    const ratio = size / PREVIEW_SIZE
    const dx = (size - drawW) / 2 + offset.x * ratio
    const dy = (size - drawH) / 2 + offset.y * ratio

    ctx.drawImage(imgEl, dx, dy, drawW, drawH)

    if (withOverlay) {
      // Darken corners outside circular speaker avatar guide
      ctx.save()
      ctx.fillStyle = "rgba(10, 31, 68, 0.45)"
      ctx.beginPath()
      ctx.rect(0, 0, size, size)
      ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2, true)
      ctx.fill("evenodd")

      ctx.strokeStyle = "#D4A017"
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !imgEl) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    drawCrop(ctx, PREVIEW_SIZE, true)
  }, [imgEl, zoom, offset])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(true)
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging) return
    const dx = e.clientX - dragStartRef.current.x
    const dy = e.clientY - dragStartRef.current.y
    setOffset({
      x: dragStartRef.current.ox + dx,
      y: dragStartRef.current.oy + dy,
    })
  }

  const handlePointerUp = () => {
    setDragging(false)
  }

  const handleSaveCrop = async () => {
    if (!imgEl) return
    try {
      setUploading(true)
      const outCanvas = document.createElement("canvas")
      outCanvas.width = OUTPUT_SIZE
      outCanvas.height = OUTPUT_SIZE
      const ctx = outCanvas.getContext("2d")
      if (!ctx) throw new Error("Canvas unavailable")

      drawCrop(ctx, OUTPUT_SIZE, false)

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob(resolve, "image/jpeg", 0.92)
      )
      if (!blob) throw new Error("Failed to create cropped image")

      const formData = new FormData()
      formData.append("file", new File([blob], "speaker-crop.jpg", { type: "image/jpeg" }))
      formData.append("kind", "speakers")

      const res = await fetch("/api/admin/meetings/upload", {
        method: "POST",
        body: formData,
      })
      const data = await parseApiJson<{ url: string }>(
        res,
        "Failed to upload speaker photo"
      )

      toast.success("Speaker photo cropped and uploaded")
      onUploaded(data.url)
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !uploading && onClose()}>
      <DialogContent className="sm:max-w-md bg-slate-900 border-slate-700 text-white">
        <DialogHeader>
          <DialogTitle>Crop Speaker Photo</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 py-2">
          <div className="relative rounded-xl overflow-hidden border border-slate-700 shadow-inner">
            <canvas
              ref={canvasRef}
              width={PREVIEW_SIZE}
              height={PREVIEW_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block cursor-grab active:cursor-grabbing touch-none"
            />
          </div>

          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <Move className="h-3.5 w-3.5 text-[#D4A017]" />
            Drag to center the speaker&apos;s face inside the gold circle
          </p>

          <div className="flex w-full max-w-[280px] items-center gap-3">
            <ZoomOut className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-full accent-[#D4A017]"
              aria-label="Zoom speaker photo"
            />
            <ZoomIn className="h-4 w-4 text-slate-400 shrink-0" />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={uploading}
            className="border-slate-600 bg-transparent text-slate-200 hover:bg-slate-800"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSaveCrop}
            disabled={uploading || !imgEl}
            className="bg-[#D4A017] text-[#0A1F44] font-semibold hover:bg-[#e5b32a]"
          >
            {uploading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Uploading...
              </>
            ) : (
              "Crop & Upload"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
