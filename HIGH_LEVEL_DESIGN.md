# LIFE OS AI — High-Level Design

## 1. Purpose

LIFE OS AI is a personal operating system for planning and reflection. It combines
domain-specific records (goals, tasks, habits, career, fitness, nutrition, care,
finance, and personal events) with Gemini-powered coordination, while keeping personal
records isolated to the signed-in Firebase user.

## 2. Goals

- Provide one responsive workspace for everyday planning and long-term goals.
- Keep Firestore as the source of truth for personal records.
- Deliver real-time updates across browser sessions and devices.
- Add AI guidance without silently mutating user data.
- Enforce owner-only access and input validation at the Firestore boundary.
- Support installation and offline shell behavior as a PWA.

## 3. System Context

```mermaid
flowchart LR
    U[User] --> R[React PWA]
    R --> FA[Firebase Auth]
    R --> FS[Firestore]
    R -->|POST /api/ai/*| E[Express API]
    E --> G[Gemini API]
```

The browser connects directly to Firebase for authentication and data operations. AI
requests go through Express so API credentials and server-side prompt orchestration are
not exposed to the browser.

## 4. Major Components

### 4.1 Application Shell

[src/App.tsx](./src/App.tsx) owns active-tab and active-life-module UI state. It:

- waits for Firebase authentication and initial profile loading;
- renders the signed-out landing page when no user exists;
- provides desktop sidebar and mobile bottom navigation;
- swaps among Home, Planner, Goals, Assistant, My Life, and Profile views;
- wraps the complete application with `LifeOSProvider` and `ErrorBoundary`.

### 4.2 LifeOSProvider

[src/context/LifeOSContext.tsx](./src/context/LifeOSContext.tsx) is the central application
state and data facade. It:

- subscribes to Firebase auth state;
- creates a default user profile for the first sign-in;
- maintains typed arrays for each domain;
- attaches bounded, owner-filtered real-time Firestore subscriptions;
- exposes add, update, delete, toggle, and theme operations;
- creates conversations and stores AI messages;
- builds a sanitized AI context;
- applies approved AI proposed actions;
- exports personal data as JSON.

UI components call context methods instead of embedding Firestore logic.

### 4.3 Domain Views

| View | Responsibility |
| --- | --- |
| Home | Dashboard metrics, today's tasks, habits, conflicts, and daily briefing |
| Planner | Day/week/month task scheduling, filters, recurrence, and appointment editing |
| Goals | Goal creation, progress, milestones, and AI goal decomposition |
| Assistant | Conversations, Gemini chat, proposed actions, approval, and dismissal |
| My Life | Career, fitness, nutrition/pantry/grocery, care, finance, journal, and events |
| Profile | Profile preferences, memory controls, export, demo cleanup, and sign-out |
| AuthLanding | Google sign-in and authentication error feedback |

### 4.4 API Client

[src/lib/api.ts](./src/lib/api.ts) performs typed `POST` calls to:

- `/api/ai/chat`
- `/api/ai/daily-briefing`
- `/api/ai/decompose-goal`
- `/api/ai/suggest-meals`
- `/api/ai/weekly-review`

It converts non-2xx responses into errors and accepts structured response types from
[src/types/lifeos.ts](./src/types/lifeos.ts).

### 4.5 Express and Gemini Server

[server.ts](./server.ts) provides the API and server runtime. It:

- validates request bodies with Zod;
- enforces per-IP rate limits;
- summarizes and bounds AI context;
- sends domain-specific prompts to Gemini;
- requests structured JSON output;
- maps Gemini/API errors to safe HTTP responses;
- runs Vite middleware in development;
- serves `dist/` and the SPA fallback in production.

The configured model is `gemini-helium`.

## 5. Data Model

Personal data is partitioned under each authenticated user:

```text
users/{uid}
  profile fields
  goals/{goalId}
  tasks/{taskId}
  habits/{habitId}
  careerItems/{itemId}
  workouts/{workoutId}
  bodyLogs/{logId}
  meals/{mealId}
  pantryItems/{itemId}
  groceryItems/{itemId}
  careRoutines/{routineId}
  expenses/{expenseId}
  journalEntries/{entryId}
  personalEvents/{eventId}
  memories/{memoryId}
  conversations/{conversationId}
    messages/{messageId}
```

