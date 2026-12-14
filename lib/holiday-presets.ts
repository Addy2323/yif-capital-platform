export type HolidayKey =
  | "christmas"
  | "new_year"
  | "eid"
  | "valentines"
  | "easter"
  | "custom"

export type DecorationStyle = "subtle" | "classic" | "festive"

export interface HolidayColorScheme {
  primary: string
  accent: string
  text: string
  badgeBg: string
}

export interface HolidayDecorationSettings {
  treeIcon: boolean
  snowflakes: boolean
  lights: boolean
  giftIcons: boolean
  stars: boolean
  festiveIllustrations: boolean
  ribbons: boolean
  backgroundAccents: boolean
  customIllustration: boolean
}

export interface HolidayPlacementSettings {
  homepage: boolean
  dashboard: boolean
  authPages: boolean
  otherCustomerPages: boolean
  showBanner: boolean
  showWishPopup: boolean
  showFloatingDecorations: boolean
  showHeaderGreeting: boolean
  showIcons: boolean
  showBackgroundAccents: boolean
}

export interface HolidayPresetDefinition {
  presetKey: string
  holidayKey: HolidayKey
  name: string
  description: string
  title: string
  greetingMessage: string
  decorationStyle: DecorationStyle
  bannerStyleLabel: string
  colorScheme: HolidayColorScheme
  decorations: HolidayDecorationSettings
  placement: HolidayPlacementSettings
}

export const DEFAULT_HOLIDAY_PLACEMENT: HolidayPlacementSettings = {
  homepage: true,
  dashboard: true,
  authPages: true,
  otherCustomerPages: true,
  showBanner: true,
  showWishPopup: true,
  showFloatingDecorations: true,
  showHeaderGreeting: true,
  showIcons: true,
  showBackgroundAccents: true,
}

export const DEFAULT_HOLIDAY_DECORATIONS: HolidayDecorationSettings = {
  treeIcon: true,
  snowflakes: true,
  lights: false,
  giftIcons: true,
  stars: true,
  festiveIllustrations: true,
  ribbons: false,
  backgroundAccents: true,
  customIllustration: false,
}

