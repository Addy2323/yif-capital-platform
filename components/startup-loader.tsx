"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const DESKTOP_MEDIA_SRC = "/VIDEO/Santa_sliding_across_ice_landscape_3d6f5c05.gif"
const MOBILE_VIDEO_SRC = "/VIDEO/Father_Christmas_sliding_on_ice_1e5bd23e.mp4"
const STARTUP_DURATION_MS = 10_000

export function StartupLoader() {
  const pathname = usePathname() || "/"
  const isAdminRoute = pathname.startsWith("/admin")

  const [loading, setLoading] = useState(!isAdminRoute)
  const [shouldRender, setShouldRender] = useState(!isAdminRoute)
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (isAdminRoute) {
      setLoading(false)
      setShouldRender(false)
      return
    }

    const mq = window.matchMedia("(min-width: 768px)")
    const updateViewport = () => setIsDesktop(mq.matches)
    updateViewport()
    mq.addEventListener("change", updateViewport)

    const timer = setTimeout(() => {
      setLoading(false)
    }, STARTUP_DURATION_MS)

    return () => {
      clearTimeout(timer)
      mq.removeEventListener("change", updateViewport)
    }
  }, [isAdminRoute])

  useEffect(() => {
    if (isDesktop === false && videoRef.current) {
      videoRef.current.muted = true
      const playPromise = videoRef.current.play()
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // Autoplay blocked by browser policy; 10s timer still completes cleanly
        })
      }
    }
  }, [isDesktop])

  useEffect(() => {
    if (!loading) {
      const fadeTimer = setTimeout(() => {
        setShouldRender(false)
      }, 500)
      return () => clearTimeout(fadeTimer)
    }
  }, [loading])

  if (!shouldRender) return null

  return (
    <div
      role="status"
      aria-label="YIF Capital festive startup animation"
      className={cn(
        "fixed inset-0 z-[9999] flex items-center justify-center bg-[#0A1F44] transition-opacity duration-500 ease-in-out overflow-hidden",
        !loading ? "opacity-0 pointer-events-none" : "opacity-100"
      )}
    >
      {isDesktop === true && (
        <img
          src={DESKTOP_MEDIA_SRC}
          alt="YIF Capital Merry Christmas"
          onError={() => setLoading(false)}
          className="h-full w-full object-contain"
        />
      )}

      {isDesktop === false && (
        <video
          ref={videoRef}
          src={MOBILE_VIDEO_SRC}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          onError={() => setLoading(false)}
          className="h-full w-full object-contain"
        />
      )}

      {/* Subtle bottom progress bar (10s) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/10">
        <div
          className="h-full bg-[#D4A017]"
          style={{
            animation: `yif-startup-progress ${STARTUP_DURATION_MS}ms linear forwards`,
          }}
        />
      </div>

      {/* Skip button for mobile & desktop convenience */}
      <button
        type="button"
        onClick={() => setLoading(false)}
        aria-label="Skip startup animation"
        className="absolute bottom-5 right-5 z-10 rounded-full border border-[#D4A017]/60 bg-[#0A1F44]/85 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-[#D4A017] hover:text-[#0A1F44]"
      >
        Skip
      </button>
    </div>
  )
}
