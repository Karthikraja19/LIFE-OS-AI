# LIFE OS AI — High-Level Design (HLD)

> Unified high-level architecture document consolidating the previous `HLD.md` and `HIGH_LEVEL_DESIGN.md` specifications. For module-level contracts, schemas, algorithms, and exact validation rules, see [LLD.md](./LLD.md).

---

## 1. Executive Summary & Purpose

**LIFE OS AI** is a mobile-first, installable Progressive Web App (PWA) designed to act as a **Personal AI Chief of Staff**. Rather than acting as an isolated task manager or a generic chatbot, it connects daily scheduling, long-term goals, recurring habits, career development, fitness, nutrition, personal care, finance, journaling, and personal events around a single user-owned data store and an approval-first Gemini orchestration layer.

### Goals
- Provide one responsive workspace (Android bottom navigation + desktop sidebar) for daily execution and long-term planning.
- Keep Cloud Firestore as the single source of truth with real-time synchronization across tabs and devices.
- Deliver context-aware AI coordination across 8 life domains without silently mutating user records.
- Enforce strict owner-only access, field validation, and API-key isolation at architectural boundaries.
- Support installable PWA usage and safe offline shell caching without caching private API responses.

---

## 2. Core Architectural Principles

1. **Three Independent but Connected Layers**
   - **Presentation & Local Intelligence Layer (React 19 + Vite 8 + Tailwind v4 + PWA):** Renders mobile-first and desktop views, manages dark/light theming, computes instant client-side analytics (schedule overlap detection, habit streaks, life-balance scores, goal pace, budget totals, workspace alerts, global search), and caches static app assets safely for offline shell availability.
   - **Life Data Platform (Firebase Auth + Cloud Firestore):** Persists all personal records privately under `/users/{userId}/...` with strict owner-only security rules (`firestore.rules`).
   - **AI Intelligence Layer (Express 4 + `@google/genai` Interactions API):** Runs exclusively on the server (`server.ts` + `server/ai.ts`) behind `/api/ai/*`. Keeps `GEMINI_API_KEY` out of the browser, validates all inputs/outputs with Zod, applies deterministic fast paths for zero-cost read-only lookups, slices context by relevance to reduce token usage, and proposes structured actions requiring explicit user approval.
2. **Human-in-the-Loop Safety:** AI never silently saves tasks, goals, workouts, meals, memories, or reschedules confirmed appointments. Proposed mutations appear as selectable review cards (**Approve & Save** / **Dismiss**).
3. **Transparent Memory & Honest Grounding:** Users can inspect, edit, delete, or disable persistent AI memories. Sample/demo records are explicitly tagged (`isDemo: true`) so both UI and AI distinguish demo data from real user history.
4. **Resilient Cost & Latency Design:** Read-only list prompts bypass the LLM deterministically; Gemini calls use `gemini-3.5-flash-lite` by default (overridable via `GEMINI_MODEL`) with a bounded 20-second timeout and `maxRetries: 0` so requests fail cleanly instead of stalling behind reverse proxies.

---

## 3. System Context & Architecture Diagram

