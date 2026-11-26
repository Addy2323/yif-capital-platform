export interface AppVersionMetadata {
  appName: string
  version: string
  buildId: string
  builtAt: string
}

/** localStorage: remembers the specific buildId dismissed by the user */
export const LS_DISMISSED_UPDATE_BUILD_ID = "yif_dismissed_update_build_id"

/** sessionStorage: prevents infinite reload loops if a proxy serves stale HTML */
export const SS_UPDATE_RELOAD_GUARD = "yif_update_reload_guard"

/** BroadcastChannel name for synchronizing update actions across open tabs */
export const UPDATE_BROADCAST_CHANNEL = "yif_capital_app_update_v1"

/** Default periodic background check interval while tab is visible (3 minutes) */
export const UPDATE_POLL_INTERVAL_MS = 3 * 60 * 1000

/** Minimum cooldown between event-driven checks (focus / visibility / online) */
export const UPDATE_CHECK_MIN_GAP_MS = 15 * 1000

export function getRunningClientVersion(): AppVersionMetadata {
  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME || "YIF Capital",
    version: process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0",
    buildId: process.env.NEXT_PUBLIC_BUILD_ID || "dev",
    builtAt: process.env.NEXT_PUBLIC_BUILD_TIMESTAMP || "",
  }
}

export function isValidVersionMetadata(data: unknown): data is AppVersionMetadata {
  if (!data || typeof data !== "object") return false
  const obj = data as Record<string, unknown>
  return (
    typeof obj.appName === "string" &&
    typeof obj.version === "string" &&
    typeof obj.buildId === "string" &&
    obj.buildId.trim().length > 0 &&
    typeof obj.builtAt === "string"
  )
}

/**
 * Determines whether the server's deployed build differs from the client's running build.
 * Returns false if either buildId is missing so network/parse issues never cause false positives.
 */
export function hasNewerDeployment(
  runningBuildId: string,
  serverMeta: AppVersionMetadata | null
): boolean {
  if (!serverMeta || !serverMeta.buildId || !runningBuildId) return false
  return serverMeta.buildId.trim() !== runningBuildId.trim()
}

export function readDismissedBuildId(): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(LS_DISMISSED_UPDATE_BUILD_ID)
  } catch {
    return null
  }
}

export function writeDismissedBuildId(buildId: string): void {
  if (typeof window === "undefined" || !buildId) return
  try {
    window.localStorage.setItem(LS_DISMISSED_UPDATE_BUILD_ID, buildId)
  } catch {
    /* ignore storage quota errors */
  }
}

export function clearDismissedBuildId(): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(LS_DISMISSED_UPDATE_BUILD_ID)
  } catch {
    /* ignore */
  }
}

export interface ReloadGuardEntry {
  targetBuildId: string
  attemptedAt: number
}

const RELOAD_GUARD_WINDOW_MS = 60 * 1000

export function readReloadGuard(): ReloadGuardEntry | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.sessionStorage.getItem(SS_UPDATE_RELOAD_GUARD)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ReloadGuardEntry>
    if (
      typeof parsed.targetBuildId === "string" &&
      typeof parsed.attemptedAt === "number"
    ) {
      return {
        targetBuildId: parsed.targetBuildId,
        attemptedAt: parsed.attemptedAt,
      }
    }
    return null
  } catch {
    return null
  }
}

export function writeReloadGuard(targetBuildId: string): void {
  if (typeof window === "undefined") return
  try {
    const payload: ReloadGuardEntry = {
      targetBuildId,
      attemptedAt: Date.now(),
    }
    window.sessionStorage.setItem(SS_UPDATE_RELOAD_GUARD, JSON.stringify(payload))
  } catch {
    /* ignore */
  }
}

export function clearReloadGuard(): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.removeItem(SS_UPDATE_RELOAD_GUARD)
  } catch {
    /* ignore */
  }
}

/**
 * Returns true if this tab already tried reloading into `targetBuildId` within the last 60s
 * and the browser still received the old bundle — preventing infinite reload loops.
 */
export function wasReloadRecentlyAttemptedForBuild(targetBuildId: string): boolean {
  const entry = readReloadGuard()
  if (!entry) return false
  if (entry.targetBuildId !== targetBuildId) return false
  return Date.now() - entry.attemptedAt < RELOAD_GUARD_WINDOW_MS
}

/**
 * Purges stale runtime asset/page caches from CacheStorage without touching
 * cookies, authentication tokens, IndexedDB, or localStorage user preferences.
 */
export async function purgeStaleRuntimeCaches(opts?: {
  preserveWorkboxPrecache?: boolean
}): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return

  const runtimeCachePrefixes = [
    "start-url",
    "pages",
    "next-data",
    "next-static-js-assets",
    "static-js-assets",
    "static-style-assets",
    "apis",
    "others",
    "cross-origin",
  ]

  try {
    const keys = await window.caches.keys()
    await Promise.all(
      keys.map(async (cacheName) => {
        const isWorkboxPrecache = cacheName.startsWith("workbox-precache")
        if (isWorkboxPrecache && opts?.preserveWorkboxPrecache) {
          return
        }
        const shouldDelete =
          !opts?.preserveWorkboxPrecache ||
          runtimeCachePrefixes.some(
            (prefix) => cacheName === prefix || cacheName.startsWith(prefix)
          )
        if (shouldDelete) {
          await window.caches.delete(cacheName)
        }
      })
    )
  } catch {
    // Non-fatal if CacheStorage is restricted (e.g., private browsing mode)
  }
}
