"use client"

import { useEffect, useMemo, useState } from "react"
import {
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  Palette,
  Plus,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import {
  DEFAULT_HOLIDAY_DECORATIONS,
  DEFAULT_HOLIDAY_PLACEMENT,
  HOLIDAY_PRESETS,
  type DecorationStyle,
  type HolidayColorScheme,
  type HolidayDecorationSettings,
  type HolidayKey,
  type HolidayPlacementSettings,
  type HolidayPresetDefinition,
  type PublicHolidayThemePayload,
} from "@/lib/holiday-presets"
import {
  HolidayBannerView,
  HolidayWishesPopupView,
} from "@/components/holiday/HolidayDecorations"

interface SavedThemeRecord {
  id: string
  name: string
  holidayKey: string
  presetKey: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
  title: string
  greetingMessage: string
  decorationStyle: string
  colorScheme: HolidayColorScheme
  decorations: HolidayDecorationSettings
  placement: HolidayPlacementSettings
  desktopBannerUrl: string | null
  mobileBannerUrl: string | null
  bannerAltText: string | null
  usePresetBanner: boolean
  autoActivate: boolean
  startAt: string | null
  endAt: string | null
  timezone: string
  updatedAt: string
}

interface GlobalConfigRecord {
  id: string
  isEnabled: boolean
  activeThemeId: string | null
  defaultTimezone: string
}

interface AuditLogRecord {
  id: string
  action: string
  summary: string
  createdAt: string
}

interface EditorFormState {
  id: string | null
  name: string
  holidayKey: HolidayKey
  presetKey: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
  title: string
  greetingMessage: string
  decorationStyle: DecorationStyle
  colorScheme: HolidayColorScheme
  decorations: HolidayDecorationSettings
  placement: HolidayPlacementSettings
  desktopBannerUrl: string | null
  mobileBannerUrl: string | null
  bannerAltText: string
  usePresetBanner: boolean
  autoActivate: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  timezone: string
}

const HOLIDAY_OPTIONS: { value: HolidayKey; label: string }[] = [
  { value: "christmas", label: "Christmas" },
  { value: "new_year", label: "New Year" },
  { value: "eid", label: "Eid Celebrations" },
  { value: "valentines", label: "Valentine's Day" },
  { value: "easter", label: "Easter" },
  { value: "custom", label: "Custom Celebration" },
]

const TIMEZONE_OPTIONS = [
  "Africa/Dar_es_Salaam",
  "Africa/Nairobi",
  "UTC",
]

function isoToLocalDateAndTime(iso: string | null, tz: string): { date: string; time: string } {
  if (!iso) return { date: "", time: "" }
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return { date: "", time: "" }
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz || "Africa/Dar_es_Salaam",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d)
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
    return {
      date: `${map.year}-${map.month}-${map.day}`,
      time: `${map.hour === "24" ? "00" : map.hour}:${map.minute}`,
    }
  } catch {
    return { date: "", time: "" }
  }
}

function createFormFromPreset(preset: HolidayPresetDefinition, timezone = "Africa/Dar_es_Salaam"): EditorFormState {
  return {
    id: null,
    name: preset.name,
    holidayKey: preset.holidayKey,
    presetKey: preset.presetKey,
    status: "DRAFT",
    title: preset.title,
    greetingMessage: preset.greetingMessage,
    decorationStyle: preset.decorationStyle,
    colorScheme: { ...preset.colorScheme },
    decorations: { ...preset.decorations },
    placement: { ...preset.placement },
    desktopBannerUrl: null,
    mobileBannerUrl: null,
    bannerAltText: preset.title,
    usePresetBanner: true,
    autoActivate: false,
    startDate: "",
    startTime: "00:00",
    endDate: "",
    endTime: "23:59",
    timezone,
  }
}

