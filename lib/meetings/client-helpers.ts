/**
 * Safely parses a fetch Response as JSON, turning non-JSON proxy error pages
 * (e.g. Nginx 413 Request Entity Too Large or 502 Bad Gateway HTML) into
 * readable error messages instead of `Unexpected token '<'`.
 */
export async function parseApiJson<T = Record<string, any>>(
  res: Response,
  fallbackError = "Request failed"
): Promise<T> {
  const text = await res.text()
  try {
    const data = text ? JSON.parse(text) : {}
    if (!res.ok) {
      throw new Error(data.error || `${fallbackError} (${res.status})`)
    }
    return data as T
  } catch (err) {
    if (err instanceof SyntaxError) {
      if (res.status === 413) {
        throw new Error(
          "File is too large for the server (413). Please use a smaller image or increase Nginx client_max_body_size."
        )
      }
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        throw new Error(
          `Server is temporarily unavailable (${res.status}). Please try again in a moment.`
        )
      }
      throw new Error(`${fallbackError} (HTTP ${res.status})`)
    }
    throw err
  }
}

/**
 * Compresses large poster images client-side (max 1600px, JPEG/WebP) so uploads
 * stay fast and well under standard 1 MB Nginx proxy limits while staying sharp.
 */
export async function compressPosterImageIfNeeded(
  file: File,
  maxBytes = 850 * 1024
): Promise<File> {
  if (file.size <= maxBytes) return file

  const bitmapUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Could not read image for optimization"))
      el.src = bitmapUrl
    })

    const maxDim = 1600
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
    const width = Math.max(1, Math.round(img.naturalWidth * scale))
    const height = Math.max(1, Math.round(img.naturalHeight * scale))

    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return file

    ctx.drawImage(img, 0, 0, width, height)

    // Try progressive quality steps until under maxBytes
    for (const quality of [0.86, 0.76, 0.65]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      )
      if (blob && (blob.size <= maxBytes || quality === 0.65)) {
        const baseName = file.name.replace(/\.[^.]+$/, "") || "poster"
        return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" })
      }
    }

    return file
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}
