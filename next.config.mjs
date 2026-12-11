import fs from "fs"
import path from "path"
import { execSync } from "child_process"
import withPWAInit from "@ducanh2912/next-pwa"

function resolveBuildMetadata() {
  let pkgVersion = "0.1.0"
  try {
    const pkgRaw = fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    const pkg = JSON.parse(pkgRaw)
    if (typeof pkg.version === "string" && pkg.version.trim()) {
      pkgVersion = pkg.version.trim()
    }
  } catch {
    // Fallback to default version if package.json cannot be read
  }

  let gitShort = ""
  try {
    gitShort = execSync("git rev-parse --short HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim()
  } catch {
    // Git metadata may not be present in exported archive deployments
  }

  const builtAt = process.env.YIF_BUILD_TIMESTAMP || new Date().toISOString()
  const stampToken = Math.floor(new Date(builtAt).getTime() / 1000).toString(36)
  const buildId =
    process.env.YIF_BUILD_ID ||
    [pkgVersion, gitShort || "rel", stampToken].filter(Boolean).join("-")

  return {
    appName: "YIF Capital",
    version: pkgVersion,
    buildId,
    builtAt,
  }
}

const BUILD_META = resolveBuildMetadata()

function persistVersionArtifact(distDir = ".next") {
  try {
    const outDir = path.join(process.cwd(), distDir)
    fs.mkdirSync(outDir, { recursive: true })
    fs.writeFileSync(
      path.join(outDir, "yif-version.json"),
      JSON.stringify(BUILD_META, null, 2),
      "utf8"
    )
  } catch {
    // Non-fatal in read-only environments; /api/version falls back to .next/BUILD_ID & env
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_APP_NAME: BUILD_META.appName,
    NEXT_PUBLIC_APP_VERSION: BUILD_META.version,
    NEXT_PUBLIC_BUILD_ID: BUILD_META.buildId,
    NEXT_PUBLIC_BUILD_TIMESTAMP: BUILD_META.builtAt,
  },
  async generateBuildId() {
    persistVersionArtifact(".next")
    return BUILD_META.buildId
  },
  // Do not bundle node-cron (uses Node built-ins: path, child_process, etc.)
  serverExternalPackages: ["node-cron"],
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "framer-motion",
      "recharts",
      "date-fns",
    ],
  },
  // Serve runtime-uploaded files through the dynamic API route
  // so that /uploads/... URLs stored in the DB work in production
  async rewrites() {
    return [
      {
        source: "/uploads/:path*",
        destination: "/api/files/:path*",
      },
    ]
  },
  async headers() {
    return [
      {
        source: "/api/version",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
          },
          { key: "Pragma", value: "no-cache" },
          { key: "Expires", value: "0" },
          { key: "Surrogate-Control", value: "no-store" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.vercel-scripts.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; frame-src 'self' https:; connect-src 'self' https:;",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
        ],
      },
    ]
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      persistVersionArtifact(".next")
      const nodeBuiltins = ["path", "fs", "child_process", "events", "util", "os"]
      config.externals = config.externals || []
      config.externals.push(({ request }, callback) => {
        if (nodeBuiltins.includes(request)) {
          return callback(null, "commonjs " + request)
        }
        callback()
      })
    }
    return config
  },
}

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  scope: "/",
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  // Managed gracefully by AppUpdateProvider so reconnecting never abruptly drops user work
  reloadOnOnline: false,
  fallbacks: {
    document: "/offline",
  },
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    // Hold newly installed service workers in `waiting` until user clicks "Update Now" (posts SKIP_WAITING)
    skipWaiting: false,
    clientsClaim: true,
    cleanupOutdatedCaches: true,
    navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/_next\/data\//],
    runtimeCaching: [
      {
        urlPattern: ({ url }) => url.pathname.startsWith("/api"),
        handler: "NetworkOnly",
      },
    ],
  },
})

export default withPWA(nextConfig)