export const HOLIDAY_PRESETS: HolidayPresetDefinition[] = [
  {
    presetKey: "yif_christmas_gold",
    holidayKey: "christmas",
    name: "Christmas — YIF Navy & Gold",
    description:
      "Refined navy and gold festive greeting with subtle snowflakes, evergreen tree, and gift accents.",
    title: "Merry Christmas from YIF Capital!",
    greetingMessage:
      "Wishing you joy, peace, prosperity and a wonderful festive season. Thank you for being part of the YIF community.",
    decorationStyle: "classic",
    bannerStyleLabel: "Navy & Gold Festive Ribbon",
    colorScheme: {
      primary: "#0A1F44",
      accent: "#D4A017",
      text: "#FFFFFF",
      badgeBg: "rgba(212, 160, 23, 0.16)",
    },
    decorations: {
      treeIcon: true,
      snowflakes: true,
      lights: true,
      giftIcons: true,
      stars: true,
      festiveIllustrations: true,
      ribbons: true,
      backgroundAccents: true,
      customIllustration: false,
    },
    placement: { ...DEFAULT_HOLIDAY_PLACEMENT },
  },
  {
    presetKey: "yif_new_year_prosperity",
    holidayKey: "new_year",
    name: "New Year — Golden Prosperity",
    description:
      "Clean celebratory New Year banner with golden stars, ribbons, and warm investor wishes.",
    title: "Happy New Year from YIF Capital!",
    greetingMessage:
      "Here's to smart investing, steady growth, and financial milestones in the year ahead.",
    decorationStyle: "classic",
    bannerStyleLabel: "Golden Starlight Accent",
    colorScheme: {
      primary: "#0A1F44",
      accent: "#D4A017",
      text: "#FFFFFF",
      badgeBg: "rgba(212, 160, 23, 0.18)",
    },
    decorations: {
      treeIcon: false,
      snowflakes: false,
      lights: true,
      giftIcons: false,
      stars: true,
      festiveIllustrations: true,
      ribbons: true,
      backgroundAccents: true,
      customIllustration: false,
    },
    placement: { ...DEFAULT_HOLIDAY_PLACEMENT },
  },
  {
    presetKey: "yif_eid_mubarak",
    holidayKey: "eid",
    name: "Eid Mubarak — Crescent & Gold",
    description:
      "Graceful Eid greeting featuring golden crescent & star motifs harmonized with YIF Navy.",
    title: "Eid Mubarak from YIF Capital!",
    greetingMessage:
      "Wishing you and your loved ones peace, blessings, and continued prosperity this Eid.",
    decorationStyle: "subtle",
    bannerStyleLabel: "Crescent & Gold Horizon",
    colorScheme: {
      primary: "#0A1F44",
      accent: "#D4A017",
      text: "#FFFFFF",
      badgeBg: "rgba(212, 160, 23, 0.15)",
    },
    decorations: {
      treeIcon: false,
      snowflakes: false,
      lights: false,
      giftIcons: true,
      stars: true,
      festiveIllustrations: true,
      ribbons: true,
      backgroundAccents: true,
      customIllustration: false,
    },
    placement: { ...DEFAULT_HOLIDAY_PLACEMENT },
  },
  {
    presetKey: "yif_valentines_elegance",
    holidayKey: "valentines",
    name: "Valentine's Day — Warm Gold",
    description:
      "Restrained seasonal appreciation theme celebrating our investor community.",
    title: "Warm Wishes from YIF Capital!",
    greetingMessage:
      "Thank you for trusting YIF Capital as your partner in building long-term financial wellbeing.",
    decorationStyle: "subtle",
    bannerStyleLabel: "Soft Navy & Champagne Gold",
    colorScheme: {
      primary: "#0A1F44",
      accent: "#E5B842",
      text: "#FFFFFF",
      badgeBg: "rgba(229, 184, 66, 0.16)",
    },
    decorations: {
      treeIcon: false,
      snowflakes: false,
      lights: false,
      giftIcons: true,
      stars: true,
      festiveIllustrations: true,
      ribbons: true,
      backgroundAccents: true,
      customIllustration: false,
    },
    placement: { ...DEFAULT_HOLIDAY_PLACEMENT },
  },
  {
    presetKey: "yif_easter_renewal",
    holidayKey: "easter",
    name: "Easter — Peace & Renewal",
    description:
      "Clean seasonal greeting with subtle floral/star accents and YIF Capital branding.",
    title: "Happy Easter from YIF Capital!",
    greetingMessage:
      "Wishing you a joyful Easter weekend filled with peace, hope, and renewed purpose.",
    decorationStyle: "subtle",
    bannerStyleLabel: "Spring Navy & Gold",
    colorScheme: {
      primary: "#0A1F44",
      accent: "#D4A017",
      text: "#FFFFFF",
      badgeBg: "rgba(212, 160, 23, 0.15)",
    },
    decorations: {
      treeIcon: false,
      snowflakes: false,
      lights: false,
      giftIcons: true,
      stars: true,
      festiveIllustrations: true,
      ribbons: false,
      backgroundAccents: true,
      customIllustration: false,
    },
    placement: { ...DEFAULT_HOLIDAY_PLACEMENT },
  },
]

export function getPresetByKey(presetKey: string | null | undefined): HolidayPresetDefinition {
  return (
    HOLIDAY_PRESETS.find((p) => p.presetKey === presetKey) || HOLIDAY_PRESETS[0]
  )
}

export interface PublicHolidayThemePayload {
  id: string
  name: string
  holidayKey: HolidayKey | string
  presetKey: string | null
  title: string
  greetingMessage: string
  decorationStyle: DecorationStyle | string
  colorScheme: HolidayColorScheme
  decorations: HolidayDecorationSettings
  placement: HolidayPlacementSettings
  desktopBannerUrl: string | null
  mobileBannerUrl: string | null
  bannerAltText: string | null
  usePresetBanner: boolean
  timezone: string
  startAt: string | null
  endAt: string | null
}
