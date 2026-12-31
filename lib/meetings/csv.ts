import { formatEatDateTime } from "./timezone"
import type { MeetingRegistrationData } from "./types"

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/

/**
 * Neutralizes CSV/Excel formula injection (DDE / spreadsheet formulas)
 * and escapes per RFC 4180.
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? "" : String(raw)
  const trimmedLeading = str.replace(/^[\s]+/, "")
  const safe =
    FORMULA_TRIGGER_RE.test(str) || FORMULA_TRIGGER_RE.test(trimmedLeading)
      ? `'${str}`
      : str
  const escaped = safe.replace(/"/g, '""')
  return `"${escaped}"`
}

export function buildRegistrationsCsv(rows: MeetingRegistrationData[]): string {
  const header = [
    "Full Name",
    "Email",
    "Phone",
    "Address",
    "Join Choice",
    "Registered At (EAT)",
  ]

  const lines = [
    header.map(escapeCsvCell).join(","),
    ...rows.map((r) =>
      [
        r.fullName,
        r.email,
        r.phone,
        r.address,
        r.joinIntent === "later" ? "Join later" : "Join now",
        formatEatDateTime(r.createdAt),
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ]

  // UTF-8 BOM ensures Microsoft Excel opens Swahili/Unicode characters properly
  return `\uFEFF${lines.join("\r\n")}\r\n`
}
