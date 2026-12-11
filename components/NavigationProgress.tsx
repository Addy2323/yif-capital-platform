"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"

/**
 * Lightweight, non-blocking top progress bar that activates immediately (0ms)
 * when the user clicks any internal Next.js <Link> and completes on route change.
 */
export function NavigationProgress() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [active, setActive] = useState(false)
  const [progress, setProgress] = useState(0)
  const timerRef = useRef<number | null>(null)
  const resetRef = useRef<number | null>(null)

  // Complete progress bar whenever the route finishes changing
  useEffect(() => {
    if (!active) return
    setProgress(100)
    if (timerRef.current) window.clearInterval(timerRef.current)
    resetRef.current = window.setTimeout(() => {
      setActive(false)
      setProgress(0)
    }, 180)
    return () => {
      if (resetRef.current) window.clearTimeout(resetRef.current)
    }
  }, [pathname, searchParams]) // eslint-disable-line react-hooks/exhaustive-deps

  // Listen for internal link clicks to show instant feedback before route chunk resolves
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return
      }
      const target = e.target as HTMLElement | null
      const anchor = target?.closest("a")
      if (!anchor) return

      const href = anchor.getAttribute("href")
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
        return
      }
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return

      try {
        const url = new URL(href, window.location.origin)
        if (url.origin !== window.location.origin) return
        if (url.pathname === window.location.pathname && url.search === window.location.search) {
          return
        }
      } catch {
        return
      }

      if (timerRef.current) window.clearInterval(timerRef.current)
      if (resetRef.current) window.clearTimeout(resetRef.current)

      setActive(true)
      setProgress(25)

      timerRef.current = window.setInterval(() => {
        setProgress((prev) => (prev < 88 ? prev + Math.max(2, (90 - prev) * 0.18) : prev))
      }, 120)
    }

    document.addEventListener("click", onClick, true)
    return () => {
      document.removeEventListener("click", onClick, true)
      if (timerRef.current) window.clearInterval(timerRef.current)
      if (resetRef.current) window.clearTimeout(resetRef.current)
    }
  }, [])

  if (!active && progress === 0) return null

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] bg-transparent"
    >
      <div
        className="h-full bg-gradient-to-r from-[#D4A017] via-[#FFD700] to-[#D4A017] shadow-[0_0_8px_rgba(212,160,23,0.75)] transition-all duration-150 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  )
}
