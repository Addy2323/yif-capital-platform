import { NextRequest, NextResponse } from "next/server"
import { mkdir, writeFile } from "fs/promises"
import { join } from "path"
import sharp from "sharp"
import { getAdminUserId } from "@/lib/admin-auth"
import { recordHolidayAudit } from "@/lib/services/holiday-service"

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
])

const MAX_FILE_BYTES = 5 * 1024 * 1024 // 5 MB

/**
 * POST /api/admin/holiday-themes/upload
 * Admin-only endpoint for uploading and compressing custom holiday banners (JPG, PNG, WebP).
 * Stores optimized WebP assets inside `public/uploads/holidays/` served via `/api/files/holidays/...`.
 */
export async function POST(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const formData = await req.formData()
    const file = formData.get("file") as File | null
    const variant = (formData.get("variant") as string) === "mobile" ? "mobile" : "desktop"

    if (!file) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 })
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, and WebP images are supported for holiday banners." },
        { status: 400 }
      )
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Banner image must be 5 MB or smaller." },
        { status: 400 }
      )
    }

    const inputBuffer = Buffer.from(await file.arrayBuffer())
    const maxWidth = variant === "mobile" ? 840 : 1600
    const maxHeight = variant === "mobile" ? 360 : 420

    // Validate actual image payload & compress to lightweight WebP via sharp
    let optimizedBuffer: Buffer
    let metadata: sharp.Metadata
    try {
      const pipeline = sharp(inputBuffer)
      metadata = await pipeline.metadata()
      if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
        return NextResponse.json(
          { error: "Invalid image format. Upload a valid JPG, PNG, or WebP file." },
          { status: 400 }
        )
      }
      optimizedBuffer = await pipeline
        .resize({
          width: maxWidth,
          height: maxHeight,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 84 })
        .toBuffer()
    } catch {
      return NextResponse.json(
        { error: "Uploaded file is not a valid image." },
        { status: 400 }
      )
    }

    const filename = `holiday-${variant}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`
    const uploadDir = join(process.cwd(), "public", "uploads", "holidays")
    await mkdir(uploadDir, { recursive: true })
    await writeFile(join(uploadDir, filename), optimizedBuffer)

    const url = `/api/files/holidays/${filename}`

    await recordHolidayAudit({
      adminUserId: adminId,
      action: "UPLOAD_BANNER",
      summary: `Uploaded ${variant} holiday banner (${Math.round(optimizedBuffer.length / 1024)} KB WebP)`,
    })

    return NextResponse.json({
      url,
      variant,
      sizeBytes: optimizedBuffer.length,
    })
  } catch (error) {
    console.error("[POST /api/admin/holiday-themes/upload]", error)
    return NextResponse.json(
      { error: "Failed to upload holiday banner" },
      { status: 500 }
    )
  }
}
