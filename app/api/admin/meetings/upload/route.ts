import { NextRequest, NextResponse } from "next/server"
import { getAdminUserId } from "@/lib/admin-auth"
import { saveMeetingImage, type MeetingUploadKind } from "@/lib/meetings/storage"

export async function POST(req: NextRequest) {
  try {
    const adminId = await getAdminUserId()
    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const formData = await req.formData()
    const file = formData.get("file")
    const kindRaw = String(formData.get("kind") || "speakers")
    const kind: MeetingUploadKind = kindRaw === "posters" ? "posters" : "speakers"

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 })
    }

    const saved = await saveMeetingImage(file, kind)
    return NextResponse.json(saved, { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    const isClientError =
      message.includes("5 MB") ||
      message.includes("JPG, PNG, and WebP") ||
      message.includes("empty")
    return NextResponse.json({ error: message }, { status: isClientError ? 400 : 500 })
  }
}