function createFormFromSavedTheme(theme: SavedThemeRecord): EditorFormState {
  const start = isoToLocalDateAndTime(theme.startAt, theme.timezone)
  const end = isoToLocalDateAndTime(theme.endAt, theme.timezone)
  return {
    id: theme.id,
    name: theme.name,
    holidayKey: (theme.holidayKey as HolidayKey) || "custom",
    presetKey: theme.presetKey,
    status: theme.status,
    title: theme.title,
    greetingMessage: theme.greetingMessage,
    decorationStyle: (theme.decorationStyle as DecorationStyle) || "classic",
    colorScheme: theme.colorScheme,
    decorations: { ...DEFAULT_HOLIDAY_DECORATIONS, ...theme.decorations },
    placement: { ...DEFAULT_HOLIDAY_PLACEMENT, ...theme.placement },
    desktopBannerUrl: theme.desktopBannerUrl,
    mobileBannerUrl: theme.mobileBannerUrl,
    bannerAltText: theme.bannerAltText || theme.title,
    usePresetBanner: theme.usePresetBanner,
    autoActivate: theme.autoActivate,
    startDate: start.date,
    startTime: start.time || "00:00",
    endDate: end.date,
    endTime: end.time || "23:59",
    timezone: theme.timezone || "Africa/Dar_es_Salaam",
  }
}

