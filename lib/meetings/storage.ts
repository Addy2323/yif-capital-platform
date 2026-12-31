import crypto from "crypto"
import { mkdir, writeFile } from "fs/promises"
import path from "path"

export const MAX_MEETING_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MB

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"])

export type MeetingUploadKind = "speakers" | "posters"

/**
 * Resolves the persistent upload directory OUTSIDE the Next.js build folder (`.next`)
 * and `public/` so redeployments do not erase user-uploaded images.
 *
 * Production: set `UPLOAD_DIR=/var/lib/yif-capital/uploads` (or `MEETING_UPLOAD_DIR`).
 * Default fallback: sibling `yif-uploads` directory next to the app root.
 */
export function getPersistentUploadRoot(): string {
  const configured =
    process.env.MEETING_UPLOAD_DIR?.trim() || process.env.UPLOAD_DIR?.trim()
  if (configured) {
    return path.resolve(configured)
  }
  return path.resolve(process.cwd(), "..", "yif-uploads")
}

/**
 * Detects actual image format from file magic bytes so spoofed MIME types
 * (e.g., HTML or SVG renamed to .jpg) are rejected.
 */
export function detectValidatedImageExtension(
  buffer: Buffer,
  declaredMime: string
): { ext: "jpg" | "png" | "webp"; mime: string } | null {
  if (!ALLOWED_IMAGE_MIMES.has(declaredMime)) {
    return null
  }
  if (buffer.length < 12) {
    return null
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" }
  }

  return null
}

/**
 * Validates and writes an uploaded meeting image to persistent storage with a
 * cryptographically random filename. Returns the public `/api/files/...` URL.
 */
export async function saveMeetingImage(
  file: File,
  kind: MeetingUploadKind
): Promise<{ url: string; mime: string; size: number }> {
  if (file.size === 0) {
    throw new Error("Uploaded file is empty")
  }
  if (file.size > MAX_MEETING_IMAGE_BYTES) {
    throw new Error("Image must be 5 MB or smaller")
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  const detected = detectValidatedImageExtension(buffer, file.type)
  if (!detected) {
    throw new Error("Only valid JPG, PNG, and WebP images are allowed")
  }

  const filename = `${crypto.randomUUID()}.${detected.ext}`
  const relativeFolder = path.join("meetings", kind)
  const targetDir = path.join(getPersistentUploadRoot(), relativeFolder)

  await mkdir(targetDir, { recursive: true })
  await writeFile(path.join(targetDir, filename), buffer)

  return {
    url: `/api/files/meetings/${kind}/${filename}`,
    mime: detected.mime,
    size: buffer.length,
  }
}
