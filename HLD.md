# LIFE OS AI — High-Level Design (HLD)

## 1. Executive Summary
**LIFE OS AI** is a mobile-first, installable Progressive Web App (PWA) designed to act as a **Personal AI Chief of Staff**. Instead of functioning solely as a task list or a standalone chatbot, it connects daily scheduling, long-term goals, recurring habits, career development, fitness, nutrition, personal care, finance, and personal reflections around a shared, user-owned data store and an approval-first Gemini orchestration layer.

---

## 2. Core Architectural Principles
1. **Three Independent but Connected Layers**
   - **Presentation & Local Intelligence Layer (React 19 + Vite + PWA):** Renders mobile-first (Android bottom navigation) and desktop (sidebar) views, handles theme state, runs instant client-side calculations (time-block conflict detection, habit streaks, life-balance scores, budget progress), and caches static app assets safely for offline access.
   - **Life Data Platform (Firebase Auth + Cloud Firestore):** Persists all user records privately under `/users/{userId}/...` with strict owner-only security rules (`firestore.rules`).
   - **AI Intelligence Layer (Express + Gemini API):** Runs strictly on the server (`server.ts`) behind `/api/ai/*` endpoints. Keeps `GEMINI_API_KEY` out of the browser, grounds prompts in real user records, and proposes structured changes that require explicit user approval before saving.
2. **Human-in-the-Loop Safety:** AI never silently overwrites confirmed appointments, creates financial transactions, or saves unsolicited edits. All proposed mutations return as reviewable cards (**Approve & Save** / **Dismiss**).
3. **Transparent Memory & Honest Grounding:** Users can view, add, delete, or disable persistent AI memories at any time. Sample/demo records are explicitly tagged (`isDemo: true`) so neither the UI nor the AI confuses sample data with actual activity.

---

## 3. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Browser / Android PWA (React 19 + Vite + Tailwind v4)"]
        UI["Views: Home · Planner · Goals · AI Assistant · My Life · Profile"]
        Ctx["LifeOSContext (Auth Gate, State, CRUD, Action Applier)"]
        SW["Service Worker (vite-plugin-pwa — caches shell only, skips /api/*)"]
    end

    subgraph Backend["Express Server (server.ts, Port 3000)"]
        API["REST Endpoints: /api/ai/chat · daily-briefing · decompose-goal · suggest-meals · weekly-review · /api/health"]
        RL["In-Memory Per-IP Rate Limiter + Zod Validation"]
        Orch["Life Coordinator Orchestrator (@google/genai Interactions API)"]
    end

    subgraph Cloud["External Cloud Services"]
        FBAuth["Firebase Authentication (Google Sign-In)"]
        FS["Cloud Firestore (Database: ai-studio-962de701-7736-4018-b684-a3afba82f43f)"]
        Gemini["Gemini Model (gemini-helium)"]
    end

    UI <--> Ctx
    Ctx <--> FBAuth
    Ctx <-->|"Owner-scoped reads/writes (firestore.rules)"| FS
    UI -->|"POST JSON + live context"| API
    API --> RL --> Orch -->|"Server-side GEMINI_API_KEY"| Gemini
    Gemini -->|"Structured JSON + proposedActions"| Orch --> UI
    SW -.->|"Offline shell"| UI
