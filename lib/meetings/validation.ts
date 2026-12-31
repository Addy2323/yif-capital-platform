import { z } from "zod"
import { MAX_SPEAKERS, MIN_SPEAKERS, slugifyMeeting } from "./constants"

const safeHttpUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL (e.g. https://...)")
  .refine(
    (u) => u.startsWith("https://") || u.startsWith("http://"),
    "Meeting URL must start with https:// or http://"
  )

const optionalImageUrlSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine(
    (val) =>
      !val ||
      val.startsWith("/api/files/") ||
      val.startsWith("/uploads/") ||
      val.startsWith("https://") ||
      val.startsWith("http://"),
    "Invalid image URL"
  )

export const speakerInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Speaker name is required").max(120),
  credentials: z.string().trim().max(160).optional().nullable(),
  role: z.string().trim().min(1, "Speaker role is required").max(120),
  photoUrl: optionalImageUrlSchema,
  order: z.number().int().min(0).max(10).optional(),
})

export const meetingUpsertSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2, "Slug must be at least 2 characters")
      .max(80)
      .transform(slugifyMeeting)
      .refine((s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s), "Slug must use lowercase letters, numbers, and hyphens"),
    theme: z.string().trim().min(3, "Meeting theme is required").max(220),
    seriesName: z.string().trim().min(2, "Series name is required").max(140),
    startsAt: z.string().datetime({ offset: true, message: "Valid date & time is required" }),
    platform: z.string().trim().min(2, "Platform is required").max(80),
    meetingUrl: safeHttpUrlSchema,
    posterMode: z.enum(["GENERATED", "UPLOADED"]).default("GENERATED"),
    posterUrl: optionalImageUrlSchema,
    footerSocial: z.string().trim().max(120).optional().nullable(),
    footerPhone: z.string().trim().max(60).optional().nullable(),
    footerEmail: z
      .string()
      .trim()
      .max(120)
      .optional()
      .nullable()
      .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Invalid footer email"),
    status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).default("DRAFT"),
    speakers: z
      .array(speakerInputSchema)
      .min(MIN_SPEAKERS, `Add at least ${MIN_SPEAKERS} speaker`)
      .max(MAX_SPEAKERS, `Maximum ${MAX_SPEAKERS} speakers allowed`),
  })
  .refine(
    (data) => data.posterMode !== "UPLOADED" || Boolean(data.posterUrl),
    {
      message: "Please upload a poster image when using Uploaded Poster mode",
      path: ["posterUrl"],
    }
  )

export const publicRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter your full name").max(120),
  address: z.string().trim().min(2, "Please enter your address or city").max(200),
  phone: z
    .string()
    .trim()
    .min(7, "Please enter a valid phone number")
    .max(30)
    .refine((v) => /^[+0-9()\-\s]+$/.test(v), "Phone number contains invalid characters"),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address").max(160),
  joinIntent: z.enum(["now", "later"]).default("now"),
})