Each record carries `ownerId` and a relevant domain payload. Shared domain interfaces are
defined in [src/types/lifeos.ts](./src/types/lifeos.ts). Server timestamps are produced by
Firestore for supported creates and updates.

## 6. Authentication and Authorization Flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant FA as Firebase Auth
    participant FP as LifeOSProvider
    participant FS as Firestore

    B->>FA: Google sign-in
    FA-->>FP: Auth state and user
    FP->>FS: Get or create users/{uid}
    FP->>FS: Subscribe to owner-scoped collections
    FS-->>FP: Real-time snapshots
    FP-->>B: Typed domain state
```

All write paths require a verified owner. `firestore.rules` additionally validates field
types, field lengths, enum values, document IDs, timestamps, and complete/immutable fields.
The rules deny the root by default and then allow only named user subtrees.

## 7. AI Chat Flow

```mermaid
sequenceDiagram
    participant V as AssistantView
    participant C as LifeOSContext
    participant A as Express API
    participant G as Gemini
    participant F as Firestore

    V->>C: Build recent conversation and workspace context
    V->>A: POST /api/ai/chat
    A->>A: Validate and rate-limit
    A->>G: Send grounded prompt
    G-->>A: Structured reply and proposed actions
    A-->>V: JSON response
    V->>F: Store user and assistant messages
    V->>V: Await user approval
    V->>C: Apply approved proposed actions
    C->>F: Create domain records
```

Proposed actions include tasks, goals, habits, workouts, meals, groceries, career items,
memories, and task rescheduling. The server only generates suggestions; it cannot apply
browser-side changes until the user approves them.

## 8. Real-Time Data Flow

[src/context/LifeOSContext.tsx](./src/context/LifeOSContext.tsx) attaches Firestore
`onSnapshot` listeners for the user's collections. Each snapshot maps documents to typed
objects and replaces the corresponding React state array. Mutations write directly to
Firestore, and listeners reflect the resulting state without separate refetch logic.

Subscriptions are removed when the signed-in UID changes or the provider unmounts.

## 9. PWA and Offline Behavior

[vite.config.ts](./vite.config.ts) configures:

- standalone PWA metadata and icons;
- auto-update service worker registration;
- cacheable application assets;
- network-only API requests;
- cache-first Google font resources;
- development PWA support.

Offline status and install behavior are provided through `useOnlineStatus`,
`usePWAInstall`, `OfflineIndicator`, and `PWAInstallButton`.

## 10. Security Controls

Primary controls include:

- global default-deny Firestore rules;
- verified Google-authenticated owner checks;
- owner IDs on every personal record;
- immutable `ownerId` and `createdAt` constraints;
- strict field allowlists and bounded values;
- valid document ID format;
- Zod validation and request body limits on AI endpoints;
- per-IP rate limiting;
- Gemini context bounding and demo-record labeling;
- no Firebase credentials in the AI Express API;
- no automatic save of AI proposed actions.

The security specification and its representative attack cases are documented in
[security_spec.md](./security_spec.md).

## 11. Scalability and Reliability Considerations

- Firestore collection subscriptions are bounded with document limits.
- AI chat history is bounded to the most recent eight browser messages and twelve server
  history entries.
- AI context arrays are trimmed before prompts are sent.
- The Express API uses a fixed Gemini model and low thinking level.
- PWA API caching is disabled to prevent stale personal AI responses.
- Firestore snapshot errors are logged and mutations propagate errors to UI handlers.

## 12. Deployment View

1. Build Vite assets with `npm run build`.
2. Deploy `dist/` through the Express production server.
3. Set `GEMINI_API_KEY` in the server environment.
4. Set `NODE_ENV=production`.
5. Update `firebase-applet-config.json` for the target Firebase project.
6. Deploy `firestore.rules` to that project.
7. Expose the Express server on port `3000` or a configured `PORT`.