```

---

## 4. Component & Module Design

### 4.1 Frontend Modules (`src/`)
| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | Responsive shell: 5-tab mobile bottom nav (`Home`, `Planner`, `Goals`, `AI`, `My Life`), desktop sidebar, floating AI button, dark/light theme switcher, auth gate. |
| `src/context/LifeOSContext.tsx` | Centralized state provider: Google sign-in via `signInWithPopup`, user profile initialization, bounded Firestore listeners (`limit()`), CRUD operations, AI context builder, JSON export, and batch approval of AI `proposedActions`. |
| `src/lib/firebase.ts` | Firebase SDK initialization using explicit `firestoreDatabaseId` from `firebase-applet-config.json`, startup connectivity probe, and structured `handleFirestoreError` logging. |
| `src/lib/api.ts` | Typed HTTP client wrappers for `/api/ai/*`. Never imports `@google/genai` or handles API keys. |
| `src/lib/demoSeed.ts` | User-triggered sample workspace loader (`isDemo: true`) across goals, tasks, habits, career, pantry, care, and finance. |
| `src/components/views/HomeView.tsx` | Hero greeting, quick actions, on-demand AI Daily Briefing, top 3 priorities, today's timeline, daily habit check-in, active goals, and Recharts life-balance bar chart. |
| `src/components/views/PlannerView.tsx` | Day/week/month filtering, horizontal date scroller, task CRUD modal with recurring & confirmed-appointment flags, overlap conflict detection, and 7-day habit tracker. |
| `src/components/views/GoalsView.tsx` | Category filters, SVG progress rings, milestone toggling with auto-calculated progress, and AI Goal Engine decomposition modal. |
| `src/components/views/AssistantView.tsx` | Persistent multi-thread chat with the Gemini Life Coordinator, domain attribution, quick commands, and approval-first action cards. |
| `src/components/views/MyLifeView.tsx` | Six life modules: Career, Fitness & Recovery, Nutrition & AI Cooking Assistant, Personal Care, Finance (budget + category pie chart), and Personal Life (journal + important dates). |
| `src/components/views/ProfileView.tsx` | Profile/diet/allergy/schedule defaults, quiet hours, reminder cadence, Weekly AI Progress Report, editable AI Memory manager, theme toggle, PWA install trigger, JSON export, sample-data cleanup, sign-out. |
| `src/components/PWAInstallButton.tsx` | Handles `beforeinstallprompt` on Android/Chromium and displays Safari Add to Home Screen instructions on iOS; hides in standalone mode. |
| `src/components/OfflineIndicator.tsx` | Displays a non-intrusive banner when `navigator.onLine` becomes `false`. |
| `src/components/ErrorBoundary.tsx` | Catches runtime errors cleanly with a reload fallback. |

### 4.2 Backend Server (`server.ts`)
Runs Express on port `3000`, mounting Vite in middleware mode during development (`hmr: false, ws: false` for proxy compatibility) and serving compiled static assets from `dist/` in production.

| Endpoint | Method | Rate Limit (per IP/min) | Purpose |
| --- | --- | --- | --- |
| `/api/health` | `GET` | — | Health check returning `{ status: "ok", service: "life-os-ai" }`. |
| `/api/ai/chat` | `POST` | 25 | Central Life Coordinator coordinating across 8 specialized domains (`Scheduling`, `Goal Planning`, `Career Coach`, `Fitness`, `Nutrition`, `Personal Care`, `Finance`, `Life Analytics`). Returns `{ reply, agents, proposedActions }`. |
| `/api/ai/daily-briefing` | `POST` | 15 | Generates today's headline, top priorities, detected conflicts, and cross-module suggestions. |
| `/api/ai/decompose-goal` | `POST` | 15 | Breaks a high-level goal into rationale, editable milestones, weekly objectives, and starter daily tasks. |
| `/api/ai/suggest-meals` | `POST` | 15 | Suggests recipes from pantry/custom ingredients respecting cooking time, diet preferences, and strictly avoiding listed allergies. |
| `/api/ai/weekly-review` | `POST` | 10 | Produces an honest progress summary (`summary`, `wins`, `gaps`, `nextWeekFocus`) strictly from logged data. |

> **AI Orchestration Choice:** Rather than deploying 8 separate microservices, LIFE OS AI uses a single structured Gemini orchestration call (`ai.interactions.create` with `store: false`, `model: 'gemini-helium'`, and JSON schema output) that reasons across all relevant domains with lower latency, simpler debugging, and shared context.

---

## 5. Data Architecture (Cloud Firestore)

All data is strictly isolated per authenticated user under `/users/{userId}` (schema contract tracked in `firebase-blueprint.json`):

```text
/users/{userId}                                 # UserProfile & preferences
  ├── /goals/{goalId}                           # Goals with bounded milestones array (<=16)
  ├── /tasks/{taskId}                           # Tasks, time blocks, recurring & confirmed flags
  ├── /habits/{habitId}                         # Recurring habits with completedDates (<=120)
  ├── /careerItems/{itemId}                     # Skills, certifications, projects, applications
  ├── /workouts/{workoutId}                     # Workout history (immutable after creation)
  ├── /bodyLogs/{logId}                         # Weight, sleep hours, energy (immutable)
  ├── /meals/{mealId}                           # Meal plans & favorites
  ├── /pantryItems/{itemId}                     # Pantry stock tracking
  ├── /groceryItems/{itemId}                    # Shopping checklist
  ├── /careRoutines/{routineId}                 # Morning/evening/weekly self-care routines
  ├── /expenses/{expenseId}                     # Expenses, bills, subscriptions, savings (immutable)
  ├── /journalEntries/{entryId}                 # Journal, gratitude, reflections (immutable)
  ├── /personalEvents/{eventId}                 # Birthdays, anniversaries, reminders (immutable)
  ├── /memories/{memoryId}                      # User-editable persistent AI memories
  └── /conversations/{convId}                   # Chat threads
        └── /messages/{msgId}                   # Messages & pending/approved/dismissed actions
```

### Data Flow: AI Proposed Action Approval
1. User sends a command in `AssistantView` (e.g., *"Schedule workouts three days per week"*).
2. Frontend attaches compact user context from `buildAiContext()` (strips Firestore timestamps and omits memories if `memoryEnabled === false`).
3. `POST /api/ai/chat` returns prose explanation plus structured `proposedActions`.
4. Message is persisted in Firestore with `actionsStatus: "pending"`.
5. Only when the user clicks **Approve & Save**, `applyProposedActions()` writes the approved items into the user's Firestore subcollections and updates `actionsStatus` to `"approved"`.

---

## 6. Security & Privacy Architecture
1. **Authentication:** Google Sign-In via Firebase Authentication (`signInWithPopup`).
2. **Firestore Security Rules (`firestore.rules`):**
   - Default-deny global catch-all at top.
   - Owner-only access (`request.auth.uid == userId`) on every document and list query (zero blanket reads).
   - Write operations require `request.auth.token.email_verified == true`.
   - Document IDs validated with `^[a-zA-Z0-9_\-]+$` (<= 128 chars).
   - Strict `hasAll` / `hasOnly` allowlists on create and `affectedKeys().hasOnly(...)` on update.
   - Explicit string/array/number bounds and enum checks via reusable `isValid*()` helpers.
   - Immutable `ownerId` and `createdAt`, server-verified timestamps (`request.time`), and parent existence check (`exists()`/`get()`) on conversation messages.
3. **API Key Isolation:** `GEMINI_API_KEY` is read exclusively from `process.env` in `server.ts`. It is never bundled into client assets or exposed in UI inputs.
4. **Input Validation & Safe Rendering:** All API request bodies are validated with `zod`; React safe bindings are used everywhere without raw HTML injection.
5. **Offline Cache Hygiene:** Workbox caches static shell/fonts/images only. All `/api/*` endpoints use `NetworkOnly` so private AI responses are never cached in the Service Worker.
6. **User Data Controls:** Full JSON export, one-click removal of `isDemo: true` sample records, individual memory deletion, and toggle to disable AI memory collection.

---

## 7. Scalability, Quotas & Future Roadmap

### Current Limits to Plan For
| Resource | Current Behavior | Scaling Path |
| --- | --- | --- |
| **Firestore (Spark vs Blaze)** | Free tier caps reset midnight Pacific (50k reads / 40k writes / 50k real-time updates per day on Enterprise Edition). | Upgrade Firebase project to **Blaze (pay-as-you-go)** for automatic storage & traffic scaling. |
| **Live Listeners** | `LifeOSContext` subscribes to 15 bounded `onSnapshot` listeners per signed-in user. | Switch secondary tabs (`Career`, `Fitness`, `Nutrition`, `Finance`, `Journal`) to on-demand `getDocs` fetches to cut read/update units drastically. |
| **Gemini API Quota** | Shared server-side key (`GEMINI_API_KEY`). | Attach a billing-enabled Gemini API key with higher RPM/TPM limits for multi-user deployments. |
| **Rate Limiting** | In-memory per-IP limiter inside `server.ts`. | Verify Firebase ID tokens server-side and move rate limiting to Redis / per-user UID buckets across multiple server instances. |

### Recommended Next Enhancements
- Per-user server authentication (`Authorization: Bearer <idToken>`) and Redis-backed rate limiting.
- On-demand Firestore fetching with client caching & pagination (`startAfter`).
- Web Push / scheduled reminders respecting user `quietHoursStart` / `quietHoursEnd`.
- Server-side multi-step function calling loop for richer calendar rescheduling checks.
- Automated `firestore.rules.test.ts` emulator suite matching `security_spec.md`.

---

## 8. Repository Structure

```text
├── .env.example                 # Environment variable placeholders
├── eslint.config.js             # ESLint config with Firebase security rules plugin
├── firebase-applet-config.json  # Firebase web app configuration
├── firebase-blueprint.json      # Schema IR for Firestore entities & paths
├── firestore.rules              # Deployed Firestore security rules
├── HLD.md                       # This High-Level Design document
├── index.html                   # HTML entry point, fonts, and PWA meta tags
├── metadata.json                # App metadata and capabilities
├── package.json                 # Scripts and dependencies
├── public/                      # PWA icons (192, 512, maskable, apple-touch-icon, icon.svg)
├── README.md                    # Setup & local run guide
├── security_spec.md             # Security invariants & test scenarios
├── server.ts                    # Express server + Gemini AI Life Coordinator API
├── tsconfig.json                # TypeScript configuration
├── vite.config.ts               # Vite + Tailwind v4 + VitePWA config
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── assets/images/           # Generated visual assets
    ├── components/
    │   ├── AuthLanding.tsx
    │   ├── ErrorBoundary.tsx
    │   ├── OfflineIndicator.tsx
    │   ├── PWAInstallButton.tsx
    │   └── views/
    │       ├── AssistantView.tsx
    │       ├── GoalsView.tsx
    │       ├── HomeView.tsx
    │       ├── MyLifeView.tsx
    │       ├── PlannerView.tsx
    │       └── ProfileView.tsx
    ├── context/LifeOSContext.tsx
    ├── hooks/
    │   ├── useOnlineStatus.ts
    │   └── usePWAInstall.ts
    ├── lib/
    │   ├── api.ts
    │   ├── demoSeed.ts
    │   ├── firebase.ts
    │   └── ...
    └── types/lifeos.ts
```