```mermaid
flowchart TB
    subgraph UserDevice["Browser / Android PWA (React 19 + Vite 8 + Tailwind v4)"]
        Shell["App Shell (src/App.tsx) · ErrorBoundary · Search · Alerts"]
        Views["Views: Home · Planner · Goals · AI Assistant · My Life · Profile"]
        Ctx["LifeOSContext (Auth Gate, 15 Live Subscriptions, CRUD, Action Applier)"]
        ApiClient["API Client (src/lib/api.ts)"]
        SW["Service Worker (vite-plugin-pwa — shell/fonts only, /api/* NetworkOnly)"]
    end

    subgraph Backend["Express Server (server.ts, Port 3000)"]
        Middleware["JSON Parser (1 MB) · Rate Limiter (per-IP) · VITE_NOOP_CLIENT (dev)"]
        Routes["Endpoints: /api/health · /api/ai/chat · summarize-conversation · daily-briefing · decompose-goal · suggest-meals · weekly-review"]
        Orch["server/ai.ts: Intent Detection · Fast Paths · Relevance Slicer · Zod Schemas · GeminiProvider"]
    end

    subgraph Cloud["External Cloud Services"]
        FBAuth["Firebase Authentication (Google Sign-In)"]
        FS["Cloud Firestore (ai-studio-962de701-7736-4018-b684-a3afba82f43f)"]
        Gemini["Gemini Interactions API (gemini-3.5-flash-lite default)"]
    end

    Shell --> Views
    Views <--> Ctx
    Views --> ApiClient
    Ctx <--> FBAuth
    Ctx <-->|"Owner-scoped real-time sync (firestore.rules)"| FS
    Views -.->|"Active thread messages subcollection listener"| FS
    ApiClient -->|"POST /api/ai/* (JSON + sliced context)"| Middleware --> Routes --> Orch
    Orch -->|"Server-side GEMINI_API_KEY, store: false"| Gemini
    Gemini -->|"Structured JSON + proposedActions"| Orch --> ApiClient
    SW -.->|"Offline shell & font caching"| Shell
```

**Trust Boundary Summary:**
- The browser communicates directly with Firebase Auth and Cloud Firestore using owner-scoped security rules.
- The Express server holds `GEMINI_API_KEY`, has **no Firebase credentials**, and cannot read or write Firestore directly.
- All AI mutations originate in the browser only after the user explicitly approves proposed actions.

---

## 4. Major Components & Code Architecture

### 4.1 Frontend Layers (`src/`)

| Layer | File(s) | Responsibility |
| --- | --- | --- |
| **Entry & Styling** | `src/main.tsx`, `src/index.css`, `index.html` | Mounts React root, loads Tailwind v4 styles, fonts, and PWA meta tags. |
| **App Shell** | `src/App.tsx` | Wraps tree with `ErrorBoundary` and `LifeOSProvider`. Handles auth/loading skeleton, signed-out landing gate, 5-tab mobile bottom nav, grouped desktop sidebar, floating AI button, theme toggle, `⌘K`/`Ctrl+K` quick search, and reminders drawer. |
| **State & Data Facade** | `src/context/LifeOSContext.tsx` | Single state boundary for Firebase Auth state, profile bootstrap, 15 bounded real-time Firestore listeners (`onSnapshot`), CRUD mutations, recurring-task spawning, habit streak calculation, AI context assembly, batch action approval (`applyProposedActions`), sample seeding/cleanup, and JSON export. |
| **Shared Types & Helpers** | `src/types/lifeos.ts` | Defines all TypeScript domain entities, navigation/module enums, AI response/action contracts, date/recurrence helpers, ID generator, and asset path map (`LIFE_ASSETS`). |
| **Libraries** | `src/lib/firebase.ts`, `src/lib/api.ts`, `src/lib/demoSeed.ts` | Firebase SDK initialization + structured Firestore error helper; typed `fetch` wrappers for `/api/ai/*`; user-triggered `isDemo: true` workspace seeder. |
| **Hooks** | `src/hooks/useOnlineStatus.ts`, `src/hooks/usePWAInstall.ts` | Tracks `navigator.onLine` status and manages Android/Chromium `beforeinstallprompt` + iOS standalone installation detection. |
| **Shared UI Components** | `src/components/*.tsx` | `AuthLanding`, `ErrorBoundary`, `FormattedMessage` (safe markdown-subset renderer), `GlobalSearchModal` (cross-module instant search), `NotificationsDrawer` + `useWorkspaceAlerts` (overdue/overlap/event/habit alerts), `OfflineIndicator`, `PWAInstallButton`. |

### 4.2 Domain Views (`src/components/views/`)

