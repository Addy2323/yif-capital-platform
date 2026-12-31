import { buildShortJoinLink } from "./constants"
import { formatEatDate, formatEatDayTime } from "./timezone"
import type { PosterPreviewData } from "./types"

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = ""

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      // Handle single super-long word
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = ""
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk)
            chunk = ch
          } else {
            chunk += ch
          }
        }
        current = chunk
      } else {
        current = word
      }
    }
    if (lines.length >= maxLines) break
  }

  if (current && lines.length < maxLines) {
    lines.push(current)
  } else if (lines.length === maxLines && current) {
    let last = lines[maxLines - 1]!
    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1)
    }
    lines[maxLines - 1] = `${last}…`
  }

  return lines
}

function triggerCanvasDownload(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, "image/png")
}

/**
 * Exports the meeting poster as a high-resolution PNG (1080x1350 for generated mode,
 * or native resolution PNG for uploaded mode) suitable for WhatsApp and social sharing.
 */
export async function downloadMeetingPosterPng(poster: PosterPreviewData): Promise<void> {
  const filename = `${poster.slug || "yif-meeting"}-poster.png`

  if (poster.posterMode === "UPLOADED" && poster.posterUrl) {
    const img = await loadImage(poster.posterUrl)
    if (!img) {
      throw new Error("Could not load uploaded poster image for download")
    }
    const canvas = document.createElement("canvas")
    canvas.width = img.naturalWidth || 1080
    canvas.height = img.naturalHeight || 1350
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas context unavailable")
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    triggerCanvasDownload(canvas, filename)
    return
  }

  const W = 1080
  const H = 1350
  const canvas = document.createElement("canvas")
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas context unavailable")

  // 1. Background gradient (YIF Navy #0A1F44)
  const bgGrad = ctx.createLinearGradient(0, 0, W, H)
  bgGrad.addColorStop(0, "#0A1F44")
  bgGrad.addColorStop(0.55, "#0D2857")
  bgGrad.addColorStop(1, "#071530")
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, W, H)

  // Subtle decorative gold/blue radial glows
  const glowTop = ctx.createRadialGradient(W * 0.85, H * 0.08, 20, W * 0.85, H * 0.08, 420)
  glowTop.addColorStop(0, "rgba(212, 160, 23, 0.22)")
  glowTop.addColorStop(1, "rgba(212, 160, 23, 0)")
  ctx.fillStyle = glowTop
  ctx.fillRect(0, 0, W, H)

  const glowBottom = ctx.createRadialGradient(W * 0.12, H * 0.85, 20, W * 0.12, H * 0.85, 380)
  glowBottom.addColorStop(0, "rgba(59, 130, 246, 0.16)")
  glowBottom.addColorStop(1, "rgba(59, 130, 246, 0)")
  ctx.fillStyle = glowBottom
  ctx.fillRect(0, 0, W, H)

  // Gold top & bottom accent bars
  ctx.fillStyle = "#D4A017"
  ctx.fillRect(0, 0, W, 10)
  ctx.fillRect(0, H - 10, W, 10)

  // Subtle inner border frame
  ctx.strokeStyle = "rgba(212, 160, 23, 0.25)"
  ctx.lineWidth = 2
  drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 24)
  ctx.stroke()

  // 2. YIF Logo centered at top
  const logoImg = await loadImage("/logo.png")
  const logoSize = 92
  const logoY = 66
  if (logoImg) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(W / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(logoImg, W / 2 - logoSize / 2, logoY, logoSize, logoSize)
    ctx.restore()

    ctx.strokeStyle = "rgba(212, 160, 23, 0.7)"
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(W / 2, logoY + logoSize / 2, logoSize / 2 + 2, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 3. Series Name Pill
  const seriesText = (poster.seriesName || "YIF CAPITAL WEBINAR SERIES").toUpperCase()
  ctx.font = "700 22px Inter, system-ui, -apple-system, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  const seriesMetrics = ctx.measureText(seriesText)
  const pillW = Math.min(W - 140, seriesMetrics.width + 64)
  const pillH = 44
  const pillY = 184

  drawRoundedRect(ctx, (W - pillW) / 2, pillY, pillW, pillH, 22)
  ctx.fillStyle = "rgba(212, 160, 23, 0.16)"
  ctx.fill()
  ctx.strokeStyle = "rgba(212, 160, 23, 0.55)"
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = "#F3C754"
  ctx.fillText(seriesText, W / 2, pillY + pillH / 2 + 1, W - 180)

  // 4. Theme (large, clean wrapping)
  const themeText = poster.theme?.trim() || "Meeting Theme"
  const themeFontSize = themeText.length > 90 ? 40 : themeText.length > 55 ? 48 : 56
  ctx.font = `800 ${themeFontSize}px Inter, system-ui, -apple-system, sans-serif`
  ctx.fillStyle = "#FFFFFF"
  const themeLines = wrapTextLines(ctx, themeText, W - 140, 4)
  const lineHeight = Math.round(themeFontSize * 1.2)
  let currentY = 268
  for (const line of themeLines) {
    ctx.fillText(line, W / 2, currentY)
    currentY += lineHeight
  }

  // Gold divider under theme
  const dividerY = currentY + 12
  ctx.fillStyle = "#D4A017"
  drawRoundedRect(ctx, W / 2 - 56, dividerY, 112, 5, 3)
  ctx.fill()

  // 5. Speakers Grid (1 to 4 speakers)
  const speakers = (poster.speakers ?? []).slice(0, 4)
  const speakerImages = await Promise.all(
    speakers.map((s) => (s.photoUrl ? loadImage(s.photoUrl) : Promise.resolve(null)))
  )

  const speakersAreaTop = dividerY + 34
  const speakersAreaBottom = 1045
  const speakersAreaHeight = Math.max(220, speakersAreaBottom - speakersAreaTop)
  const count = speakers.length

  if (count > 0) {
    const cols = count === 1 ? 1 : count === 3 ? 3 : 2
    const rows = count <= 2 ? 1 : count === 3 ? 1 : 2
    const padX = 72
    const gapX = 28
    const gapY = 24
    const cardW = (W - padX * 2 - gapX * (cols - 1)) / cols
    const cardH = Math.min(
      rows === 1 ? 390 : (speakersAreaHeight - gapY) / 2,
      speakersAreaHeight
    )
    const totalGridH = rows * cardH + (rows - 1) * gapY
    const startY = speakersAreaTop + (speakersAreaHeight - totalGridH) / 2

    speakers.forEach((speaker, idx) => {
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const x =
        count === 1
          ? (W - Math.min(cardW, 560)) / 2
          : padX + col * (cardW + gapX)
      const actualCardW = count === 1 ? Math.min(cardW, 560) : cardW
      const y = startY + row * (cardH + gapY)

      // Card surface
      drawRoundedRect(ctx, x, y, actualCardW, cardH, 20)
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)"
      ctx.fill()
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)"
      ctx.lineWidth = 1.5
      ctx.stroke()

      const avatarRadius = rows === 2 ? 54 : count === 3 ? 64 : 82
      const cx = x + actualCardW / 2
      const cy = y + 26 + avatarRadius

      // Speaker photo or initials circle
      const img = speakerImages[idx]
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, avatarRadius, 0, Math.PI * 2)
      ctx.closePath()
      ctx.clip()

      if (img) {
        // Cover-fit image inside circle
        const scale = Math.max(
          (avatarRadius * 2) / img.naturalWidth,
          (avatarRadius * 2) / img.naturalHeight
        )
        const dw = img.naturalWidth * scale
        const dh = img.naturalHeight * scale
        ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh)
      } else {
        ctx.fillStyle = "#1A3A6E"
        ctx.fillRect(cx - avatarRadius, cy - avatarRadius, avatarRadius * 2, avatarRadius * 2)
        const initials = (speaker.name || "SP")
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() || "")
          .join("")
        ctx.font = `700 ${Math.round(avatarRadius * 0.6)}px Inter, system-ui, sans-serif`
        ctx.fillStyle = "#F3C754"
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(initials || "YIF", cx, cy + 2)
      }
      ctx.restore()

      // Gold ring around avatar
      ctx.strokeStyle = "#D4A017"
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.arc(cx, cy, avatarRadius + 2, 0, Math.PI * 2)
      ctx.stroke()

      // Speaker Name
      const textMaxW = actualCardW - 36
      const nameY = cy + avatarRadius + 28
      ctx.font = `700 ${rows === 2 ? 24 : 28}px Inter, system-ui, sans-serif`
      ctx.fillStyle = "#FFFFFF"
      ctx.textAlign = "center"
      ctx.fillText(speaker.name || "Speaker", cx, nameY, textMaxW)

      // Speaker Role
      const roleY = nameY + (rows === 2 ? 30 : 34)
      ctx.font = `600 ${rows === 2 ? 18 : 20}px Inter, system-ui, sans-serif`
      ctx.fillStyle = "#F3C754"
      ctx.fillText(speaker.role || "", cx, roleY, textMaxW)

      // Speaker Credentials
      if (speaker.credentials?.trim()) {
        const credY = roleY + (rows === 2 ? 26 : 30)
        ctx.font = `400 ${rows === 2 ? 16 : 18}px Inter, system-ui, sans-serif`
        ctx.fillStyle = "rgba(226, 232, 240, 0.82)"
        const credLines = wrapTextLines(ctx, speaker.credentials, textMaxW, 2)
        credLines.forEach((line, lIdx) => {
          ctx.fillText(line, cx, credY + lIdx * 22, textMaxW)
        })
      }
    })
  }

  // 6. Short Join Link Badge
  const joinLinkText = `Join: ${buildShortJoinLink(poster.slug)}`
  const badgeW = W - 144
  const badgeH = 56
  const badgeY = 1072
  drawRoundedRect(ctx, 72, badgeY, badgeW, badgeH, 14)
  ctx.fillStyle = "#D4A017"
  ctx.fill()

  ctx.font = "800 24px Inter, system-ui, sans-serif"
  ctx.fillStyle = "#0A1F44"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(joinLinkText, W / 2, badgeY + badgeH / 2 + 1, badgeW - 40)

  // 7. Info Strip: Platform | Date | Day, Time
  const infoY = 1152
  const infoH = 74
  drawRoundedRect(ctx, 72, infoY, W - 144, infoH, 14)
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)"
  ctx.fill()
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)"
  ctx.lineWidth = 1.5
  ctx.stroke()

  const infoItems = [
    poster.platform || "Online",
    formatEatDate(poster.startsAt),
    formatEatDayTime(poster.startsAt),
  ]
  const colW = (W - 144) / 3
  ctx.font = "600 20px Inter, system-ui, sans-serif"
  ctx.fillStyle = "#FFFFFF"
  infoItems.forEach((item, idx) => {
    const cx = 72 + colW * idx + colW / 2
    ctx.fillText(item, cx, infoY + infoH / 2 + 1, colW - 24)
    if (idx > 0) {
      ctx.strokeStyle = "rgba(212, 160, 23, 0.45)"
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(72 + colW * idx, infoY + 18)
      ctx.lineTo(72 + colW * idx, infoY + infoH - 18)
      ctx.stroke()
    }
  })

  // 8. Footer Contacts: Social · Phone · Email
  const footerParts = [
    poster.footerSocial?.trim(),
    poster.footerPhone?.trim(),
    poster.footerEmail?.trim(),
  ].filter(Boolean)

  if (footerParts.length > 0) {
    ctx.font = "500 20px Inter, system-ui, sans-serif"
    ctx.fillStyle = "rgba(226, 232, 240, 0.85)"
    ctx.textAlign = "center"
    ctx.fillText(footerParts.join("   ·   "), W / 2, 1272, W - 120)
  }

  triggerCanvasDownload(canvas, filename)
}