export default function AdminHolidayManagerPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [togglingGlobal, setTogglingGlobal] = useState(false)
  const [uploadingVariant, setUploadingVariant] = useState<"desktop" | "mobile" | null>(null)

  const [globalConfig, setGlobalConfig] = useState<GlobalConfigRecord | null>(null)
  const [themes, setThemes] = useState<SavedThemeRecord[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([])
  const [currentlyLiveThemeId, setCurrentlyLiveThemeId] = useState<string | null>(null)

  const [form, setForm] = useState<EditorFormState>(() =>
    createFormFromPreset(HOLIDAY_PRESETS[0])
  )
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop")
  const [previewMode, setPreviewMode] = useState<"popup" | "banner">("popup")

  const loadAll = async (selectFirst = false) => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/holiday-themes")
      if (!res.ok) throw new Error("Failed to load holiday configurations")
      const data = await res.json()
      setGlobalConfig(data.globalConfig)
      setThemes(data.themes || [])
      setAuditLogs(data.auditLogs || [])
      setCurrentlyLiveThemeId(data.currentlyLiveThemeId || null)

      if (selectFirst && Array.isArray(data.themes) && data.themes.length > 0) {
        const active =
          data.themes.find((t: SavedThemeRecord) => t.id === data.globalConfig?.activeThemeId) ||
          data.themes[0]
        setForm(createFormFromSavedTheme(active))
      }
    } catch (err) {
      console.error(err)
      toast.error("Failed to load Holiday & Seasonal Manager")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll(true)
  }, [])

  const previewThemePayload: PublicHolidayThemePayload = useMemo(
    () => ({
      id: form.id || "preview",
      name: form.name,
      holidayKey: form.holidayKey,
      presetKey: form.presetKey,
      title: form.title || "Seasonal Greetings from YIF Capital",
      greetingMessage: form.greetingMessage || "",
      decorationStyle: form.decorationStyle,
      colorScheme: form.colorScheme,
      decorations: form.decorations,
      placement: form.placement,
      desktopBannerUrl: form.desktopBannerUrl,
      mobileBannerUrl: form.mobileBannerUrl,
      bannerAltText: form.bannerAltText || form.title,
      usePresetBanner: form.usePresetBanner,
      timezone: form.timezone,
      startAt: null,
      endAt: null,
    }),
    [form]
  )

  const handleGlobalToggle = async (checked: boolean) => {
    setTogglingGlobal(true)
    try {
      const res = await fetch("/api/admin/holiday-themes/global", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: checked }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Failed to update global switch")
      }
      const data = await res.json()
      setGlobalConfig(data.globalConfig)
      toast.success(
        checked
          ? "Holiday & Seasonal decorations enabled globally."
          : "Holiday & Seasonal decorations disabled globally."
      )
      await loadAll(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update global setting")
    } finally {
      setTogglingGlobal(false)
    }
  }

  const handleSaveTheme = async (targetStatus: "DRAFT" | "PUBLISHED") => {
    if (!form.name.trim() || !form.title.trim() || !form.greetingMessage.trim()) {
      toast.error("Please fill in Theme Name, Holiday Title, and Greeting Message.")
      return
    }

    setSaving(true)
    try {
      const payload = {
        name: form.name,
        holidayKey: form.holidayKey,
        presetKey: form.presetKey,
        status: targetStatus,
        title: form.title,
        greetingMessage: form.greetingMessage,
        decorationStyle: form.decorationStyle,
        colorScheme: form.colorScheme,
        decorations: form.decorations,
        placement: form.placement,
        desktopBannerUrl: form.desktopBannerUrl,
        mobileBannerUrl: form.mobileBannerUrl,
        bannerAltText: form.bannerAltText,
        usePresetBanner: form.usePresetBanner,
        autoActivate: form.autoActivate,
        startDate: form.startDate || null,
        startTime: form.startTime || "00:00",
        endDate: form.endDate || null,
        endTime: form.endTime || "23:59",
        timezone: form.timezone,
      }

      const url = form.id
        ? `/api/admin/holiday-themes/${form.id}`
        : "/api/admin/holiday-themes"
      const method = form.id ? "PATCH" : "POST"

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Failed to save theme")
      }

      const data = await res.json()
      setForm(createFormFromSavedTheme(data.theme))

      toast.success(
        targetStatus === "PUBLISHED"
          ? "Theme published! Enable the global switch above to display it live."
          : "Draft saved without affecting the live platform."
      )
      await loadAll(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed")
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteTheme = async (themeId: string) => {
    try {
      const res = await fetch(`/api/admin/holiday-themes/${themeId}`, {
        method: "DELETE",
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Failed to delete theme")
      }
      toast.success("Theme deleted")
      if (form.id === themeId) {
        setForm(createFormFromPreset(HOLIDAY_PRESETS[0], globalConfig?.defaultTimezone))
      }
      await loadAll(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed")
    }
  }

  const handleBannerUpload = async (
    file: File | undefined,
    variant: "desktop" | "mobile"
  ) => {
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPG, PNG, and WebP images are supported.")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image file must be 5 MB or smaller.")
      return
    }

    setUploadingVariant(variant)
    try {
      const fd = new FormData()
      fd.append("file", file)
      fd.append("variant", variant)

      const res = await fetch("/api/admin/holiday-themes/upload", {
        method: "POST",
        body: fd,
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Upload failed")
      }
      const data = await res.json()
      setForm((prev) => ({
        ...prev,
        usePresetBanner: false,
        ...(variant === "desktop"
          ? { desktopBannerUrl: data.url }
          : { mobileBannerUrl: data.url }),
      }))
      toast.success(`${variant === "desktop" ? "Desktop" : "Mobile"} banner uploaded and optimized.`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Banner upload failed")
    } finally {
      setUploadingVariant(null)
    }
  }

  if (loading) {
    return (
      <div className="flex h-72 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-gold" />
      </div>
    )
  }

  return (
    <div className="space-y-6 text-white">
      {/* Page Header + Global Switch */}
      <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-slate-800/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-gold" />
            <h1 className="text-2xl font-bold tracking-tight">Holiday &amp; Seasonal Manager</h1>
          </div>
          <p className="text-sm text-white/60 mt-1">
            Configure, preview, schedule, and publish seasonal decorations across YIF Capital.
          </p>
        </div>

        <div className="flex items-center gap-4 rounded-lg border border-white/10 bg-slate-900/70 px-4 py-3">
          <div>
            <p className="text-sm font-semibold">
              Global Seasonal Decorations
            </p>
            <p className="text-xs text-white/50">
              {globalConfig?.isEnabled
                ? currentlyLiveThemeId
                  ? "Live on customer pages"
                  : "Enabled (waiting for published/in-schedule theme)"
                : "Disabled globally"}
            </p>
          </div>
          <Switch
            checked={Boolean(globalConfig?.isEnabled)}
            disabled={togglingGlobal}
            onCheckedChange={(v) => void handleGlobalToggle(v)}
            aria-label="Enable seasonal decorations globally"
          />
        </div>
      </div>

      {/* Preset Library + Saved Themes Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Saved Themes & Presets */}
        <div className="space-y-6 lg:col-span-4">
          {/* Saved Themes */}
          <Card className="border-white/10 bg-slate-800/60 text-white">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Saved Themes</CardTitle>
                <CardDescription className="text-white/50 text-xs">
                  Select a theme to edit or publish
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setForm(
                    createFormFromPreset(
                      HOLIDAY_PRESETS[0],
                      globalConfig?.defaultTimezone || "Africa/Dar_es_Salaam"
                    )
                  )
                }
                className="border-gold/40 bg-transparent text-gold hover:bg-gold/10 h-8 text-xs"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> New
              </Button>
            </CardHeader>
            <CardContent className="space-y-2 max-h-72 overflow-y-auto">
              {themes.length === 0 ? (
                <p className="text-xs text-white/40 py-4 text-center">
                  No saved themes yet. Pick a preset below to get started.
                </p>
              ) : (
                themes.map((t) => {
                  const isSelected = form.id === t.id
                  const isLive = currentlyLiveThemeId === t.id && globalConfig?.isEnabled
                  return (
                    <div
                      key={t.id}
                      onClick={() => setForm(createFormFromSavedTheme(t))}
                      className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? "border-gold bg-gold/10"
                          : "border-white/10 bg-slate-900/50 hover:bg-white/5"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{t.name}</p>
                          <p className="truncate text-xs text-white/50">{t.title}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge
                            className={
                              isLive
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30 text-[10px]"
                                : t.status === "PUBLISHED"
                                  ? "bg-blue-500/20 text-blue-300 border-blue-500/30 text-[10px]"
                                  : "bg-amber-500/20 text-amber-300 border-amber-500/30 text-[10px]"
                            }
                          >
                            {isLive ? "LIVE" : t.status}
                          </Badge>
                          <button
                            type="button"
                            aria-label={`Delete ${t.name}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeleteTheme(t.id)
                            }}
                            className="rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </CardContent>
          </Card>

          {/* Preset Holiday Themes */}
          <Card className="border-white/10 bg-slate-800/60 text-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Palette className="h-4 w-4 text-gold" />
                Preset Holiday Themes
              </CardTitle>
              <CardDescription className="text-white/50 text-xs">
                Load a YIF-branded preset and customize it before publishing
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {HOLIDAY_PRESETS.map((preset) => (
                <div
                  key={preset.presetKey}
                  className="rounded-lg border border-white/10 bg-slate-900/50 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{preset.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setForm((prev) => ({
                          ...createFormFromPreset(
                            preset,
                            globalConfig?.defaultTimezone || prev.timezone
                          ),
                          id: prev.id,
                        }))
                        toast.message(`Loaded preset: ${preset.name}`)
                      }}
                      className="h-7 px-2.5 text-xs text-gold hover:bg-gold/10 hover:text-gold"
                    >
                      Use Preset
                    </Button>
                  </div>
                  <p className="text-[11px] text-white/50 leading-relaxed">
                    {preset.description}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right Main Editor + Live Preview */}
        <div className="space-y-6 lg:col-span-8">
          {/* Live Preview Card */}
          <Card className="border-white/10 bg-slate-800/60 text-white overflow-hidden">
            <CardHeader className="pb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-white/10">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Eye className="h-4 w-4 text-gold" />
                  Live Customer Preview
                </CardTitle>
                <CardDescription className="text-white/50 text-xs">
                  Preview desktop and mobile appearance before saving or publishing
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1 border border-white/10">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPreviewMode("popup")}
                    className={`h-7 px-2.5 text-xs ${
                      previewMode === "popup" ? "bg-gold text-navy font-semibold" : "text-white/70"
                    }`}
                  >
                    Wishes Pop-up
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPreviewMode("banner")}
                    className={`h-7 px-2.5 text-xs ${
                      previewMode === "banner" ? "bg-gold text-navy font-semibold" : "text-white/70"
                    }`}
                  >
                    Top Banner
                  </Button>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1 border border-white/10">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPreviewDevice("desktop")}
                    className={`h-7 px-2.5 text-xs ${
                      previewDevice === "desktop" ? "bg-gold text-navy font-semibold" : "text-white/70"
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5 mr-1" /> Desktop
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPreviewDevice("mobile")}
                    className={`h-7 px-2.5 text-xs ${
                      previewDevice === "mobile" ? "bg-gold text-navy font-semibold" : "text-white/70"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5 mr-1" /> Mobile
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 bg-[#060E1C]">
              <div
                className={`mx-auto overflow-hidden rounded-xl border border-white/15 shadow-lg transition-all ${
                  previewDevice === "mobile" ? "max-w-[375px]" : "w-full"
                }`}
              >
                {previewMode === "popup" ? (
                  <HolidayWishesPopupView theme={previewThemePayload} isPreview />
                ) : (
                  <>
                    <HolidayBannerView theme={previewThemePayload} previewViewport={previewDevice} />
                    <div className="bg-[#0A1F44] px-4 py-2.5 border-t border-white/10 flex items-center justify-between text-xs text-white/70">
                      <span className="font-bold text-white">YIF Capital</span>
                      <span className="text-white/50">Navigation Bar (always unobstructed)</span>
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* A. Holiday Configuration */}
          <Card className="border-white/10 bg-slate-800/60 text-white">
            <CardHeader>
              <CardTitle className="text-base">A. Holiday Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-white/70">Active Holiday</Label>
                  <Select
                    value={form.holidayKey}
                    onValueChange={(v) =>
                      setForm((prev) => ({ ...prev, holidayKey: v as HolidayKey }))
                    }
                  >
                    <SelectTrigger className="bg-slate-900 border-white/10 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-white/10 text-white">
                      {HOLIDAY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-white/70">Theme Name (Internal)</Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g. Christmas 2026"
                    className="bg-slate-900 border-white/10 text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-white/70">Decoration Style</Label>
                  <Select
                    value={form.decorationStyle}
                    onValueChange={(v) =>
                      setForm((prev) => ({ ...prev, decorationStyle: v as DecorationStyle }))
                    }
                  >
                    <SelectTrigger className="bg-slate-900 border-white/10 text-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-white/10 text-white">
                      <SelectItem value="subtle">Subtle (Minimalist)</SelectItem>
                      <SelectItem value="classic">Classic (Balanced YIF)</SelectItem>
                      <SelectItem value="festive">Festive (Full Accents)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-white/70">Holiday Title (Customer Greeting Heading)</Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Merry Christmas from YIF Capital!"
                  className="bg-slate-900 border-white/10 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-white/70">Greeting Message</Label>
                <Textarea
                  value={form.greetingMessage}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, greetingMessage: e.target.value }))
                  }
                  rows={2}
                  className="bg-slate-900 border-white/10 text-white"
                />
              </div>
            </CardContent>
          </Card>

          {/* B. Visual Decoration Settings */}
          <Card className="border-white/10 bg-slate-800/60 text-white">
            <CardHeader>
              <CardTitle className="text-base">B. Visual Decoration Elements</CardTitle>
              <CardDescription className="text-white/50 text-xs">
                Toggle individual elements on or off without disabling the entire theme
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              {[
                { key: "treeIcon" as const, label: "Christmas Tree Icon" },
                { key: "snowflakes" as const, label: "Snowflakes" },
                { key: "lights" as const, label: "Holiday Lights" },
                { key: "giftIcons" as const, label: "Gift Icons" },
                { key: "stars" as const, label: "Decorative Stars" },
                { key: "festiveIllustrations" as const, label: "Festive Illustrations" },
                { key: "ribbons" as const, label: "Holiday Ribbons" },
                { key: "backgroundAccents" as const, label: "Background Accents" },
                { key: "customIllustration" as const, label: "Custom Illustration" },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2.5"
                >
                  <span className="text-xs font-medium">{item.label}</span>
                  <Switch
                    checked={form.decorations[item.key]}
                    onCheckedChange={(checked) =>
                      setForm((prev) => ({
                        ...prev,
                        decorations: { ...prev.decorations, [item.key]: checked },
                      }))
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* C. Custom Banner Upload */}
          <Card className="border-white/10 bg-slate-800/60 text-white">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-gold" />
                  C. Custom Holiday Banner
                </CardTitle>
                <CardDescription className="text-white/50 text-xs">
                  Upload JPG, PNG, or WebP (max 5 MB, auto-compressed) or use the built-in YIF preset banner
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-white/70">Use Preset Banner</span>
                <Switch
                  checked={form.usePresetBanner}
                  onCheckedChange={(v) => setForm((prev) => ({ ...prev, usePresetBanner: v }))}
                />
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {(["desktop", "mobile"] as const).map((variant) => {
                const url =
                  variant === "desktop" ? form.desktopBannerUrl : form.mobileBannerUrl
                const inputId = `holiday-banner-${variant}`
                return (
                  <div
                    key={variant}
                    className="rounded-lg border border-dashed border-white/15 bg-slate-900/50 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-white/70">
                        {variant === "desktop" ? "Desktop Banner (1600×420)" : "Mobile Banner (840×360)"}
                      </span>
                      {url && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              ...(variant === "desktop"
                                ? { desktopBannerUrl: null }
                                : { mobileBannerUrl: null }),
                            }))
                          }
                          className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1"
                        >
                          <X className="h-3.5 w-3.5" /> Remove
                        </button>
                      )}
                    </div>

                    {url && (
                      <img
                        src={url}
                        alt={`${variant} holiday banner preview`}
                        className="h-24 w-full rounded-md object-cover border border-white/10"
                      />
                    )}

                    <input
                      id={inputId}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        void handleBannerUpload(file, variant)
                        e.target.value = ""
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingVariant === variant}
                      onClick={() => document.getElementById(inputId)?.click()}
                      className="w-full border-white/15 bg-transparent text-white hover:bg-white/10 text-xs"
                    >
                      {uploadingVariant === variant ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      {url ? `Replace ${variant} banner` : `Upload ${variant} banner`}
                    </Button>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          {/* D. Scheduling & E. Placement Controls */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="border-white/10 bg-slate-800/60 text-white">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-gold" />
                  D. Scheduling &amp; Expiration
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2.5">
                  <div>
                    <p className="text-xs font-medium">Automatic Activation &amp; Expiration</p>
                    <p className="text-[11px] text-white/50">
                      Only active between start and end timestamps
                    </p>
                  </div>
                  <Switch
                    checked={form.autoActivate}
                    onCheckedChange={(v) => setForm((prev) => ({ ...prev, autoActivate: v }))}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs text-white/70">Start Date</Label>
                    <Input
                      type="date"
                      value={form.startDate}
                      onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
                      className="bg-slate-900 border-white/10 text-white text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-white/70">Start Time</Label>
                    <Input
                      type="time"
                      value={form.startTime}
                      onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
                      className="bg-slate-900 border-white/10 text-white text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-white/70">End Date</Label>
                    <Input
                      type="date"
                      value={form.endDate}
                      onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                      className="bg-slate-900 border-white/10 text-white text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-white/70">End Time</Label>
                    <Input
                      type="time"
                      value={form.endTime}
                      onChange={(e) => setForm((prev) => ({ ...prev, endTime: e.target.value }))}
                      className="bg-slate-900 border-white/10 text-white text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-white/70">Timezone</Label>
                  <Select
                    value={form.timezone}
                    onValueChange={(v) => setForm((prev) => ({ ...prev, timezone: v }))}
                  >
                    <SelectTrigger className="bg-slate-900 border-white/10 text-white text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-white/10 text-white">
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <SelectItem key={tz} value={tz}>
                          {tz}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-slate-800/60 text-white">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Layers className="h-4 w-4 text-gold" />
                  E. Placement &amp; Visibility
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  { key: "homepage" as const, label: "Public Homepage (/)" },
                  { key: "dashboard" as const, label: "Customer Dashboard & Markets" },
                  { key: "authPages" as const, label: "Login & Registration Pages" },
                  { key: "otherCustomerPages" as const, label: "Other Customer Pages (Courses, Experts)" },
                  { key: "showWishPopup" as const, label: "Show Wishes Pop-up Modal" },
                  { key: "showBanner" as const, label: "Show Top Holiday Banner" },
                  { key: "showHeaderGreeting" as const, label: "Show Header Greeting" },
                  { key: "showFloatingDecorations" as const, label: "Show Falling Ice & Floating Accents" },
                  { key: "showIcons" as const, label: "Show Decorative Icons" },
                  { key: "showBackgroundAccents" as const, label: "Show Background Accents" },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/50 px-3 py-1.5"
                  >
                    <span className="text-xs">{item.label}</span>
                    <Switch
                      checked={form.placement[item.key]}
                      onCheckedChange={(checked) =>
                        setForm((prev) => ({
                          ...prev,
                          placement: { ...prev.placement, [item.key]: checked },
                        }))
                      }
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Save as Draft / Publish Actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl border border-white/10 bg-slate-800/70 p-4">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => void handleSaveTheme("DRAFT")}
              className="border-white/20 bg-transparent text-white hover:bg-white/10"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
              Save as Draft
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveTheme("PUBLISHED")}
              className="bg-gold text-navy font-semibold hover:bg-gold/90"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
              Publish Theme
            </Button>
          </div>

          {/* Recent Audit History */}
          {auditLogs.length > 0 && (
            <Card className="border-white/10 bg-slate-800/60 text-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Clock className="h-4 w-4 text-gold" />
                  Recent Holiday Configuration Audit Log
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                {auditLogs.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 border-b border-white/5 py-1.5 text-white/70"
                  >
                    <span className="truncate">
                      <CheckCircle2 className="inline h-3 w-3 text-gold mr-1.5" />
                      {log.summary}
                    </span>
                    <span className="shrink-0 text-white/40">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
