# YIF Capital Platform — Architecture Overview

---

## 1. High-Level System Architecture

The **YIF Capital Platform** is structured as a decoupled multi-tier architecture powered by Next.js 16 (App Router), PostgreSQL with Prisma ORM, and an automated Python Selenium scraping pipeline.

```mermaid
graph TD
    subgraph Client["Client Layer (Browser / Mobile PWA)"]
        UI["React 19 App Router UI"]
        SW["Service Worker (Workbox PWA)"]
        State["Auth Context / Local State"]
    end

    subgraph AppServer["Next.js 16 Application Server (Node.js)"]
        subgraph Routes["API Gateway / App Router"]
            APIRoutes["API Endpoints (/api/*)"]
            Pages["Server & Client Rendered Pages"]
            Scheduler["In-App Scheduler (instrumentation.ts)"]
        end

        subgraph CoreServices["Business Logic & Service Layer"]
            AuthSvc["Auth & Session Service"]
            OTPSvc["OTP & Rate Limiting Engine"]
            FundSvc["Fund Analytics & Math Utilities"]
            MarketSvc["DSE Market Data Service"]
            PortSvc["Portfolio & PnL Engine"]
            AiEngine["AI Portfolio Insight Engine (Gemini)"]
            LMSSvc["LMS & Expert Booking Engine"]
            PaySvc["Payment Service (Mobile Money / Snippe)"]
        end
    end

    subgraph DataStore["Database & Storage Layer"]
        Prisma["Prisma ORM (6.x)"]
        DB[("PostgreSQL Database\n(40+ Models)")]
    end

    subgraph DataPipeline["Automated Scraping Pipeline"]
        PythonCron["Python Selenium Scraper"]
        HeadlessChrome["Headless Chrome Browser"]
        Sources["Fund Sources: UTT AMIS, iTrust, Orbit,\nZansec, TSL, Vertex, WHI, Sanlam, APEF"]
    end

    subgraph ExternalServices["External Providers"]
        Beem["Beem Africa (SMS / OTP)"]
        Twilio["Twilio (SMS Fallback)"]
        GeminiAPI["Google Gemini API (LLM Insights)"]
        SnippeGateway["Snippe Payment Gateway"]
        SMTP["SMTP Server (Nodemailer)"]
    end

    UI <--> |HTTPS / REST| APIRoutes
    SW <--> |Cache / Offline Fallback| UI
    APIRoutes --> CoreServices
    CoreServices --> Prisma
    Prisma <--> DB

    Scheduler --> |Triggers Scrape| APIRoutes
    PythonCron --> HeadlessChrome
    HeadlessChrome --> |Scrapes NAV Data| Sources
    PythonCron --> |POST /api/funds/update| APIRoutes

    AuthSvc --> Beem
    AuthSvc --> Twilio
    AuthSvc --> SMTP
    AiEngine --> GeminiAPI
    PaySvc --> SnippeGateway
```

---

## 2. End-to-End Data Ingestion Sequence

The data pipeline scrapes mutual fund NAVs and DSE stock listings, validating records before persisting them to PostgreSQL and notifying active client sessions.

```mermaid
sequenceDiagram
    autonumber
    participant Scheduler as Cron Scheduler / API Trigger
    participant Scraper as Python Selenium Pipeline
    participant SourceWeb as Fund / DSE Website
    participant UpdateAPI as /api/funds/update
    participant DB as PostgreSQL (Prisma)
    participant InsightEngine as AI Insight Engine
    participant Client as User Dashboard

    Scheduler->>Scraper: Execute Scrape Job (cron: 0 7,18,20,23 * * *)
    Scraper->>SourceWeb: Fetch DOM / AJAX tables (Chrome Headless)
    SourceWeb-->>Scraper: Return raw NAV & stock price HTML/JSON
    Scraper->>Scraper: Validate dates, calculate navChange & navChangePct
    Scraper->>UpdateAPI: POST /api/funds/update (Bearer CRON_SECRET)
    UpdateAPI->>DB: Upsert FundDailySummary & FundNavHistory
    UpdateAPI->>DB: Update latest DSE stock snapshots
    DB-->>UpdateAPI: Confirmation
    UpdateAPI-->>Scraper: HTTP 200 OK (Processed X records)
    
    Note over Client,InsightEngine: User opens Dashboard / Portfolio
    Client->>InsightEngine: Fetch Portfolio Insights (/api/portfolio)
    InsightEngine->>DB: Read user holdings + latest stock moves
    InsightEngine->>InsightEngine: Calculate position PnL vs move threshold (±2.5%)
    InsightEngine->>Client: Render Portfolio Insight Popup
```

---

## 3. Authentication & Phone OTP Verification Flow

