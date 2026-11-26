import fs from "fs"
import path from "path"
import { NextResponse } from "next/server"
import type { AppVersionMetadata } from "@/lib/app-version"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const runtime = "nodejs"

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
  "CDN-Cache-Control": "no-store",
  "Surrogate-Control": "no-store",
}

function readServerBuildMetadata(): AppVersionMetadata {
  const cwd = process.cwd()
  const versionArtifactPath = path.join(cwd, ".next", "yif-version.json")
  const nextBuildIdPath = path.join(cwd, ".next", "BUILD_ID")

  // Optional test/deployment runtime override (server-side only, never exposes private details)
  if (process.env.YIF_RUNTIME_BUILD_ID?.trim()) {
    return {
      appName: "YIF Capital",
      version: process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0",
      buildId: process.env.YIF_RUNTIME_BUILD_ID.trim(),
      builtAt: process.env.YIF_RUNTIME_BUILT_AT || new Date().toISOString(),
    }
  }

  // 1. Prefer build-generated .next/yif-version.json
  try {
    if (fs.existsSync(versionArtifactPath)) {
      const raw = fs.readFileSync(versionArtifactPath, "utf8")
      const parsed = JSON.parse(raw) as Partial<AppVersionMetadata>
      if (typeof parsed.buildId === "string" && parsed.buildId.trim()) {
        return {
          appName: "YIF Capital",
          version:
            typeof parsed.version === "string" && parsed.version.trim()
              ? parsed.version.trim()
              : process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0",
          buildId: parsed.buildId.trim(),
          builtAt:
            typeof parsed.builtAt === "string" && parsed.builtAt.trim()
              ? parsed.builtAt.trim()
              : new Date(fs.statSync(versionArtifactPath).mtimeMs).toISOString(),
        }
      }
    }
  } catch {
    // Fall through to .next/BUILD_ID fallback
  }

  // 2. Fallback to Next.js standard .next/BUILD_ID file
  try {
    if (fs.existsSync(nextBuildIdPath)) {
      const buildId = fs.readFileSync(nextBuildIdPath, "utf8").trim()
      if (buildId) {
        const stat = fs.statSync(nextBuildIdPath)
        return {
          appName: "YIF Capital",
          version: process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0",
          buildId,
          builtAt: new Date(stat.mtimeMs).toISOString(),
        }
      }
    }
  } catch {
    // Fall through to compiled environment metadata
  }

  // 3. Development / in-memory fallback
  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME || "YIF Capital",
    version: process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0",
    buildId: process.env.NEXT_PUBLIC_BUILD_ID || "dev",
    builtAt: process.env.NEXT_PUBLIC_BUILD_TIMESTAMP || new Date().toISOString(),
  }
}

/**
 * GET /api/version
 * Returns non-cached public build version metadata for automatic deployment detection.
 */
export async function GET() {
  const metadata = readServerBuildMetadata()
  return NextResponse.json(metadata, {
    status: 200,
    headers: NO_CACHE_HEADERS,
  })
}