| View | Responsibility |
| --- | --- |
| `HomeView.tsx` | Personalized greeting, quick actions, on-demand AI Daily Briefing, top 3 priorities, today's timeline, conflict warnings, habit check-ins, active goal progress, upcoming events, latest mood, and Recharts life-balance chart. |
| `PlannerView.tsx` | Day/week/month schedule views, date scroller, task CRUD modal with recurring rules, subtasks & confirmed-appointment flag, overlap highlighting, and 7-day habit tracker. |
| `GoalsView.tsx` | Category filters, SVG progress rings, planned-vs-actual pace calculation, milestone toggling with auto-progress, and AI Goal Engine decomposition modal. |
| `AssistantView.tsx` | Multi-thread chat history with search/rename/delete, real-time messages listener for the active conversation, safe formatted replies, domain badges, selective checkbox approval/dismissal of `proposedActions`, retry on error, and background rolling conversation summarization. |
| `MyLifeView.tsx` | Six integrated modules: **Career**, **Fitness & Recovery** (with sleep/energy chart), **Nutrition & AI Cooking Assistant** (pantry, meals, grocery list, recipe generator), **Personal Care**, **Finance** (budget tracking + category breakdown), and **Personal Life** (mood-tracked journal + important dates). |
| `ProfileView.tsx` | Profile, career, diet/allergy, schedule & quiet-hours settings, notification cadence, on-demand Weekly AI Progress Report, searchable/editable AI Memory manager, theme toggle, PWA install trigger, JSON export, sample-data cleanup, and sign-out. |

### 4.3 Backend & AI Orchestration (`server.ts`, `server/ai.ts`)

`server.ts` runs Express on port `3000` (or `process.env.PORT`), attaches Vite middleware in development (`hmr: false, ws: false`, plus a no-op `/@vite/client` shim to prevent proxy WebSocket errors), and serves `dist/` with SPA fallback in production.

| Endpoint | Method | Rate Limit (IP/min) | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | — | Service liveness check (`{ status: "ok", service: "life-os-ai" }`). |
| `/api/ai/chat` | `POST` | 25 | Life Coordinator coordinating across 8 domains (`Scheduling`, `Goal Planning`, `Career Coaching`, `Fitness & Recovery`, `Nutrition & Cooking`, `Personal Care`, `Finance`, `Life Analytics`). Uses deterministic fast paths where applicable; otherwise calls Gemini and returns `{ reply, intent, agents, proposedActions, modelUsed, provider }`. |
| `/api/ai/summarize-conversation` | `POST` | 15 | Produces a rolling conversation summary (`<= 750` chars) to keep multi-turn chat prompts compact. |
| `/api/ai/daily-briefing` | `POST` | 15 | Combines tasks, overdue items, goals, habits, events, mood, and sleep logs into `{ headline, priorities, conflicts, suggestions }`. |
| `/api/ai/decompose-goal` | `POST` | 15 | Breaks a high-level goal into `{ rationale, milestones, weeklyObjectives, dailyTasks }`. |
| `/api/ai/suggest-meals` | `POST` | 15 | Returns practical recipes from pantry/custom ingredients respecting prep time, diet, and strict allergy exclusions. |
| `/api/ai/weekly-review` | `POST` | 10 | Compares planned vs. actual progress strictly from logged data (`{ summary, wins, gaps, nextWeekFocus }`). |

**AI Orchestration Strategy (`server/ai.ts`):**
- Uses a single structured `ai.interactions.create` call (`store: false`, `User-Agent: 'aistudio-build'`) rather than 8 separate agent microservices, keeping latency low and reasoning unified across domains.
- Default model is **`gemini-3.5-flash-lite`** (fast, reliable, free-tier friendly; overridable via `GEMINI_MODEL`).
- Enforces `REQUEST_TIMEOUT_MS = 20_000` with `maxRetries: 0` on the SDK client and a single guarded retry only on transient `5xx`/`ECONNRESET`/`fetch failed` errors (never retrying `429`, `401/403`, `400`, `404`, or timeouts).
- Detects user intent (`detectIntent`), handles simple read-only lookups (`list_tasks`, `list_habits`) with zero API calls (`tryDeterministicReply`), slices workspace context by relevance (`buildRelevantContextJson`), and computes grounded aggregate counts (`buildCrossModuleMetrics`).

