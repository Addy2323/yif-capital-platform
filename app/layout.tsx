import React, { Suspense } from "react"
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { SweetAlertProvider } from '@/components/ui/sweet-alert'
import { Toaster } from '@/components/ui/sonner'
import { AdminDataProvider } from '@/lib/admin-data-context'
import { AuthProvider } from '@/lib/auth-context'
import { PhonePromptGate } from '@/components/phone-prompt-gate'
import { PwaInstallProvider } from '@/components/pwa-install-provider'
import { PostLoginInstallPrompt } from '@/components/PostLoginInstallPrompt'
import { PortfolioInsightPopup } from '@/components/insights/PortfolioInsightPopup'
import { ThemeProvider } from '@/components/theme-provider'
import { AppUpdateProvider } from '@/components/AppUpdateBanner'
import { NavigationProgress } from '@/components/NavigationProgress'
import { StartupLoader } from '@/components/startup-loader'
import { HolidayDecorations } from '@/components/holiday/HolidayDecorations'
import './globals.css'

const _inter = Inter({ subsets: ["latin"] });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://yifcapital.co.tz"

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "YIF Capital | Tanzania Digital Investment & Fund Analytics Platform",
    template: "%s | YIF Capital",
  },
  description:
    "YIF Capital is Tanzania's trusted digital investment platform. Access real-time fund NAV, mutual fund analytics, DSE stocks, and passive income tools. Regulated, secure, and built for Tanzanian investors.",
  keywords: [
    "investment Tanzania",
    "mutual funds Tanzania",
    "DSE stocks",
    "fund NAV",
    "passive income Tanzania",
    "capital markets Tanzania",
    "yif capital",
  ],
  generator: "YIF Capital",
  authors: [{ name: "YIF Capital", url: SITE_URL }],
  creator: "YIF Capital",
  publisher: "YIF Capital",
  formatDetection: { email: false, address: false, telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "en_TZ",
    url: SITE_URL,
    siteName: "YIF Capital",
    title: "YIF Capital | Tanzania Digital Investment & Fund Analytics Platform",
    description:
      "Tanzania's trusted digital investment platform. Real-time fund NAV, mutual fund analytics, DSE stocks, and passive income tools for Tanzanian investors.",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "YIF Capital Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "YIF Capital | Tanzania Digital Investment Platform",
    description: "Real-time fund analytics, DSE stocks & passive income tools for Tanzanian investors.",
    images: ["/logo.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  verification: {
    google: "6422a9cd98c76333",
  },
  category: "finance",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "YIF Capital",
  },
}

export const viewport: Viewport = {
  themeColor: '#0A1F44',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "YIF Capital",
    url: SITE_URL,
    logo: `${SITE_URL}/icons/icon-512.png`,
    description:
      "Tanzania's digital investment and fund analytics platform. Real-time NAV, mutual funds, DSE stocks, and passive income tools.",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Ohio Street",
      addressLocality: "Dar es Salaam",
      addressCountry: "TZ",
    },
    contactPoint: {
      "@type": "ContactPoint",
      email: "info@yifcapital.co.tz",
      contactType: "customer service",
      areaServed: "TZ",
      availableLanguage: "English, Swahili",
    },
    sameAs: [
      "https://twitter.com/yifcapital",
      "https://www.facebook.com/yifcapital",
      "https://www.instagram.com/yif_capital/",
      "https://www.linkedin.com/company/yif-capital",
    ],
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <Suspense fallback={null}><StartupLoader /></Suspense>
        <Suspense fallback={null}><NavigationProgress /></Suspense>
        <AuthProvider>
          <PwaInstallProvider>
            <PhonePromptGate />
            <PostLoginInstallPrompt />
            <Suspense><PortfolioInsightPopup /></Suspense>
            <AdminDataProvider>
              <SweetAlertProvider>
                <AppUpdateProvider>
                  <HolidayDecorations />
                  {children}
                </AppUpdateProvider>
                <Toaster
                  position="top-right"
                  toastOptions={{
                    style: {
                      background: 'var(--card)',
                      color: 'var(--card-foreground)',
                      border: '1px solid var(--border)',
                    },
                  }}
                />
              </SweetAlertProvider>
            </AdminDataProvider>
          </PwaInstallProvider>
        </AuthProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  )
}
