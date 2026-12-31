import { NextRequest, NextResponse } from "next/server"
import { readFile, stat } from "fs/promises"
import path, { join, extname } from "path"
import { getPersistentUploadRoot } from "@/lib/meetings/storage"

const MIME_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "video/ogg",
  ".pdf": "application/pdf",
}

async function resolveExistingFile(relativePath: string): Promise<string | null> {
  const roots = [
    getPersistentUploadRoot(),
    path.resolve(join(process.cwd(), "public", "uploads")),
  ]

  for (const root of roots) {
    const candidate = path.resolve(join(root, relativePath))
    const normalizedRoot = root.endsWith(path.sep) ? root : `${root}${path.sep}`
    if (candidate !== root && !candidate.startsWith(normalizedRoot)) {
      continue
    }
    try {
      const s = await stat(candidate)
      if (s.isFile()) return candidate
    } catch {
      // Try next root
    }
  }

  return null
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await params

    // Prevent path-traversal attacks
    if (
      !segments?.length ||
      segments.some((s) => s === ".." || s === "." || s.includes("\\") || s.includes("\0"))
    ) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 })
    }

    const relativePath = segments.join("/")
    const filePath = await resolveExistingFile(relativePath)

    if (!filePath) {
      return NextResponse.json({ error: "File not found" }, { status: 404 })
    }

    const ext = extname(filePath).toLowerCase()
    const contentType = MIME_TYPES[ext] || "application/octet-stream"
    const buffer = await readFile(filePath)

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error: any) {
    if (error?.code === "ENOENT") {
      return NextResponse.json({ error: "File not found" }, { status: 404 })
    }
    console.error("File serve error:", error)
    return NextResponse.json({ error: "Failed to serve file" }, { status: 500 })
  }
}