---

## 5. Data Architecture (Cloud Firestore)

All personal records are isolated under `/users/{userId}` (schema contract in [firebase-blueprint.json](./firebase-blueprint.json)):

```text
/users/{userId}                                 # UserProfile & preferences
  ├── /goals/{goalId}                           # Goals with bounded milestones (<=16)
  ├── /tasks/{taskId}                           # Time-blocked tasks, subtasks (<=12), recurring & confirmed flags
  ├── /habits/{habitId}                         # Recurring habits with completedDates (<=120) & streaks
  ├── /careerItems/{itemId}                     # Skills, certifications, projects, applications, interviews, resume
  ├── /workouts/{workoutId}                     # Workout history (immutable after create)
  ├── /bodyLogs/{logId}                         # Weight, sleep hours, energy (immutable after create)
  ├── /meals/{mealId}                           # Meal plans & favorites
  ├── /pantryItems/{itemId}                     # Pantry stock tracking
  ├── /groceryItems/{itemId}                    # Shopping checklist
  ├── /careRoutines/{routineId}                 # Morning/evening/weekly self-care routines
  ├── /expenses/{expenseId}                     # Expenses, bills, subscriptions, savings (immutable after create)
  ├── /journalEntries/{entryId}                 # Journal, gratitude, reflections & mood (immutable after create)
  ├── /personalEvents/{eventId}                 # Birthdays, anniversaries, gatherings, travel (immutable after create)
  ├── /memories/{memoryId}                      # User-editable persistent AI memories
  └── /conversations/{convId}                   # Chat thread metadata & rolling summary
        └── /messages/{msgId}                   # Messages & pending/approved/dismissed action proposals
```

---

## 6. Key System Flows

### 6.1 Authentication & Real-Time Subscription Flow

```mermaid
sequenceDiagram
    participant B as Browser / AppShell
    participant FA as Firebase Auth
    participant Ctx as LifeOSProvider
    participant FS as Cloud Firestore

    B->>FA: Google sign-in (signInWithPopup)
    FA-->>Ctx: onAuthStateChanged(user)
    Ctx->>FS: getDoc users/{uid} (create default profile if missing)
    Ctx->>FS: Attach 15 bounded onSnapshot listeners (where ownerId == uid)
    FS-->>Ctx: Real-time snapshots
    Ctx-->>B: Typed React domain arrays
```

Mutations write directly to Firestore; listeners update UI state reactively. All listeners unsubscribe when `uid` changes or `LifeOSProvider` unmounts.

### 6.2 AI Chat & Approval-First Action Flow

```mermaid
sequenceDiagram
    participant V as AssistantView
    participant Ctx as LifeOSContext
    participant API as Express (/api/ai/chat)
    participant AI as server/ai.ts + Gemini
    participant FS as Cloud Firestore

    V->>FS: Persist user message (actionsStatus: "none")
    V->>Ctx: buildAiContext() (strips timestamps/ownerId, respects memoryEnabled)
    V->>API: POST message + last 8 messages + summary + context
    API->>API: Rate-limit + Zod validate
    API->>AI: detectIntent() -> deterministic reply OR slice context + GeminiProvider
    AI-->>API: Validated { reply, intent, agents, proposedActions }
    API-->>V: JSON response
    V->>FS: Persist assistant message (actionsStatus: "pending" if actions exist)
    opt Every 6 messages
        V->>API: POST /api/ai/summarize-conversation (non-blocking)
        V->>FS: Update conversation.summary
    end
    Note over V,FS: User reviews checkboxes & clicks Approve & Save
    V->>Ctx: applyProposedActions(selectedActions)
    Ctx->>FS: Write approved records to target subcollections
    V->>FS: Update message actionsStatus -> "approved"
```

Supported `proposedActions`: `create_task`, `create_goal`, `create_habit`, `create_workout`, `create_meal`, `create_grocery`, `create_career_item`, `create_memory`, and `reschedule_task`.

