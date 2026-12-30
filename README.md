# LIFE OS AI

LIFE OS AI is a responsive personal-life planning application that combines goals, tasks,
habits, career development, fitness, nutrition, personal care, finance, journaling, and
AI-assisted recommendations in one workspace.

## Features

- Google sign-in with a user-owned Firestore workspace
- Responsive desktop sidebar and mobile bottom navigation
- Dark and light themes
- Daily dashboard with task, habit, goal, and conflict summaries
- Day, week, and month planning views
- Goal creation and AI-assisted goal decomposition
- Career, fitness, nutrition, care, finance, journal, and personal event modules
- AI chat with proposed actions that require explicit approval before saving
- Daily briefing, meal suggestions, weekly review, and optional user memories
- Progressive Web App installation and offline asset caching
- JSON export and demo-data loading/cleanup

## Technology Stack

| Area | Technology |
| --- | --- |
| UI | React 19, TypeScript, Tailwind CSS, Lucide React |
| Build/dev server | Vite 8 |
| Authentication | Firebase Authentication, Google provider |
| Data | Firebase Firestore |
| AI | Google Gemini through `@google/genai` |
| API | Express 4 |
| Charts | Recharts |
| PWA | `vite-plugin-pwa` |
| Request validation | Zod |

## Repository Layout

```text
src/
  App.tsx                     Application shell and navigation
  main.tsx                    Browser entry point
  components/
    AuthLanding.tsx           Signed-out experience
    views/                    Home, planner, goals, assistant, life modules, profile
  context/LifeOSContext.tsx   Authentication and Firestore application state
  hooks/                     PWA installation and online-status hooks
  lib/
    api.ts                    Typed browser-to-Express API client
    firebase.ts               Firebase initialization and error reporting
    demoSeed.ts               Demo record definitions
  types/lifeos.ts             Shared domain models and date helpers
server.ts                     Express API, Gemini prompts, validation, and static serving
firestore.rules               Owner-scoped Firestore authorization and validation
vite.config.ts                Vite, PWA, Tailwind, and asset configuration
```

## Prerequisites

- Node.js 22 or later
- npm or Bun
- A Firebase project with Google Authentication enabled
- A Gemini API key

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

   Bun is also supported:

   ```bash
   bun install
   ```

2. Create a `.env` file in the repository root:

   ```dotenv
   GEMINI_API_KEY=your_gemini_api_key
   PORT=3000
   ```

   The browser Firebase configuration is read from
   `firebase-applet-config.json`. Update this file for a different Firebase project.

3. Enable Google sign-in in Firebase Authentication.

4. Deploy the included Firestore rules:

   ```bash
   firebase deploy --only firestore:rules
   ```

5. Start development mode:

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`.

## Available Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run Express and Vite middleware with HMR |
| `npm run build` | Create the production bundle in `dist/` |
| `npm run preview` | Preview the Vite build |
| `npm run lint` | Run TypeScript type-checking with `tsc --noEmit` |
| `npm start` | Start `server.ts` |
| `npm run clean` | Remove generated `dist/` and `server.js` artifacts |

For a production build:

```bash
npm run build
NODE_ENV=production npm start
```

On Windows PowerShell, set the environment variable in a separate command:

```powershell
$env:NODE_ENV = "production"
npm start
```

## Application Architecture

The browser application is wrapped by `LifeOSProvider`, which owns authentication state,
real-time Firestore subscriptions, CRUD operations, AI context construction, demo seeding,
and JSON export.

`App.tsx` is the authenticated application shell. It renders desktop or mobile navigation
and mounts one active view at a time. `LifeOSContext.tsx` is the main state boundary:
components do not create their own Firestore connections for normal domain operations.

AI requests pass through `src/lib/api.ts` to Express routes in `server.ts`. The server
validates request shape with Zod, limits AI calls by source IP, summarizes only approved
context fields, calls Gemini, and parses structured JSON responses. Gemini is never called
directly by browser components.

AI chat may return proposed actions, but no proposed action is saved until the user approves
it in the Assistant view. `applyProposedActions` then performs the corresponding context
methods and updates the conversation message status.

## Data and Security

- Personal records are stored beneath `users/{uid}/...`.
- Firestore queries are restricted with `where('ownerId', '==', uid)`.
- Verified Google-authenticated owners are required for writes.
- Firestore rules reject cross-user access, owner spoofing, invalid IDs, oversized fields,
  invalid enums, extra fields, and immutable-field changes.
- The AI context can omit memories when memory capture is disabled.
- The server is read-only from the browser's perspective for AI; it does not receive
  Firebase credentials and does not directly write user records.
- AI routes use per-IP rate limiting and a 1 MB Express request body limit.

See [security_spec.md](./security_spec.md) for the security invariants, the
[High-Level Design](./HLD.md) for the complete architecture overview, and the
[Low-Level Design](./LLD.md) for module-level contracts, schemas, and algorithms.

## PWA Behavior

The PWA configuration in `vite.config.ts` provides:

- Standalone portrait app installation
- Auto-updating service worker registration
- Cached application assets and selected image/font resources
- Network-only handling for `/api/*` requests
- Offline status and install controls exposed by the React hooks and components
