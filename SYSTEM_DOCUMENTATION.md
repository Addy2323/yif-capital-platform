# YIF Capital Platform — System Documentation

> **Version**: 1.0 · **Last updated**: September 2026  
> **URL**: [yifcapital.co.tz](https://yifcapital.co.tz)  
> **Repository**: `Addy2323/yif-capital-platform`

---

## Table of Contents

1. [Platform Overview](#1-platform-overview)
2. [Technology Stack](#2-technology-stack)
3. [Architecture Overview](#3-architecture-overview)
4. [Authentication & User Management](#4-authentication--user-management)
5. [Fund Analytics Platform](#5-fund-analytics-platform)
6. [DSE Stock Market Module](#6-dse-stock-market-module)
7. [Portfolio Management](#7-portfolio-management)
8. [LMS & Expert Platform](#8-lms--expert-platform)
9. [Payment System](#9-payment-system)
10. [AI-Powered Portfolio Insights](#10-ai-powered-portfolio-insights)
11. [Communication Services](#11-communication-services)
12. [Data Pipeline & Scraping](#12-data-pipeline--scraping)
13. [API Routes Reference](#13-api-routes-reference)
14. [Database Schema Overview](#14-database-schema-overview)
15. [PWA & Offline Support](#15-pwa--offline-support)
16. [Security & Headers](#16-security--headers)
17. [Deployment & Infrastructure](#17-deployment--infrastructure)
18. [Environment Variables](#18-environment-variables)
19. [Directory Structure](#19-directory-structure)

---

## 1. Platform Overview

**YIF Capital** is Tanzania's digital investment and fund analytics platform. It provides Tanzanian retail and institutional investors with:

- **Real-time fund NAV tracking** for Tanzanian mutual funds (UTT AMIS, Zansec, WHI, Sanlam, iTrust, Orbit, TSL, Vertex, APEF)
- **DSE stock market data** — live stock prices, market indices, economic indicators
- **Portfolio management** — track stocks and fund positions with P&L
- **Learning Management System (LMS)** — investment education courses, quizzes, certificates
- **Expert consultation platform** — book sessions with investment experts
- **AI-powered investment insights** — Gemini-powered portfolio analysis
- **Investment readiness quiz** — assess investor knowledge levels
- **Mobile Money payments** — M-Pesa, Tigo Pesa, Airtel Money, Halopesa
- **PWA support** — installable on mobile devices with offline fallback

The platform operates in **TZS (Tanzanian Shilling)** and targets the East African market.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16 (App Router) |
| **Language** | TypeScript + React 19 |
| **Database** | PostgreSQL 14+ via Prisma ORM 6.x |
| **Styling** | Tailwind CSS 4.x |
| **UI Components** | Radix UI (20+ primitives), shadcn/ui patterns |
| **Charts** | Recharts |
| **Animations** | Framer Motion |
| **Auth** | JWT sessions (bcryptjs + jsonwebtoken) stored in DB |
| **OTP** | Beem Africa OTP API / Twilio (fallback) |
| **SMS** | Beem Africa / Twilio |
| **Email** | Nodemailer (SMTP) |
| **Payments** | Mobile Money (M-Pesa, Tigo Pesa, Airtel, Halopesa), Snippe |
| **AI** | Google Gemini (LLM content generation) |
| **Scraping** | Python 3.10+ with Selenium + Chrome (headless) |
| **Scheduling** | node-cron (in-app) + system cron (optional) |
| **PWA** | @ducanh2912/next-pwa (Workbox) |
| **Analytics** | Vercel Analytics |
| **Process Manager** | PM2 (production) |
| **Hosting** | VPS (Contabo) with Nginx reverse proxy + Let's Encrypt |

---

## 3. Architecture Overview

```
┌──────────────────────────────────────────────────────────┐
│                     CLIENT (Browser / PWA)                │
│  React 19 · Tailwind · Radix UI · Recharts · Framer      │
│  Service Worker (offline) · Install prompts               │
└────────────────────────┬─────────────────────────────────┘
                         │ HTTPS
┌────────────────────────▼─────────────────────────────────┐
│                    NEXT.JS 16 SERVER                      │
│                                                           │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐   │
│  │ App Router   │  │ API Routes   │  │ Cron Scheduler │   │
│  │ (34 pages)   │  │ (31 routes)  │  │ (node-cron)    │   │
│  └─────────────┘  └──────────────┘  └────────────────┘   │
│                                                           │
│  ┌─────────────────────────────────────────────────────┐  │
│  │                  SERVICE LAYER                       │  │
│  │  Auth · OTP · SMS · Email · Payments · AI Insights  │  │
│  │  Market Data · Portfolio Engine · Admin Services     │  │
│  └─────────────────────────────────────────────────────┘  │
│                         │                                 │
│  ┌─────────────────────▼─────────────────────────────┐   │
│  │              PRISMA ORM (40+ models)               │   │
│  └─────────────────────┬─────────────────────────────┘   │
└────────────────────────┼─────────────────────────────────┘
                         │
       ┌─────────────────▼──────────────────┐
       │         PostgreSQL 14+             │
       │  Users · Funds · Stocks · LMS     │
       │  Portfolios · Payments · OTPs     │
       └────────────────────────────────────┘

       ┌────────────────────────────────────┐
       │      FUND PIPELINE (Python)        │
       │  Selenium Scraper → POST to API    │
       │  Sources: UTT AMIS, iTrust, Orbit  │
       │  Zansec, TSL, Vertex, APEF,        │
       │  WHI, Sanlam                       │
       └────────────────────────────────────┘

       ┌────────────────────────────────────┐
       │       EXTERNAL SERVICES            │
       │  Beem Africa (SMS/OTP)             │
       │  Twilio (SMS fallback)             │
       │  Nodemailer (Email)                │
       │  Google Gemini (AI)                │
       │  Snippe (LMS Payments)             │
       │  DSE Website (Stock data)          │
       └────────────────────────────────────┘
```

### Request Flow

1. **Client** renders React pages using App Router and makes API calls to `/api/*`
2. **API routes** handle business logic, calling service modules in `lib/`
3. **Services** interact with the PostgreSQL database via Prisma
4. **Cron scheduler** (in `instrumentation.ts`) triggers data scraping at set intervals
5. **Fund pipeline** (Python) scrapes fund source websites and POSTs data to `/api/funds/update`

---

## 4. Authentication & User Management

### User Roles

| Role | Access Level |
|---|---|
| `FREE` | Basic market data, limited fund views |
| `PRO` | Full analytics, portfolio tools, live sessions |
| `INSTITUTIONAL` | Advanced analytics, bulk data access |
| `ADMIN` | Full platform administration |
| `EXPERT` | LMS course creation, expert consultations |

### Auth Flow

```
Registration → Phone + OTP verification → Active account
Login → Email/Password → JWT session → httpOnly cookie
```

**Key files:**
- `lib/auth-context.tsx` — Client-side auth provider (React Context)
- `lib/auth-cookies.ts` — Session cookie management
- `lib/otp-service.ts` — OTP generation, hashing (bcrypt), verification
- `lib/otp-rate-limit.ts` — Rate limiting for OTP sends and verify attempts
- `lib/register-handler.ts` — Registration logic
- `lib/phone.ts` — E.164 phone number normalization
- `app/api/auth/` — Login, session, logout API routes

**Session storage:** Database-backed sessions via `UserSession` model (token, expiry, user agent, IP).

**Security features:**
- Failed login attempt tracking + account lockout (`failedLoginAttempts`, `lockoutUntil`)
- OTP codes hashed at rest with bcrypt
- Rate limiting on OTP requests
- Password reset via secure token + email link (1-hour expiry)

---

## 5. Fund Analytics Platform

The fund module is the core feature, providing **9 analytical modules** for Tanzanian mutual funds:

### 5.1 Data Models

| Module | Model | Purpose |
|---|---|---|
| **NAV Tracking** | `FundDailySummary` | Daily NAV, return, AUM, volatility per scheme |
| **NAV History** | `FundNavHistory` | Extended NAV series for charts |
| **Performance** | `FundPerformance` | Multi-timeframe returns, Sharpe, alpha, beta |
| **Portfolio** | `FundPortfolio` | Asset/sector/geo allocation, market cap exposure |
| **Holdings** | `FundHolding` | Individual security positions with weights |
| **Risk** | `FundRisk` | VaR, CVaR, drawdown, stress tests, credit ratings |
| **Income** | `FundIncome` | Interest/dividend income, cash flows, maturity profile |
| **Financials** | `FundFinancials` | Income statement, balance sheet, cash flow (JSON) |
| **Benchmarking** | `FundBenchmarking` | Fund vs benchmark, peer comparison, radar charts |
| **Compliance** | `FundCompliance` | Policy rule monitoring (green/amber/red) |
| **Attribution** | `FundAttribution` | Return attribution waterfall |

### 5.2 Fund Registry

Each fund has a unique `fundId` (URL-friendly slug) and belongs to a `Manager`. Fund types: `BALANCED`, `FIXED_INCOME`, `INCOME`, `BOND`, `FUND_FAMILY`, `MONEY_MARKET`, `EQUITY`.

### 5.3 Supported Fund Sources

| Provider | # Funds | Source |
|---|---|---|
| UTT AMIS | 6 | Vertex portal |
| iTrust | 6 | iTrust website |
| Orbit Securities | 2 | orbit.co.tz |
| Zansec | varies | Zansec website |
| TSL | 2 | tsl.co.tz |
| Vertex International | 1 | vertex.co.tz |
| APEF (Ziada) | 1 | APEF website |
| WHI | varies | WHI website |
| Sanlam / Allianz | 2 | Sanlam portal |

### 5.4 API Routes

- `GET /api/funds/` — List all funds
- `POST /api/funds/update` — Ingest scraped fund data (from pipeline)
- Fund detail pages under `/app/funds/`

---

## 6. DSE Stock Market Module

### 6.1 Data Models

| Model | Purpose |
|---|---|
| `Stock` | Stock registry (symbol, name, sector, fundamentals) |
| `StockPriceHistory` | Full price history with 20+ financial metrics |
| `DseStock` | Latest scraped stock data snapshot |
| `DseMarketSummary` | DSE index values (All Share, TSI, BFI, I&A) |
| `EconomicIndicator` | Macro indicators (inflation, GDP, etc.) |

### 6.2 Stock Metrics Tracked

Price, change, volume, market cap, P/E, P/S, P/B, EPS, ROE, ROA, debt-to-equity, dividend yield, DPS, dividend growth, payout ratio, operating income, FCF, FCF/share, shares outstanding, beta, RSI, 52-week high/low, and multi-period changes (1W, 1M, 6M, 1Y, 3Y, 5Y, YTD).

### 6.3 Pages

- `/stocks` — Stock screener and market overview
- `/stocks/[symbol]` — Individual stock detail page
- `/bonds` — Bond market view
- `/etfs` — ETF listings
- `/economics` — Economic indicators dashboard
- `/live` — Live market data

### 6.4 Market Data Sources

- **DSE Website scraper** (via `/api/cron/scrape-dse`) — market summary + stock prices
- Static mock data in `lib/market-data.ts` for ETFs, IPOs, analyst ratings, earnings calendar

---

## 7. Portfolio Management

### 7.1 Data Models

| Model | Purpose |
|---|---|
| `Portfolio` | User portfolio container (name, description) |
| `PortfolioStock` | Stock holdings (ticker, qty, buy price, buy date) |
| `PortfolioFund` | Fund holdings (name, invested amount, current value, rate, dates) |

### 7.2 Features

- Create multiple named portfolios
- Track stock positions with buy price, quantity, and purchase date
- Track fund positions with invested amount and current value
- Automatic P&L calculation against live market data
- Portfolio insight engine (AI-powered, see Section 10)

### 7.3 API & Pages

- `/api/portfolio/` — CRUD operations
- `/portfolio` — Portfolio management dashboard
- `/dashboard` — Main user dashboard with portfolio summary

---

## 8. LMS & Expert Platform

### 8.1 Learning Management System

**Course structure:** `Course → Modules → Lessons + Quizzes`

| Model | Purpose |
|---|---|
| `LmsCourse` | Course metadata, pricing, enrollment count |
| `CourseModule` | Sections within a course |
| `Lesson` | Video/PDF/text content units |
| `LmsCourseEnrollment` | Tracks user enrollment and progress (0-100%) |
| `LessonProgress` | Per-lesson completion tracking |
| `Quiz` | Module quizzes with passing score |
| `QuizQuestion` | MCQ questions with correct answer index |
| `QuizAttempt` | User quiz attempts with scores |
| `Certificate` | Auto-generated on course completion (`YIF-CERT-XXXX`) |

**Features:**
- Course levels: Beginner, Intermediate, Advanced
- 8 categories: Stock Market, Bonds, Mutual Funds, Personal Finance, Real Estate, Entrepreneurship, Insurance, SACCOs
- Free preview lessons
- QR-verifiable certificates
- Course enrollment deadlines

### 8.2 Expert Platform

| Model | Purpose |
|---|---|
| `ExpertProfile` | Expert bio, specializations, hourly rate, availability |
| `ExpertAvailability` | Weekly time slots |
| `ExpertBooking` | Session bookings (online/physical/group/VIP) |
| `PayoutRequest` | Expert earnings withdrawal (80/20 split) |
| `InstructorApplication` | Application to become an instructor |

**Booking statuses:** PENDING → CONFIRMED → COMPLETED / CANCELLED / NO_SHOW

**Payout model:** Platform takes 20%, expert receives 80%.

### 8.3 Supporting Models

| Model | Purpose |
|---|---|
| `ReadinessQuiz` | Investment readiness assessment |
| `ReadinessQuestion` | Scored questions |
| `ReadinessResult` | User results with investor level |
| `Notification` | In-app notifications (booking, payment, reminders, certificates) |

### 8.4 Pages

- `/academy` — Learning academy home
- `/courses` — Course catalog
- `/lms` — LMS dashboard
- `/expert` / `/experts` — Expert profiles and booking
- `/sessions` — Live session management

---

## 9. Payment System

### 9.1 Payment Methods

| Method | Provider |
|---|---|
| M-Pesa | Vodacom Tanzania |
| Tigo Pesa | Tigo |
| Airtel Money | Airtel Tanzania |
| Halopesa | Halotel |
| Credit/Debit Card | Visa / Mastercard |
| Snippe | LMS course/booking payments |

### 9.2 Payment Flow

```
User selects plan → Chooses payment method → Initiation API call
→ USSD push to phone (mobile money) → User confirms with PIN
→ Webhook / status check → Payment recorded → Account upgraded
```

### 9.3 Data Models

| Model | Purpose |
|---|---|
| `Payment` | Subscription/session payments |
| `LmsPayment` | Course and booking payments (Snippe) |
| `PricingPlan` | Subscription tier definitions (Free, Pro, Institutional) |

### 9.4 Key Files

- `lib/payment-service.ts` — Client-side payment orchestration
- `lib/services/snippe-service.ts` — Snippe payment gateway integration
- `app/api/payments/` — Payment initiation and status API
- `app/api/webhooks/` — Payment webhook handlers

---

## 10. AI-Powered Portfolio Insights

**File:** `lib/portfolio-insight-engine.ts`

The insight engine provides personalized, AI-generated investment commentary:

### How It Works

1. **Checks latest DSE scrape** for stock price movements
2. **For users WITH holdings:**
   - Identifies stocks/funds in their portfolio with significant moves (> ±2.5%)
   - Calculates P&L vs. average cost basis
   - Generates AI commentary via Google Gemini (or falls back to templates)
   - Shows as "Your portfolio — notable moves" popup
3. **For users WITHOUT holdings:**
   - Highlights top 2 stocks with positive momentum
   - Suggests creating a portfolio
   - Shows as "Ideas to research (not advice)" popup

**AI Provider:** Google Gemini with 600-token limit, 20-second timeout.

**Disclaimer:** All insights include clear "not personal advice" disclaimers and encourage users to read filings.

---

## 11. Communication Services

### 11.1 SMS (`lib/sms.ts`)

**Priority order:** Beem Africa → Twilio → Console logging (dev only)

- OTP delivery for phone verification
- General SMS messages
- Bulk SMS campaigns (`BulkSmsCampaign` model) via Beem Africa

### 11.2 Email (`lib/email.ts`)

- **Provider:** Nodemailer via SMTP (Gmail by default)
- **Uses:** Password reset emails with branded HTML template
- **Branding:** YIF Capital navy/gold email design

### 11.3 Bulk SMS (`lib/bulk-sms-beem.ts`)

- Admin-initiated campaigns targeting user groups
- Recipient management and delivery tracking
- Cost estimation

---

## 12. Data Pipeline & Scraping

### 12.1 Fund Pipeline

**Location:** `fund_pipeline/`

```
fund_pipeline/
├── config/          # Source configuration (sources.json)
├── scraper/         # Selenium-based Python scrapers
├── processor/       # Data processing and normalization
├── data/            # Raw scraped data output
└── logs/            # Scrape logs
```

**Process:**
1. Python Selenium scraper launches headless Chrome
2. Scrapes fund NAV data from each source website
3. Normalizes and validates data (skips bad/future dates)
4. POSTs results to `/api/funds/update` endpoint
5. API upserts data into Prisma models

### 12.2 DSE Market Scraper

**Endpoint:** `/api/cron/scrape-dse`

- Scrapes DSE market summary and individual stock prices from `dse.co.tz`
- Updates `DseMarketSummary` and `DseStock` models

### 12.3 Scheduling

**In-app scheduler** (`instrumentation.ts`):
- Runs automatically at **7:00, 18:00, 20:00, 23:00** server time
- Requires `CRON_SECRET` environment variable
- Uses `node-cron` under the hood
- Triggered when app boots (PM2 restart-safe)

**External options:**
- System crontab calling API endpoints
- Shell script (`scripts/prod-sync.sh`)
- Windows Task Scheduler (`scripts/prod-sync.bat`)

### 12.4 Data Files

Pre-scraped JSON data for initial seeding:
- `data/utt-amis.json` (8.7 MB)
- `data/whi.json` (100 KB)
- `data/zansec.json` (104 KB)
- `data/sanlam-pesa.json` (56 KB)

---

## 13. API Routes Reference

### Authentication
| Route | Method | Description |
|---|---|---|
| `/api/auth/login` | POST | User login |
| `/api/auth/session` | GET | Get current session |
| `/api/auth/session` | DELETE | Logout |
| `/api/register` | POST | User registration |
| `/api/send-otp` | POST | Send OTP to phone |
| `/api/verify-otp` | POST | Verify OTP code |
| `/api/resend-otp` | POST | Resend OTP |
| `/api/validate-token` | POST | Validate JWT token |

### User & Profile
| Route | Method | Description |
|---|---|---|
| `/api/users/me` | PATCH | Update user profile |

### Fund Data
| Route | Method | Description |
|---|---|---|
| `/api/funds/` | GET | List all funds |
| `/api/funds/update` | POST | Ingest scraped fund data |

### Stock Market
| Route | Method | Description |
|---|---|---|
| `/api/stocks/` | GET | Stock data |

### Portfolio
| Route | Method | Description |
|---|---|---|
| `/api/portfolio/` | CRUD | Portfolio management |

### Payments
| Route | Method | Description |
|---|---|---|
| `/api/payments/initiate` | POST | Start payment |
| `/api/payments/card` | POST | Card payment |
| `/api/webhooks/` | POST | Payment webhooks |

### LMS & Experts
| Route | Method | Description |
|---|---|---|
| `/api/lms/` | Various | Course management |
| `/api/expert/` | Various | Expert profiles |
| `/api/experts/` | Various | Expert listing |
| `/api/bookings/` | Various | Session bookings |

### Admin
| Route | Method | Description |
|---|---|---|
| `/api/admin/` | Various | Admin operations |

### Cron / Automation
| Route | Method | Description |
|---|---|---|
| `/api/cron/scrape-funds` | GET | Trigger full fund scrape |
| `/api/cron/scrape-dse` | GET | Trigger DSE-only scrape |

### Other
| Route | Method | Description |
|---|---|---|
| `/api/ai-advice` | POST | AI investment advice |
| `/api/ai-advisor-chat` | POST | AI chat assistant |
| `/api/pricing/` | GET | Pricing plans |
| `/api/readiness/` | Various | Investment readiness quiz |
| `/api/sessions/` | Various | Live session management |
| `/api/tools/` | Various | Investment tools |
| `/api/upload/` | POST | File upload |
| `/api/files/:path` | GET | Serve uploaded files |

---

## 14. Database Schema Overview

**File:** `prisma/schema.prisma` (1346 lines, 40+ models)

### Model Categories

```
AUTHENTICATION (6 models)
├── User                    — Core user account
├── UserSession             — DB-backed sessions
├── Otp                     — Phone verification codes (hashed)
├── PasswordReset           — Reset tokens
├── AccessToken             — Live session access tokens
└── AccessAttemptLog        — Security audit log

FUND ANALYTICS (12 models)
├── Manager                 — Fund management companies
├── Fund                    — Fund registry
├── FundDailySummary        — Daily NAV snapshots
├── FundNavHistory          — Extended NAV series
├── FundPerformance         — Returns & metrics
├── FundPortfolio           — Asset allocation
├── FundHolding             — Individual holdings
├── FundRisk                — Risk analytics
├── FundIncome              — Income & cash flow
├── FundFinancials          — Financial statements
├── FundBenchmarking        — Peer comparison
├── FundCompliance          — Policy monitoring
└── FundAttribution         — Return attribution

STOCK MARKET (4 models)
├── Stock                   — Stock registry
├── StockPriceHistory       — Price history
├── DseStock                — Scraped snapshots
├── DseMarketSummary        — DSE indices
└── EconomicIndicator       — Macro data

PORTFOLIO (3 models)
├── Portfolio               — User portfolios
├── PortfolioStock          — Stock holdings
└── PortfolioFund           — Fund holdings

LMS PLATFORM (13 models)
├── LmsCourse               — Courses
├── CourseModule             — Course sections
├── Lesson                   — Content units
├── LmsCourseEnrollment      — Enrollment tracking
├── LessonProgress           — Lesson completion
├── Quiz / QuizQuestion      — Assessments
├── QuizAttempt              — User attempts
├── ExpertProfile            — Expert information
├── ExpertAvailability       — Time slots
├── ExpertBooking            — Session bookings
├── Certificate              — Completion certificates
├── PayoutRequest            — Expert payouts
├── InstructorApplication    — Expert applications
└── ReadinessQuiz/Question/Result — Investment readiness

PAYMENTS & SUBSCRIPTIONS (4 models)
├── Payment                 — Subscription payments
├── LmsPayment              — LMS payments (Snippe)
├── PricingPlan             — Tier definitions
└── Enrollment              — Subscription enrollments

COMMUNICATION (3 models)
├── Notification            — In-app notifications
├── BulkSmsCampaign         — SMS campaigns
└── LiveSession             — Live streaming sessions
```

### Enums

| Enum | Values |
|---|---|
| `UserRole` | FREE, PRO, INSTITUTIONAL, ADMIN, EXPERT |
| `FundType` | BALANCED, FIXED_INCOME, INCOME, BOND, FUND_FAMILY, MONEY_MARKET, EQUITY |
| `RiskLevel` | LOW, MEDIUM, HIGH |
| `ComplianceStatus` | COMPLIANT, WATCH, BREACH |
| `ExpertApprovalStatus` | PENDING, APPROVED, REJECTED, SUSPENDED |
| `ExpertCategory` | STOCK_MARKET, BONDS_FIXED_INCOME, MUTUAL_FUNDS, PERSONAL_FINANCE, REAL_ESTATE_ALT, ENTREPRENEURSHIP_BUSINESS, INSURANCE_RISK, SACCOS_COOPERATIVE |
| `SessionType` | ONLINE, PHYSICAL, GROUP, VIP_PRIVATE |
| `BookingStatus` | PENDING, CONFIRMED, COMPLETED, CANCELLED, NO_SHOW |
| `CourseStatus` | DRAFT, PUBLISHED, ARCHIVED |
| `CourseLevel` | BEGINNER, INTERMEDIATE, ADVANCED |
| `InvestorLevel` | BEGINNER, INTERMEDIATE, ADVANCED |
| `NotificationType` | BOOKING, PAYMENT, SESSION_REMINDER, CERTIFICATE, COURSE_UPDATE, EXPERT_RESPONSE, SYSTEM |

---

## 15. PWA & Offline Support

**Config:** `next.config.mjs` via `@ducanh2912/next-pwa`

- **Service Worker** registered at `/` scope
- **Offline fallback** page at `/offline`
- **Cache strategy:** CacheFirst for static assets, NetworkOnly for API routes
- **Install prompts:** `InstallAppBanner`, `PostLoginInstallPrompt`, `IOSInstallGuide`
- **App manifest** generated at `app/manifest.ts`
- API routes explicitly excluded from caching

---

## 16. Security & Headers

**Configured in `next.config.mjs` `headers()` function:**

| Header | Value |
|---|---|
| Content-Security-Policy | Restrictive CSP with self, inline scripts, Vercel scripts |
| X-Frame-Options | SAMEORIGIN |
| X-Content-Type-Options | nosniff |
| Referrer-Policy | strict-origin-when-cross-origin |
| Permissions-Policy | Disables camera, microphone, geolocation, FLoC |

**Additional security measures:**
- OTP codes hashed with bcrypt before storage
- JWT sessions with DB-backed validation
- Account lockout after failed login attempts
- Rate limiting on OTP endpoints (in-memory)
- Server-only modules (`import "server-only"`)
- File uploads served through dynamic API route (not static)

---

## 17. Deployment & Infrastructure

### Production Stack

```
Internet → Nginx (SSL/443) → Next.js (:3000) → PostgreSQL
                                    ↓
                              PM2 (process manager)
                                    ↓
                              node-cron → Fund Pipeline (Python + Selenium)
```

### Deployment Steps

1. Clone repo, `npm install`
2. Configure `.env` with database URL, API keys, secrets
3. Run `npx prisma db push` to apply schema
4. Run `npm run build`
5. Start with `pm2 start npm --name "yif-app" -- start`
6. Configure Nginx reverse proxy (port 80/443 → 3000)
7. Set up SSL with Certbot (Let's Encrypt)
8. Run one-time full scrape for historical data
9. Verify cron scheduler is active

### Server Requirements

- Ubuntu 22.04+ (or Windows Server)
- Node.js 18 or 20
- PostgreSQL 14+
- Python 3.10+ with Chrome (for Selenium)
- 2+ GB RAM, SSD recommended

See [DEPLOYMENT.md](DEPLOYMENT.md) for detailed step-by-step instructions.

---

## 18. Environment Variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXT_PUBLIC_APP_URL` | Public site URL |
| `NEXT_PUBLIC_SITE_URL` | Site URL for SEO/metadata |
| `CRON_SECRET` | Auth token for cron endpoints + enables in-app scheduler |
| `FUND_API_URL` | URL the scraper POSTs data to |
| `BEEM_API_KEY` | Beem Africa API key |
| `BEEM_SECRET_KEY` | Beem Africa secret |
| `BEEM_APP_ID` | Beem OTP app ID |
| `BEEM_SENDER_ID` | SMS sender name |
| `TWILIO_ACCOUNT_SID` | Twilio SID (fallback SMS) |
| `TWILIO_AUTH_TOKEN` | Twilio auth token |
| `TWILIO_PHONE_NUMBER` | Twilio sender number |
| `EMAIL_HOST` | SMTP host |
| `EMAIL_PORT` | SMTP port |
| `EMAIL_USER` | SMTP username |
| `EMAIL_PASSWORD` | SMTP password |
| `EMAIL_FROM` | From email address |
| `GEMINI_API_KEY` | Google Gemini API key (for AI insights) |
| `INSIGHT_MOVE_PCT` | Threshold % for portfolio insight triggers (default: 2.5) |

---

## 19. Directory Structure

```
yif-capital-platform/
├── app/                          # Next.js App Router
│   ├── layout.tsx                # Root layout with providers
│   ├── page.tsx                  # Landing page
│   ├── globals.css               # Global styles
│   ├── manifest.ts               # PWA manifest
│   ├── robots.ts                 # SEO robots.txt
│   ├── sitemap.ts                # Dynamic sitemap
│   ├── api/                      # 31 API route directories
│   │   ├── auth/                 # Login, session, logout
│   │   ├── admin/                # Admin endpoints
│   │   ├── cron/                 # Automated scraping triggers
│   │   ├── funds/                # Fund data API
│   │   ├── stocks/               # Stock data API
│   │   ├── portfolio/            # Portfolio CRUD
│   │   ├── payments/             # Payment processing
│   │   ├── lms/                  # LMS APIs
│   │   ├── expert/               # Expert platform
│   │   ├── bookings/             # Booking management
│   │   ├── webhooks/             # Payment webhooks
│   │   ├── ai-advice/            # AI advice endpoint
│   │   ├── ai-advisor-chat/      # AI chat endpoint
│   │   └── ...                   # Other routes
│   ├── academy/                  # Learning academy
│   ├── admin/                    # Admin panel
│   ├── analytics/                # Analytics dashboard
│   ├── bonds/                    # Bonds page
│   ├── dashboard/                # User dashboard
│   ├── etfs/                     # ETFs page
│   ├── funds/                    # Fund analytics
│   ├── portfolio/                # Portfolio manager
│   ├── stocks/                   # Stock screener
│   ├── pricing/                  # Subscription plans
│   ├── login/                    # Login page
│   ├── register/                 # Registration page
│   └── ...                       # Other pages
│
├── components/                   # React components
│   ├── admin/                    # Admin panel components
│   ├── dashboard/                # Dashboard widgets
│   ├── expert/                   # Expert platform UI
│   ├── funds/                    # Fund analytics views
│   ├── insights/                 # AI insight popups
│   ├── landing/                  # Homepage sections
│   ├── lms/                      # LMS course/lesson views
│   ├── portfolio/                # Portfolio management UI
│   ├── tools/                    # Investment tools
│   ├── ui/                       # shadcn/ui base components
│   ├── header.tsx                # Main navigation header
│   ├── footer.tsx                # Site footer
│   └── mobile-nav.tsx            # Mobile navigation
│
├── lib/                          # Server-side logic
│   ├── auth-context.tsx          # Auth provider
│   ├── auth-cookies.ts           # Cookie management
│   ├── otp-service.ts            # OTP logic
│   ├── otp-rate-limit.ts         # Rate limiting
│   ├── sms.ts                    # SMS delivery (Beem/Twilio)
│   ├── email.ts                  # Email via Nodemailer
│   ├── payment-service.ts        # Payment orchestration
│   ├── market-data.ts            # Mock/static market data
│   ├── portfolio-insight-engine.ts # AI portfolio insights
│   ├── prisma.ts                 # Prisma client singleton
│   ├── admin-service.ts          # Admin operations
│   ├── admin-data-context.tsx    # Admin data provider
│   ├── fund-utils.ts             # Fund calculation utilities
│   ├── services/                 # Sub-services
│   │   ├── auth-service.ts
│   │   ├── session-service.ts
│   │   ├── token-service.ts
│   │   ├── enrollment-service.ts
│   │   ├── access-log-service.ts
│   │   ├── snippe-service.ts     # Snippe payment gateway
│   │   └── mansaApi.ts           # External API integration
│   ├── types/                    # TypeScript type definitions
│   └── generated/                # Prisma generated client
│
├── src/ai/                       # AI/LLM integration
│
├── prisma/
│   ├── schema.prisma             # Database schema (1346 lines)
│   ├── migrations/               # Database migrations
│   ├── seed-funds.ts             # Fund seeding script
│   └── init_schema.sql           # Initial SQL schema
│
├── fund_pipeline/                # Python scraping pipeline
│   ├── config/                   # Source configurations
│   ├── scraper/                  # Selenium scrapers
│   ├── processor/                # Data processors
│   └── logs/                     # Scrape logs
│
├── data/                         # Pre-scraped fund JSON data
├── hooks/                        # Custom React hooks
├── styles/                       # Additional stylesheets
├── public/                       # Static assets (icons, images)
├── scripts/                      # Deployment & utility scripts
│
├── instrumentation.ts            # In-app cron scheduler
├── next.config.mjs               # Next.js + PWA config
├── package.json                  # Dependencies
├── tsconfig.json                 # TypeScript config
├── netlify.toml                  # Netlify config (alternative deploy)
├── DEPLOYMENT.md                 # Deployment guide
├── STORAGE_GUIDE.md              # File storage guide
└── docs/SEO_IMPLEMENTATION.md    # SEO documentation
```

---

## Summary

YIF Capital is a full-stack, production-grade investment platform built on **Next.js 16 + PostgreSQL + Prisma**, combining:

- **Real-time market data** from automated web scraping (9 fund sources + DSE)
- **Rich financial analytics** across 9 fund analysis modules
- **Secure authentication** with phone OTP verification and DB-backed sessions
- **Mobile Money payments** for the Tanzanian market
- **AI-powered insights** via Google Gemini
- **Educational LMS** with expert consultations and certificates
- **PWA capabilities** for mobile-first users

The system is designed for the Tanzanian market with TZS currency, E.164 phone numbers, and Swahili/English language support.
