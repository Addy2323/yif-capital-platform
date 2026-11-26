"use client"

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { AnimatePresence, motion } from "framer-motion"
import { RefreshCw, X } from "lucide-react"
import {
  type AppVersionMetadata,
  clearDismissedBuildId,
  clearReloadGuard,
  getRunningClientVersion,
  hasNewerDeployment,
  isValidVersionMetadata,
  LS_DISMISSED_UPDATE_BUILD_ID,
  purgeStaleRuntimeCaches,
  readDismissedBuildId,
  readReloadGuard,
  UPDATE_BROADCAST_CHANNEL,
  UPDATE_CHECK_MIN_GAP_MS,
  UPDATE_POLL_INTERVAL_MS,
  wasReloadRecentlyAttemptedForBuild,
  writeDismissedBuildId,
  writeReloadGuard,
} from "@/lib/app-version"

/**
 * Explicit state machine matching Phase Eight requirements:
 * - "up_to_date" : STATE A — Application Up To Date (banner hidden)
 * - "available"  : STATE B — Update Available (banner shown)
 * - "updating"   : STATE C — Update In Progress ("Updating...", disabled controls)
 * - "reloading"  : STATE D — Update Successful (activating new version & reloading)
 * - "failed"     : STATE E — Update Failed (clear message + Retry allowed)
 * - "dismissed"  : STATE F — Update Dismissed (hidden for this specific buildId, keeps checking newer releases)
 */
export type AppUpdateState =
  | "up_to_date"
  | "available"
  | "updating"
  | "reloading"
  | "failed"
  | "dismissed"

interface AppUpdateContextValue {
  state: AppUpdateState
  runningVersion: AppVersionMetadata
  availableVersion: AppVersionMetadata | null
  errorMessage: string | null
  checkForUpdates: (opts?: { force?: boolean }) => Promise<void>
  applyUpdate: () => Promise<void>
  dismissUpdate: () => void
}

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null)

export function useAppUpdate() {
  const ctx = useContext(AppUpdateContext)
  if (!ctx) {
    throw new Error("useAppUpdate must be used within AppUpdateProvider")
  }
  return ctx
}

type BroadcastPayload =
  | { type: "UPDATE_DETECTED"; meta: AppVersionMetadata; senderId: string }
  | { type: "UPDATE_DISMISSED"; buildId: string; senderId: string }
  | { type: "UPDATE_APPLYING"; buildId: string; senderId: string }
  | { type: "UPDATE_APPLIED_RELOAD"; buildId: string; senderId: string }