User identity is secured using JWT sessions stored in HTTP-only cookies combined with two-factor OTP verification via Beem Africa.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as Client UI
    participant AuthAPI as /api/register & /api/verify-otp
    participant OTPSvc as OTP & Rate Limit Engine
    participant Beem as Beem Africa API
    participant DB as PostgreSQL

    User->>App: Submits Registration (Email, Password, Phone)
    App->>AuthAPI: POST /api/register
    AuthAPI->>DB: Create User (isVerified = false)
    AuthAPI->>OTPSvc: issueOtpForPhone(+2557XXXXXXXX)
    OTPSvc->>OTPSvc: Check Rate Limit (max 3 req/15min)
    OTPSvc->>Beem: Request OTP Pin / Send SMS
    Beem-->>User: Delivers 6-Digit SMS Code
    AuthAPI-->>App: { success: true, needsVerification: true }

    User->>App: Inputs 6-digit OTP Code
    App->>AuthAPI: POST /api/verify-otp
    AuthAPI->>OTPSvc: verifyPhoneOtpAndActivate()
    OTPSvc->>Beem: Verify Pin Code
    Beem-->>OTPSvc: Pin Verified (Code 117)
    OTPSvc->>DB: Update User (isVerified = true)
    OTPSvc->>DB: Create UserSession & Set Auth Cookies
    AuthAPI-->>App: HTTP 200 OK (Auth Session Active)
```

---

## 4. Database Schema Domain Overview

The database contains over 40 Prisma models grouped into 5 key domain clusters:

```mermaid
erDiagram
    USER ||--o{ USER_SESSION : has
    USER ||--o{ PORTFOLIO : owns
    USER ||--o{ PAYMENT : makes
    USER ||--o{ LMS_ENROLLMENT : enrolls
    USER ||--o| EXPERT_PROFILE : creates

    PORTFOLIO ||--o{ PORTFOLIO_STOCK : contains
    PORTFOLIO ||--o{ PORTFOLIO_FUND : contains

    STOCK ||--o{ STOCK_PRICE_HISTORY : records
    STOCK ||--o{ PORTFOLIO_STOCK : references

    FUND ||--o{ FUND_DAILY_SUMMARY : tracks
    FUND ||--o{ FUND_NAV_HISTORY : plots
    FUND ||--o{ FUND_PERFORMANCE : analyzes
    FUND ||--o{ FUND_PORTFOLIO : allocates
    FUND ||--o{ FUND_HOLDING : holds
    FUND ||--o{ FUND_RISK : evaluates
    FUND ||--o{ FUND_FINANCIALS : reports

    LMS_COURSE ||--o{ COURSE_MODULE : structures
    COURSE_MODULE ||--o{ LESSON : includes
    COURSE_MODULE ||--o{ QUIZ : assesses
    LMS_COURSE ||--o{ CERTIFICATE : issues
    EXPERT_PROFILE ||--o{ LMS_COURSE : instructs
    EXPERT_PROFILE ||--o{ EXPERT_BOOKING : accepts
```

---

## 5. Subsystem Component Breakdown

### 5.1 Client Layer
- **Framework**: React 19 with Next.js 16 App Router
- **State & Context**: AuthProvider, AdminDataProvider, PwaInstallProvider, ThemeProvider
- **Styling & UI**: Tailwind CSS 4.x, Radix UI primitives, Lucide Icons, Recharts, Framer Motion
- **Progressive Web App**: `@ducanh2912/next-pwa` with custom Workbox runtime caching and offline fallback (`/offline`)

### 5.2 Application Server & API Gateway
- **Next.js Server**: Node.js runtime hosting 34 page routes and 31 API endpoint directories
- **Scheduler**: `instrumentation.ts` registers `node-cron` schedules at 7:00, 18:00, 20:00, 23:00 server time
- **AI Insight Engine**: Integrated with Google Gemini API for natural-language portfolio commentary with strict educational guardrails

### 5.3 Database Layer
- **DBMS**: PostgreSQL 14+ managed via Prisma ORM 6.x
- **Models**: 40+ models across Auth, Funds (9 analytical modules), Stocks, Portfolios, LMS, Expert Profiles, and Payments

### 5.4 Data Pipeline
- **Scraper Engine**: Python 3.10+ with Selenium and Chrome Headless
- **Fund Coverage**: UTT AMIS (6), iTrust (6), Orbit (2), Zansec, TSL (2), Vertex (1), APEF (Ziada), WHI, Sanlam/Allianz (2)
- **DSE Scraper**: Direct HTML parsing of DSE market indices and equity tables

---

## 6. Security Architecture

1. **Authentication & Session Security**: DB-backed `UserSession` records paired with HTTP-only, SameSite cookies.
2. **Password & OTP Hashing**: Bcrypt with 10 salt rounds for stored passwords and OTP hashes.
3. **API Protection**: Authorization headers with secret tokens for cron ingestion (`CRON_SECRET`).
4. **HTTP Security Headers**: Strict CSP, `X-Frame-Options: SAMEORIGIN`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
5. **Rate Limiting**: Sliding window rate limits on OTP dispatch and verification attempts.