---

## 7. Security & Privacy Architecture

1. **Authentication:** Google Sign-In via Firebase Auth (`signInWithPopup`, `prompt: 'select_account'`).
2. **Firestore Security Rules (`firestore.rules`):**
   - Global default-deny catch-all at root.
   - Owner-only access (`request.auth.uid == userId` + `ownerId == request.auth.uid`) on every document and list query.
   - Write operations require `request.auth.token.email_verified == true`.
   - Strict `hasAll`/`hasOnly` allowlists on create, `affectedKeys().hasOnly(...)` on update, immutable `ownerId`/`createdAt`, server-time verification (`request.time`), explicit string/number/array bounds, enum checks, ID regex validation (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and parent existence checks on conversation messages.
3. **API Security:** `GEMINI_API_KEY` stays strictly server-side; `express.json({ limit: '1mb' })`; Zod validation on every request and AI output; per-IP in-memory rate limiting with periodic map pruning; `x-powered-by` disabled; safe error mapping without leaking credentials or stack traces.
4. **Safe Rendering:** React JSX bindings everywhere; `FormattedMessage.tsx` parses a minimal markdown subset into React elements without raw HTML injection.
5. **Offline Cache Hygiene:** Workbox caches static shell, images, and Google Fonts only; `/api/*` uses `NetworkOnly`.
6. **User Controls:** Full JSON export, one-click `isDemo` cleanup, individual memory edit/delete, and `memoryEnabled` toggle.

See [security_spec.md](./security_spec.md) for the data invariants and "Dirty Dozen" attack payloads.

---

## 8. PWA & Offline Behavior

Configured in [vite.config.ts](./vite.config.ts) via `vite-plugin-pwa`:
- Standalone portrait manifest (`LIFE OS AI`, `theme_color: #0B1020`, `background_color: #0B0F1A`) with 192px, 512px, and maskable icons.
- `registerType: 'autoUpdate'` service worker with `maximumFileSizeToCacheInBytes: 6 MiB`.
- `globPatterns` precaches app JS/CSS/HTML/icons/images; `/api/*` is explicitly excluded from `navigateFallback` and routed `NetworkOnly`.
- Google Fonts use `CacheFirst` (365-day expiration, max 10 entries per cache).
- `useOnlineStatus` + `OfflineIndicator` surface connectivity changes; `usePWAInstall` + `PWAInstallButton` handle install prompts.

---

## 9. Scalability, Quotas & Roadmap

| Area | Current Behavior | Scaling Path |
| --- | --- | --- |
| **Firestore Quotas** | 15 bounded `onSnapshot` listeners per signed-in user (+1 for active chat thread). | Upgrade to Blaze pay-as-you-go; move secondary tabs (`Career`, `Fitness`, `Nutrition`, `Finance`, `Journal`) to on-demand `getDocs` + pagination (`startAfter`). |
| **Gemini API** | Shared `GEMINI_API_KEY`, default `gemini-3.5-flash-lite`, deterministic fast paths, relevance context slicing, rolling conversation summaries. | Attach a billing-enabled key for higher RPM/TPM; optionally override `GEMINI_MODEL` for heavier planning tiers. |
| **Rate Limiting & Server Auth** | In-memory per-IP map inside `server.ts`. | Verify Firebase ID tokens (`Authorization: Bearer <token>`) server-side and migrate rate limits to Redis / per-UID buckets for multi-instance deployment. |
| **Notifications** | Client-side computed drawer alerts (`useWorkspaceAlerts`). | Add Web Push / scheduled background reminders honoring `quietHoursStart` / `quietHoursEnd`. |
| **Testing** | TypeScript (`tsc --noEmit`), Vite build, and Firestore rules ESLint checks. | Add automated `firestore.rules` emulator test suite covering all cases in `security_spec.md`. |

---

## 10. Deployment View

1. Install dependencies: `npm install` (or `bun install`).
2. Configure server env vars: `GEMINI_API_KEY` (required), `PORT` (default `3000`), `GEMINI_MODEL` (optional override), `NODE_ENV=production`.
3. Configure `firebase-applet-config.json` for the target Firebase project and deploy `firestore.rules`.
4. Ensure authorized domains in Firebase Auth include the deployment origin (and `localhost` for local runs).
5. Build client assets with `npm run build` (copies `src/assets/` into `dist/src/assets/`).
6. Start the Express server (`npm start` / `node server.ts` or `tsx server.ts` depending on Node TS runtime) exposing port `3000` (or `PORT`).

---

## 11. Repository Structure

```text
├── .env.example                      # Environment variable template
├── eslint.config.js                  # ESLint config (includes Firebase security rules plugin)
├── firebase-applet-config.json       # Firebase web config & Firestore database ID
├── firebase-blueprint.json           # Schema IR for all 17 Firestore entities & paths
├── firestore.rules                   # Deployed owner-scoped Firestore security rules
├── HLD.md                            # Consolidated High-Level Design (this document)
├── LLD.md                            # Detailed Low-Level Design document
├── index.html                        # HTML entry point, fonts, PWA meta tags
├── metadata.json                     # App metadata and capabilities
├── package.json                      # Scripts and dependencies
├── public/                           # PWA icons (192, 512, maskable, apple-touch-icon, icon.svg)
├── README.md                         # Setup & local run guide
├── security_spec.md                  # Security invariants & Dirty Dozen attack payloads
├── server.ts                         # Express API server, middleware, Vite dev shim, static serving
├── server/
│   └── ai.ts                         # GeminiProvider, Zod schemas, intents, fast paths, context slicer
├── tsconfig.json                     # TypeScript configuration
├── vite.config.ts                    # Vite 8 + Tailwind v4 + VitePWA + asset copy plugin
└── src/
    ├── App.tsx                       # AppShell, navigation, global modals, floating AI button
    ├── index.css                     # Tailwind CSS v4 global stylesheet
    ├── main.tsx                      # React root mount
    ├── assets/images/                # Generated visual assets
    ├── components/
    │   ├── AuthLanding.tsx           # Signed-out Google sign-in screen
    │   ├── ErrorBoundary.tsx         # Runtime error boundary with reload recovery
    │   ├── FormattedMessage.tsx      # Safe inline markdown renderer for AI replies
    │   ├── GlobalSearchModal.tsx     # ⌘K / Ctrl+K cross-module workspace search
    │   ├── NotificationsDrawer.tsx   # Reminders drawer & useWorkspaceAlerts hook
    │   ├── OfflineIndicator.tsx      # Offline status banner
    │   ├── PWAInstallButton.tsx      # Install prompt (Android/Chromium) & iOS instructions
    │   └── views/
    │       ├── AssistantView.tsx     # Multi-thread AI chat & selective action approval
    │       ├── GoalsView.tsx         # Goal tracking, pace, milestones & AI decomposition
    │       ├── HomeView.tsx          # Command dashboard, briefing, balance chart
    │       ├── MyLifeView.tsx        # Career, Fitness, Nutrition, Care, Finance, Personal
    │       ├── PlannerView.tsx       # Day/week/month scheduler & 7-day habit tracker
    │       └── ProfileView.tsx       # Preferences, weekly review, AI memory & data tools
    ├── context/
    │   └── LifeOSContext.tsx         # Auth, 15 Firestore listeners, CRUD, action applier
    ├── hooks/
    │   ├── useOnlineStatus.ts        # Network connectivity hook
    │   └── usePWAInstall.ts          # PWA install lifecycle hook
    ├── lib/
    │   ├── api.ts                    # Typed fetch client for /api/ai/*
    │   ├── demoSeed.ts               # Sample workspace seeder (isDemo: true)
    │   └── firebase.ts               # Firebase init, OperationType & error logger
    └── types/
        └── lifeos.ts                 # Shared domain types, date/ID helpers & LIFE_ASSETS
```