async function fetchLatestServerVersion(): Promise<AppVersionMetadata | null> {
  if (typeof window !== "undefined" && window.navigator.onLine === false) {
    return null
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 8000)

  try {
    const res = await fetch(`/api/version?_t=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache, no-store, must-revalidate",
        Pragma: "no-cache",
      },
      signal: controller.signal,
    })

    if (!res.ok) return null
    const json: unknown = await res.json()
    if (!isValidVersionMetadata(json)) return null
    return json
  } catch {
    return null
  } finally {
    clearTimeout(timeoutId)
  }
}

async function activateWaitingServiceWorker(
  waitingWorker: ServiceWorker
): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return

  await new Promise<void>((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange)
      resolve()
    }

    const onControllerChange = () => finish()
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange)

    try {
      waitingWorker.postMessage({ type: "SKIP_WAITING" })
    } catch {
      finish()
      return
    }

    // Safety timeout in case another open tab holds the old worker or controllerchange already fired
    setTimeout(finish, 3500)
  })
}

export function AppUpdateProvider({ children }: { children: React.ReactNode }) {
  const runningVersion = useMemo(() => getRunningClientVersion(), [])
  const [state, setState] = useState<AppUpdateState>("up_to_date")
  const [availableVersion, setAvailableVersion] = useState<AppVersionMetadata | null>(
    null
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const stateRef = useRef<AppUpdateState>("up_to_date")
  stateRef.current = state

  const availableVersionRef = useRef<AppVersionMetadata | null>(null)
  availableVersionRef.current = availableVersion

  const waitingSwRef = useRef<ServiceWorker | null>(null)
  const lastCheckAtRef = useRef<number>(0)
  const checkInFlightRef = useRef<boolean>(false)
  const pendingForcedCheckRef = useRef<boolean>(false)
  const updatingLockRef = useRef<boolean>(false)
  const channelRef = useRef<BroadcastChannel | null>(null)
  const tabIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `tab-${Math.random().toString(36).slice(2)}`
  )

  const broadcast = useCallback((msg: BroadcastPayload) => {
    try {
      channelRef.current?.postMessage(msg)
    } catch {
      /* ignore closed channel */
    }
  }, [])

  const surfaceAvailableUpdate = useCallback(
    (meta: AppVersionMetadata, opts?: { fromBroadcast?: boolean }) => {
      // If we just reloaded trying to reach this exact buildId and we're STILL on the old buildId,
      // prevent an infinite reload loop and surface STATE E (failed) so the user can retry safely.
      if (wasReloadRecentlyAttemptedForBuild(meta.buildId)) {
        setAvailableVersion(meta)
        setErrorMessage(
          "The new version could not be loaded yet due to cached network data. Please retry in a moment."
        )
        setState("failed")
        return
      }

      const dismissedId = readDismissedBuildId()
      setAvailableVersion(meta)

      if (dismissedId && dismissedId === meta.buildId) {
        if (stateRef.current !== "updating" && stateRef.current !== "reloading") {
          setState("dismissed")
        }
        return
      }

      if (stateRef.current !== "updating" && stateRef.current !== "reloading") {
        setErrorMessage(null)
        setState("available")
      }

      if (!opts?.fromBroadcast) {
        broadcast({
          type: "UPDATE_DETECTED",
          meta,
          senderId: tabIdRef.current,
        })
      }
    },
    [broadcast]
  )

  const checkForUpdates = useCallback(
    async (opts?: { force?: boolean }) => {
      if (typeof window === "undefined") return
      if (updatingLockRef.current) return
      if (window.navigator.onLine === false) return

      if (checkInFlightRef.current) {
        if (opts?.force) {
          pendingForcedCheckRef.current = true
        }
        return
      }

      const now = Date.now()
      if (!opts?.force && now - lastCheckAtRef.current < UPDATE_CHECK_MIN_GAP_MS) {
        return
      }

      checkInFlightRef.current = true
      lastCheckAtRef.current = now

      try {
        // 1. Trigger non-blocking Service Worker update check in parallel
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => {
              if (!reg) return
              if (reg.waiting && navigator.serviceWorker.controller) {
                waitingSwRef.current = reg.waiting
              }
              void reg.update().catch(() => {})
            })
            .catch(() => {})
        }

        // 2. Query authoritative non-cached server deployment metadata
        const serverMeta = await fetchLatestServerVersion()
        if (!serverMeta) {
          // Network or endpoint error: never show a false update notification
          return
        }

        if (hasNewerDeployment(runningVersion.buildId, serverMeta)) {
          surfaceAvailableUpdate(serverMeta)
          return
        }

        // Running version matches server deployment! Clear any previous reload guard / stale dismissal
        const guard = readReloadGuard()
        if (guard && guard.targetBuildId === runningVersion.buildId) {
          clearReloadGuard()
        }
        const dismissed = readDismissedBuildId()
        if (dismissed && dismissed === runningVersion.buildId) {
          clearDismissedBuildId()
        }

        // Edge case: SW has a waiting worker even if buildId matched
        if (waitingSwRef.current && navigator.serviceWorker?.controller) {
          surfaceAvailableUpdate({
            ...serverMeta,
            buildId: `${serverMeta.buildId}-sw`,
          })
          return
        }

        if (stateRef.current !== "updating" && stateRef.current !== "reloading") {
          setAvailableVersion(null)
          setErrorMessage(null)
          setState("up_to_date")
        }
      } finally {
        checkInFlightRef.current = false
        if (pendingForcedCheckRef.current) {
          pendingForcedCheckRef.current = false
          void checkForUpdates({ force: true })
        }
      }
    },
    [runningVersion.buildId, surfaceAvailableUpdate]
  )

  const applyUpdate = useCallback(async () => {
    if (updatingLockRef.current) return
    updatingLockRef.current = true
    setState("updating")
    setErrorMessage(null)

    try {
      if (typeof window !== "undefined" && window.navigator.onLine === false) {
        throw new Error(
          "You appear to be offline. Reconnect to the internet and try again."
        )
      }

      // Step 1: Re-verify genuine server availability before applying
      const verifiedMeta = await fetchLatestServerVersion()
      const targetMeta = verifiedMeta || availableVersion

      if (!targetMeta) {
        throw new Error(
          "Could not verify the latest YIF Capital release. Please try again."
        )
      }

      // If another tab or reload already brought us to the latest build, clear banner cleanly
      if (
        !hasNewerDeployment(runningVersion.buildId, targetMeta) &&
        !waitingSwRef.current
      ) {
        clearReloadGuard()
        setAvailableVersion(null)
        setState("up_to_date")
        updatingLockRef.current = false
        return
      }

      broadcast({
        type: "UPDATE_APPLYING",
        buildId: targetMeta.buildId,
        senderId: tabIdRef.current,
      })

      // Step 2: Handle PWA Service Worker waiting -> active transition safely
      let activatedSw = false
      if ("serviceWorker" in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration()
          if (reg) {
            await reg.update().catch(() => {})
            const waiting = reg.waiting || waitingSwRef.current
            if (waiting) {
              await activateWaitingServiceWorker(waiting)
              waitingSwRef.current = null
              activatedSw = true
            }
          }
        } catch {
          /* continue with cache purge + hard document refresh */
        }
      }

      // Step 3: Purge outdated runtime JS/HTML/RSC caches (preserving auth cookies & user data)
      await purgeStaleRuntimeCaches({ preserveWorkboxPrecache: activatedSw })

      // Step 4: Warm fresh HTML document from server bypassing browser HTTP cache
      const refreshRes = await fetch(window.location.href, {
        method: "GET",
        cache: "reload",
        credentials: "same-origin",
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
        },
      }).catch(() => null)

      if (!refreshRes || (!refreshRes.ok && refreshRes.status >= 500)) {
        throw new Error(
          "The server is temporarily busy finalizing the update. Please try again shortly."
        )
      }

      // Step 5: Record anti-infinite-loop guard, notify peer tabs, and reload cleanly
      clearDismissedBuildId()
      writeReloadGuard(targetMeta.buildId)
      setState("reloading")

      broadcast({
        type: "UPDATE_APPLIED_RELOAD",
        buildId: targetMeta.buildId,
        senderId: tabIdRef.current,
      })

      window.location.reload()
    } catch (err) {
      updatingLockRef.current = false
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Unable to complete the update right now. Please try again."
      setErrorMessage(msg)
      setState("failed")
    }
  }, [availableVersion, broadcast, runningVersion.buildId])

  const dismissUpdate = useCallback(() => {
    const targetId = availableVersion?.buildId
    if (targetId) {
      writeDismissedBuildId(targetId)
      broadcast({
        type: "UPDATE_DISMISSED",
        buildId: targetId,
        senderId: tabIdRef.current,
      })
    }
    setErrorMessage(null)
    setState("dismissed")
  }, [availableVersion?.buildId, broadcast])

  // Lifecycle, periodic checks, tab visibility, online recovery, SW listeners & multi-tab sync
  useEffect(() => {
    if (typeof window === "undefined") return

    // Clear reload guard immediately if running build matches the target build!
    const existingGuard = readReloadGuard()
    if (existingGuard && existingGuard.targetBuildId === runningVersion.buildId) {
      clearReloadGuard()
    }

    // 1. Multi-tab BroadcastChannel coordination
    let bc: BroadcastChannel | null = null
    if ("BroadcastChannel" in window) {
      try {
        bc = new BroadcastChannel(UPDATE_BROADCAST_CHANNEL)
        channelRef.current = bc
        bc.onmessage = (event: MessageEvent<BroadcastPayload>) => {
          const data = event.data
          if (!data || data.senderId === tabIdRef.current) return

          if (data.type === "UPDATE_DETECTED") {
            if (hasNewerDeployment(runningVersion.buildId, data.meta)) {
              surfaceAvailableUpdate(data.meta, { fromBroadcast: true })
            }
          } else if (data.type === "UPDATE_DISMISSED") {
            if (availableVersionRef.current?.buildId === data.buildId) {
              setState("dismissed")
            }
          } else if (data.type === "UPDATE_APPLYING") {
            if (stateRef.current === "available") {
              setState("updating")
            }
          } else if (data.type === "UPDATE_APPLIED_RELOAD") {
            // Another tab activated the new version — reload once if visible and not guarded
            if (
              document.visibilityState === "visible" &&
              !wasReloadRecentlyAttemptedForBuild(data.buildId)
            ) {
              writeReloadGuard(data.buildId)
              window.location.reload()
            }
          }
        }
      } catch {
        bc = null
      }
    }

    // Also sync localStorage dismissal across tabs for browsers without BroadcastChannel
    const onStorage = (e: StorageEvent) => {
      if (e.key === LS_DISMISSED_UPDATE_BUILD_ID && e.newValue) {
        if (availableVersionRef.current?.buildId === e.newValue) {
          setState("dismissed")
        }
      }
    }
    window.addEventListener("storage", onStorage)

    // 2. Service Worker waiting / updatefound integration
    let swReg: ServiceWorkerRegistration | undefined
    const attachSwListeners = async () => {
      if (!("serviceWorker" in navigator)) return
      try {
        swReg = await navigator.serviceWorker.getRegistration()
        if (!swReg) return

        if (swReg.waiting && navigator.serviceWorker.controller) {
          waitingSwRef.current = swReg.waiting
          void checkForUpdates({ force: true })
        }

        swReg.addEventListener("updatefound", () => {
          const installing = swReg?.installing
          if (!installing) return
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              waitingSwRef.current = installing
              void checkForUpdates({ force: true })
            }
          })
        })
      } catch {
        /* ignore SW registration lookup errors */
      }
    }
    void attachSwListeners()

    // 3. Initial check on app startup (deferred slightly to avoid competing with initial paint)
    const initTimer = window.setTimeout(() => {
      void checkForUpdates({ force: true })
    }, 1200)

    // 4. Periodic check while tab is active
    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === "visible" && window.navigator.onLine !== false) {
        void checkForUpdates()
      }
    }, UPDATE_POLL_INTERVAL_MS)

    // 5. Check when user returns to an inactive tab or window
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdates()
      }
    }
    const onWindowFocus = () => {
      void checkForUpdates()
    }

    // 6. Resume version checking smoothly when internet connectivity returns
    const onOnline = () => {
      void checkForUpdates({ force: true })
    }

    document.addEventListener("visibilitychange", onVisibilityChange)
    window.addEventListener("focus", onWindowFocus)
    window.addEventListener("online", onOnline)

    return () => {
      window.clearTimeout(initTimer)
      window.clearInterval(pollInterval)
      window.removeEventListener("storage", onStorage)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("focus", onWindowFocus)
      window.removeEventListener("online", onOnline)
      try {
        bc?.close()
      } catch {
        /* ignore */
      }
      channelRef.current = null
    }
  }, [checkForUpdates, runningVersion.buildId, surfaceAvailableUpdate])

  const value = useMemo<AppUpdateContextValue>(
    () => ({
      state,
      runningVersion,
      availableVersion,
      errorMessage,
      checkForUpdates,
      applyUpdate,
      dismissUpdate,
    }),
    [
      applyUpdate,
      availableVersion,
      checkForUpdates,
      dismissUpdate,
      errorMessage,
      runningVersion,
      state,
    ]
  )

  return (
    <AppUpdateContext.Provider value={value}>
      <AppUpdateBanner />
      {children}
    </AppUpdateContext.Provider>
  )
}

/**
 * Official YIF Capital Update Notification Banner
 * Positioned at the very top of the application, above the existing navigation bar,
 * adhering strictly to YIF Capital deep navy (#0A1F44), gold (#D4A017), and white branding.
 */
export function AppUpdateBanner() {
  const { state, errorMessage, applyUpdate, dismissUpdate } = useAppUpdate()
  const bannerRef = useRef<HTMLDivElement | null>(null)

  const isVisible =
    state === "available" ||
    state === "updating" ||
    state === "reloading" ||
    state === "failed"

  const isBusy = state === "updating" || state === "reloading"
  const isFailed = state === "failed"

  // Dynamically expose exact banner height so sticky navigation bars sit cleanly beneath it without overlap
  useEffect(() => {
    if (typeof document === "undefined") return
    const root = document.documentElement

    if (!isVisible || !bannerRef.current) {
      root.style.setProperty("--yif-update-banner-offset", "0px")
      return
    }

    const updateOffset = () => {
      // offsetHeight gives exact unzoomed CSS layout pixels matching html { zoom: 0.8 }
      const h = bannerRef.current?.offsetHeight ?? 0
      root.style.setProperty("--yif-update-banner-offset", `${Math.ceil(h)}px`)
    }

    updateOffset()

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateOffset)
      observer.observe(bannerRef.current)
    }
    window.addEventListener("resize", updateOffset)

    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", updateOffset)
      root.style.setProperty("--yif-update-banner-offset", "0px")
    }
  }, [isVisible])

  return (
    <AnimatePresence initial={false}>
      {isVisible && (
        <motion.div
          ref={bannerRef}
          key="yif-app-update-banner"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          role="region"
          aria-label="Application update notification"
          aria-live="polite"
          className="sticky top-0 z-[70] w-full bg-[#0A1F44]/95 backdrop-blur-md px-3 py-2 sm:px-6 sm:py-2.5 border-b border-[#D4A017]/20"
        >
          <div className="mx-auto max-w-4xl rounded-xl bg-[#0A1F44] border border-[#D4A017]/60 px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-[0_8px_28px_rgba(10,31,68,0.45)]">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4">
              {/* Left: Gold Circular Refresh Icon + Text Hierarchy */}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-[#D4A017]/15 border border-[#D4A017]/50 text-[#D4A017]"
                  aria-hidden="true"
                >
                  <RefreshCw
                    className={
                      isBusy
                        ? "h-4 w-4 sm:h-5 sm:w-5 animate-spin"
                        : "h-4 w-4 sm:h-5 sm:w-5"
                    }
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <p className="text-sm sm:text-[15px] font-bold tracking-tight text-white">
                      Update Available
                    </p>
                    <p className="text-xs sm:text-sm text-white/80 leading-snug">
                      {isFailed && errorMessage
                        ? errorMessage
                        : "A new version of YIF Capital is ready."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Right: Gold Primary Action Button + White Close (×) Control */}
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 ml-auto">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void applyUpdate()}
                  aria-label={
                    isBusy
                      ? "Updating YIF Capital"
                      : isFailed
                        ? "Retry updating YIF Capital"
                        : "Update YIF Capital now"
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D4A017] px-3.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-bold text-[#0A1F44] shadow-sm transition-all hover:bg-[#D4A017]/90 active:scale-[0.98] disabled:opacity-75 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A1F44]"
                >
                  {isBusy ? (
                    <>
                      <RefreshCw
                        className="h-3.5 w-3.5 animate-spin text-[#0A1F44]"
                        aria-hidden="true"
                      />
                      <span>Updating...</span>
                    </>
                  ) : isFailed ? (
                    <span>Update Now</span>
                  ) : (
                    <span>Update Now</span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={dismissUpdate}
                  aria-label="Dismiss update notification"
                  title="Dismiss"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A017]"
                >
                  <X className="h-4 w-4 sm:h-5 sm:w-5" />
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
