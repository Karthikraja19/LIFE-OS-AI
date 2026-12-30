# LIFE OS AI — Low-Level Design (LLD)

> Detailed implementation specification complementing [HLD.md](./HLD.md) and [security_spec.md](./security_spec.md). All module paths, limits, schemas, and behaviors match the current repository.

---

## 1. Module Inventory & Line Map

| File | Approx. LOC | Primary Responsibility |
| --- | --- | --- |
| `server.ts` | 645 | Express app, rate limiter, error classifier, 7 HTTP routes, `VITE_NOOP_CLIENT` dev middleware, static SPA server |
| `server/ai.ts` | 649 | `GeminiProvider`, Zod request/response schemas, intent detection, deterministic replies, relevance context slicing, cross-module metrics |
| `src/types/lifeos.ts` | 339 | Shared TypeScript interfaces, union types, date/recurrence/ID helpers, `LIFE_ASSETS` |
| `src/lib/firebase.ts` | 75 | Firebase app/auth/Firestore init (`firestoreDatabaseId`), `handleFirestoreError`, connectivity probe |
| `src/lib/api.ts` | 89 | Typed `postJson` wrapper + 6 `/api/ai/*` client functions |
| `src/lib/demoSeed.ts` | 230 | `seedSampleWorkspace(uid)` creating `isDemo: true` sample records |
| `src/hooks/useOnlineStatus.ts` | 21 | Window `online`/`offline` event hook |
| `src/hooks/usePWAInstall.ts` | 58 | `beforeinstallprompt` + `appinstalled` + standalone/iOS detection hook |
| `src/context/LifeOSContext.tsx` | 1,464 | Auth lifecycle, 15 `onSnapshot` subscriptions, CRUD methods, action applier, AI context builder, export/cleanup |
| `src/App.tsx` | 398 | `WorkspaceSkeleton`, `AppShell`, navigation config, global keyboard shortcut, overlays |
| `src/components/AuthLanding.tsx` | 137 | Google sign-in landing view & auth error display |
| `src/components/ErrorBoundary.tsx` | 40 | React class error boundary with reload fallback |
| `src/components/FormattedMessage.tsx` | 116 | Safe block/inline markdown parser (`#`, lists, `**bold**`, `` `code` ``) |
| `src/components/GlobalSearchModal.tsx` | 261 | Cross-entity substring search across 8 collections |
| `src/components/NotificationsDrawer.tsx` | 219 | `useWorkspaceAlerts` derived-alert engine + slide-over drawer |
| `src/components/OfflineIndicator.tsx` | 18 | Non-blocking offline banner |
| `src/components/PWAInstallButton.tsx` | 72 | Compact/full install button with iOS instructions |
| `src/components/views/HomeView.tsx` | 654 | Dashboard metrics, conflict detector, daily briefing, balance chart |
| `src/components/views/PlannerView.tsx` | 829 | Day/week/month filters, conflict IDs, task modal, 7-day habit grid |
| `src/components/views/GoalsView.tsx` | 596 | `ProgressRing`, `computePacePercent`, milestones, AI decomposition modal |
| `src/components/views/AssistantView.tsx` | 683 | Thread management, active message stream, action checkboxes, rolling summary |
| `src/components/views/MyLifeView.tsx` | 1,373 | 6 lifestyle modules + Recharts visualizations + AI cooking assistant |
| `src/components/views/ProfileView.tsx` | 497 | Settings form, weekly review, memory CRUD, export/demo cleanup |
| `firestore.rules` | 550 | Default-deny rule engine, validation helpers, immutable/allowlist rules |

---

## 2. Backend Low-Level Design (`server.ts`, `server/ai.ts`)

### 2.1 Server Bootstrap & Middleware (`server.ts`)
- **Imports**: `dotenv/config` loaded at line 1 before initializing `aiProvider`.
- **Port & Mode**: `PORT = Number(process.env.PORT || 3000)`, `isProduction = process.env.NODE_ENV === 'production'`.
- **Security Headers & Body Limit**: `app.disable('x-powered-by')`; `app.use(express.json({ limit: '1mb' }))`.
- **Per-IP Rate Limiter (`checkRateLimit(req, res, limitPerMin = 25)`)**:
  - Keyed by first value of `x-forwarded-for`, falling back to `req.socket.remoteAddress || 'unknown'`.
  - Stored in in-memory `Map<string, { count: number; resetAt: number }>` with 60,000 ms sliding window.
  - Garbage-collects expired entries whenever `rateBucket.size > 500`.
  - Responds `HTTP 429` `{ error: 'Too many requests. Please wait a moment and try again.' }` when `entry.count >= limitPerMin`.
- **Dev Vite Middleware & WebSocket Fix**:
  - Registers `app.get('/@vite/client', ...)` returning `VITE_NOOP_CLIENT` (exports `ErrorOverlay`, `createHotContext`, `injectQuery`, `removeStyle`, `updateStyle` with zero `WebSocket` connections) and `Cache-Control: no-store`.
  - Mounts `createViteServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'spa' })`.
- **Production Serving**: Serves `path.resolve(process.cwd(), 'dist')` via `express.static` and falls back `app.get('*', ...)` to `dist/index.html`.
- **Bind Address**: `app.listen(PORT, '0.0.0.0')`.

### 2.2 `GeminiProvider` (`server/ai.ts`)
```ts
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 20_000;
```
- **Constructor**: Accepts optional `apiKey`. Only instantiates `new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } })` when `apiKey.trim().length > 0`.
- **`complete(req: AiCompletionRequest): Promise<AiCompletionResponse>`**:
  - Throws `Error('MISSING_GEMINI_API_KEY')` if client not initialized.
  - Reads `model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL` lazily on each call.
  - Computes `thinkingLevel`:
    - `req.tier === 'fast'` → `'minimal'`
    - `req.tier === 'planning' && model !== 'gemini-3.5-flash-lite'` → `'medium'`
    - otherwise → `'low'`
  - Sets `response_format`: `{ type: 'text', mime_type: 'application/json', ...(req.jsonSchema ? { schema: req.jsonSchema } : {}) }`.
  - Calls `client.interactions.create({ model, system_instruction, input, generation_config: { thinking_level }, response_format, store: false }, { timeout: REQUEST_TIMEOUT_MS, maxRetries: 0 })`.
  - Retries **at most once** (after `sleep(350)`) **only** when `isRetryableError(err)` returns `true`.
- **`isRetryableError(error)`**:
  - Returns `false` for `APIConnectionTimeoutError`, `TimeoutError`, `AbortError`, `timed out`, `API_KEY_INVALID`, `PERMISSION_DENIED`, `RESOURCE_EXHAUSTED`, `RateLimit`, `400`, `401`, `403`, `404`, `429`.
  - Returns `true` only for `500`, `502`, `503`, `504`, `ECONNRESET`, `fetch failed`.

### 2.3 Error Classification (`handleAiError`)
| Error Match | HTTP Status | JSON `error` Response |
| --- | --- | --- |
| `MISSING_GEMINI_API_KEY` | `503` | `'The Gemini API key is not configured yet. Please check it in Settings > Secrets.'` |
| `API_KEY_INVALID`, `PERMISSION_DENIED`, `401`, `403` | `401` | `'The Gemini API key appears invalid or missing. Please verify it in Settings > Secrets.'` |
| `RESOURCE_EXHAUSTED`, `429`, `RateLimitError` | `429` | `'AI quota reached for the moment. Please try again shortly or upgrade your key in Settings > Secrets.'` |
| `APIConnectionTimeoutError`, `TimeoutError`, `AbortError`, `timed out`, `ETIMEDOUT` | `504` | `'The AI coordinator took too long to respond. Please try again.'` |
| `NOT_FOUND`, `404` | `502` | `'The configured AI model is currently unavailable. Please try again shortly.'` |
| Any other error | `502` | `'The AI coordinator could not complete this request right now. Please try again.'` |

### 2.4 REST API Endpoints & Zod Schemas

Common request slice `ContextSchema`:
- `today?: string (<=20)`, `profile?: record`
- Bounded arrays: `goals (<=40)`, `tasks (<=100)`, `habits (<=40)`, `careerItems (<=50)`, `workouts (<=40)`, `bodyLogs (<=30)`, `meals (<=40)`, `pantryItems (<=60)`, `groceryItems (<=60)`, `expenses (<=60)`, `careRoutines (<=25)`, `journalEntries (<=40)`, `personalEvents (<=40)`, `memories (<=50)`.

| Endpoint | Limit | Request Schema | Output Schema | Notes |
| --- | --- | --- | --- | --- |
| `GET /api/health` | — | — | `{ status: 'ok', service: 'life-os-ai' }` | Liveness probe |
| `POST /api/ai/chat` | 25/min | `ChatRequestSchema` (`message 1..2000`, `conversationSummary? <=1000`, `history? <=12`, `context`) | `ChatResponseSchema` (`reply 1..6000`, `intent?`, `agents <=4`, `proposedActions <=10`) + `modelUsed`, `provider` | Runs `detectIntent` → `tryDeterministicReply`; otherwise `tier = 'planning'` for `plan_day`/`career`/`goals` else `'standard'`. Uses `sanitizeProposedActions` to filter malformed actions. |
| `POST /api/ai/summarize-conversation` | 15/min | `SummarizeConversationSchema` (`previousSummary? <=800`, `messages 1..20`) | `{ summary: string (<=750) }` | `tier: 'fast'` with strict JSON schema |
| `POST /api/ai/daily-briefing` | 15/min | `ContextSchema` | `DailyBriefingSchema` (`headline <=300`, `priorities <=5`, `conflicts <=6`, `suggestions <=4`) | `tier: 'standard'`, slices with `plan_day` intent |
| `POST /api/ai/decompose-goal` | 15/min | `GoalDecomposeSchema` (`title 2..140`, `description? <=800`, `category <=40`, `targetDate? <=20`, `context?`) | `GoalDecompositionResponseSchema` (`rationale <=600`, `milestones <=12`, `weeklyObjectives <=6`, `dailyTasks <=8`) | `tier: 'planning'`, strict JSON schema |
| `POST /api/ai/suggest-meals` | 15/min | `MealSuggestSchema` (`ingredients <=30`, `maxMinutes? 5..180`, `mealType?`, `dietaryPreferences? <=300`, `allergies? <=200`) | `MealSuggestResponseSchema` (`recipes <=5`: title, prepMinutes, caloriesEstimate, usedIngredients, missingIngredients, steps) | `tier: 'standard'`, strictly avoids listed allergies |
| `POST /api/ai/weekly-review` | 10/min | `ContextSchema` | `WeeklyReviewSchema` (`summary <=800`, `wins <=5`, `gaps <=5`, `nextWeekFocus <=5`) | `tier: 'planning'`, compares planned vs. actual |

**Allowed `ACTION_TYPES` (`ProposedActionSchema`)**:
`create_task`, `create_goal`, `create_habit`, `create_workout`, `create_meal`, `create_grocery`, `create_career_item`, `create_memory`, `reschedule_task`.

### 2.5 Intent Detection, Fast Paths & Context Slicing (`server/ai.ts`)
- **`detectIntent(message)`** regex priority order:
  1. `list_tasks` — `^(show|list|what are|view|check) (my )?(unfinished|pending|open|remaining|today's?) tasks`
  2. `list_habits` — `^(show|list|what) (my )?(pending|remaining|today's?) habits`
  3. `career` — `\b(career|resume|interview|job|application|skill|certification|ai\/ml|portfolio)\b`
  4. `create_action` — `\b(add|create|schedule|book|remind|log|remember|save|reschedule)\b`
  5. `plan_day` — `\b(plan my day|organize today|daily plan|my schedule)\b`
  6. `nutrition` — `\b(cook|meal|recipe|dinner|lunch|breakfast|pantry|grocery|groceries|calories|diet)\b`
  7. `fitness` — `\b(workout|fitness|exercise|sleep|energy|gym|stretch|recovery|weight)\b`
  8. `finance` — `\b(budget|spend|spending|expense|saving|savings|bill|subscription|money|finance)\b`
  9. `journal` — `\b(journal|mood|gratitude|stress|birthday|anniversary|event|family|friend)\b`
  10. `goals` — `\b(goal|milestone|roadmap|progress|target)\b`
  11. `memory` — `\b(memory|remember|forget|preference)\b`
  12. fallback → `general`
- **`tryDeterministicReply(intent, ctx)`**:
  - `list_tasks`: Filters `status !== 'completed'`, sorts by priority (`high < medium < low`) then `dueDate`, displays top 8 with overdue/today/(Sample) labels and overdue reschedule hint. Returns `provider: 'deterministic'`, `modelUsed: 'rule-based'`.
  - `list_habits`: Filters habits missing `today` in `completedDates`, reports `done/total` and lists remaining habits with streak and `targetTime`.
- **`buildRelevantContextJson(ctx, queryText, intent)`**:
  - Tokenizes query (`length >= 3`), scores items: `+3` per token hit in serialized item, `+4` matching `preferredCats`, `+1` if `priority === 'high'`, `+1` if active/pending/in_progress.
  - Per-intent caps keep token payloads tight:
    - `goals`: 15 (`career`/`goals`) else 8
    - `tasks`: 25 (`plan_day`/`career`) else 15
    - `habits`: 12, `memories`: 12
    - `careerItems`: 25 (`career`), 10 (`goals`/`general`), else 0
    - `workouts`: 15 (`fitness`), 5 (`plan_day`/`general`), else 0
    - `bodyLogs`: last 7 (`fitness`/`plan_day`/`general`), else 0
    - `meals`: 15 (`nutrition`), 5 (`plan_day`/`general`), else 0
    - `pantryItems`: 30 (`nutrition`/`create_action`), `groceryItems`: 20 (`nutrition`)
    - `expenses`: 30 (`finance`), 10 (`general`), else 0
    - `careRoutines`: 10 (`plan_day`/`general`), `journalEntries`: 12 (`journal`) / 5 (`plan_day`/`general`), `personalEvents`: 10 (`journal`/`plan_day`/`general`)
- **`buildCrossModuleMetrics(ctx)`**: Computes `today`, `totalGoals`, `avgGoalProgress`, `totalTasks`, `completedAllTasks`, `dueTodayCount`, `doneTodayCount`, `overdueTasks`, `habitsTotal`, `habitsDoneToday`, `loggedSpending`, `loggedSavings`, `upcomingEventsCount`.
- **`extractJsonObject(raw)`**: Attempts `JSON.parse(raw.trim())`; falls back to substring between first `{` and last `}`.

---

## 3. Data Layer & Firestore Contract

### 3.1 Database Binding (`src/lib/firebase.ts`)
- Reads `firebase-applet-config.json` and passes explicit `firebaseConfig.firestoreDatabaseId` to `getFirestore(app, databaseId)`.
- `googleProvider.setCustomParameters({ prompt: 'select_account' })`.
- `OperationType` enum: `CREATE`, `UPDATE`, `DELETE`, `LIST`, `GET`, `WRITE`.
- `handleFirestoreError(error, operationType, path)` builds structured JSON `FirestoreErrorInfo` (with `authInfo` metadata) logs via `console.error`, and rethrows `new Error(JSON.stringify(errInfo))`.
- Runs non-blocking startup probe `getDocFromServer(doc(db, 'test', 'connection'))` to detect misconfigured offline clients.

### 3.2 Firestore Collection Matrix & Security Rules (`firestore.rules`)

All paths require `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, `1..128` chars), `isOwner(userId)` for reads, `isVerifiedOwner(userId)` (`email_verified == true`) for writes, and `ownerId == request.auth.uid`. Root match denies everything (`allow read, write: if false`).

| Subcollection (`users/{uid}/...`) | Live Limit | Create Required Keys | Update Policy | Key Field Bounds |
| --- | --- | --- | --- | --- |
| `(doc) users/{uid}` | 1 (`getDoc`) | `ownerId, displayName, theme, memoryEnabled, notificationsEnabled, createdAt, updatedAt` | Allowlist; `list: false` | `displayName <=100`, `email <=160`, `monthlyBudget 0..10M`, `theme ∈ {dark,light}` |
| `goals/{goalId}` | 40 | `ownerId, title, category, priority, status, progress, milestones, createdAt, updatedAt` | Allowlist (`ownerId`, `createdAt`, `isDemo` immutable) | `title <=140`, `desc <=1000`, `progress 0..100`, `milestones <=16` |
| `tasks/{taskId}` | 100 | `ownerId, title, category, priority, status, dueDate, createdAt, updatedAt` | Allowlist | `title <=160`, `desc <=800`, `category <=40`, `subtasks <=12`, `goalId <=128` |
| `habits/{habitId}` | 40 | `ownerId, title, category, frequency, streak, completedDates, createdAt, updatedAt` | Allowlist | `title <=120`, `streak/bestStreak 0..10000`, `completedDates <=120` |
| `careerItems/{itemId}` | 50 | `ownerId, title, itemType, status, progress, createdAt, updatedAt` | Allowlist | `title <=160`, `progress 0..100`, `notes <=1000` |
| `workouts/{workoutId}` | 40 | `ownerId, title, workoutType, durationMinutes, intensity, date, createdAt` | **Immutable** (`update: false`) | `durationMinutes 0..600`, `exercisesSummary/notes <=600` |
| `bodyLogs/{logId}` | 30 | `ownerId, date, sleepHours, energyLevel, createdAt` | **Immutable** (`update: false`) | `weightKg 20..400`, `sleepHours 0..24`, `energyLevel 1..5`, `notes <=400` |
| `meals/{mealId}` | 40 | `ownerId, title, mealType, date, prepMinutes, createdAt` | Only `isFavorite`, `mealType`, `date` | `prepMinutes 0..600`, `caloriesEstimate 0..5000`, `ingredientsSummary <=600` |
| `pantryItems/{itemId}` | 60 | `ownerId, name, category, inStock, createdAt, updatedAt` | Allowlist | `name <=100`, `category/quantity <=40` |
| `groceryItems/{itemId}` | 60 | `ownerId, name, category, checked, createdAt` | Only `checked`, `quantity` | `name <=100`, `category/quantity <=40` |
| `careRoutines/{routineId}` | 25 | `ownerId, title, period, category, completedDates, createdAt, updatedAt` | Allowlist | `title <=120`, `stepsSummary <=500`, `completedDates <=120` |
| `expenses/{expenseId}` | 60 | `ownerId, title, amount, category, entryType, date, createdAt` | **Immutable** (`update: false`) | `amount 0..10M`, `category <=40`, `notes <=300` |
| `journalEntries/{entryId}` | 40 | `ownerId, title, content, entryType, date, createdAt` | **Immutable** (`update: false`) | `title <=140`, `content <=2500`, optional mood enum |
| `personalEvents/{eventId}` | 40 | `ownerId, title, eventType, date, createdAt` | **Immutable** (`update: false`) | `title <=120`, `person <=100`, `notes <=400` |
| `memories/{memoryId}` | 50 | `ownerId, category, label, value, createdAt, updatedAt` | Allowlist | `label <=100`, `value <=500`, `source ∈ {manual,assistant,goal,conversation}` |
| `conversations/{convId}` | 20 | `ownerId, title, createdAt, updatedAt` | Only `title`, `summary`, `updatedAt` | `title <=120`, `summary <=800` |
| `conversations/{convId}/messages/{msgId}` | 60 (active thread) | `ownerId, role, content, actionsStatus, createdAt` | Only `actionsStatus`: `pending` → `approved\|dismissed` | `content <=6000`, `agents <=10`, `proposedActions <=16`, **parent doc `exists()`/`get()` gate** |

> All `isValid*` checks verify `createdAt == request.time` on create, `updatedAt == request.time` on create/update (when collection tracks `updatedAt`), and `ownerId`/`createdAt` immutability on update.

---

## 4. State Management (`src/context/LifeOSContext.tsx`)

### 4.1 Lifecycle & Subscriptions
- **Theme Boot**: Initializes from `localStorage.getItem('lifeos_theme')` (defaults `'dark'`), applies/removes `.dark` class on `document.documentElement`, and syncs from Firestore `profile.theme` on sign-in.
- **Auth Listener**: `onAuthStateChanged(auth, ...)` resets all 15 entity arrays and `profile` immediately when signed out.
- **Profile Bootstrap**: `getDoc(users/{uid})`; creates default profile on first sign-in (`wakeTime: '07:00'`, `sleepTime: '23:00'`, `quietHoursStart: '22:30'`, `quietHoursEnd: '07:00'`, `memoryEnabled: true`, `notificationsEnabled: true`, `notificationFrequency: 'balanced'`, `monthlyBudget: 2500`, `demoSeeded: false`).
- **Real-Time Query Helper**: `subscribeCol<T>(name, maxDocs, setter)` builds `query(collection(db, 'users/{uid}/{name}'), where('ownerId', '==', uid), limit(maxDocs))` and maps docs with `{ id: d.id, ...d.data() }`.

### 4.2 Domain Logic Helpers
- **`computeStreak(dates: string[]): number`**: Uses a `Set<string>`, starts at today (or yesterday if today isn't logged yet), and decrements day-by-day counting consecutive matches.
- **`toggleHabitDate(habit, date = todayISO())`**: Toggles `date`, caps `completedDates` at last 120 entries (`.slice(-120)`), recomputes `streak`, updates `bestStreak = Math.max(bestStreak || 0, nextStreak)`.
- **`toggleTaskCompletion(task)`**:
  - Flips `status` between `'completed'` and `'pending'`.
  - When completing a `isRecurring` task, computes `nextDate = nextRecurrenceISO(task.dueDate, task.recurrenceRule)` (supports `Daily`, `Weekday`, `Weekly`).
  - Deduplicates against existing incomplete tasks with matching lowercase title and `dueDate === nextDate`; otherwise spawns a fresh copy with reset subtasks (`done: false`) and returns `{ spawnedDate }`.
- **`deleteConversation(id)`**: Queries up to 100 message docs inside the conversation and deletes all messages + parent conversation in a single `writeBatch`.
- **`clearDemoData()`**: Scans `goals`, `tasks`, `habits`, `careerItems`, and `expenses` (limit 60 each) and batch-deletes documents where `isDemo === true`.
- **`buildAiContext()`**: Strips `createdAt`, `updatedAt`, and `ownerId` from every record, keeps a concise profile projection, and returns `memories: []` when `profile.memoryEnabled === false`.
- **`exportAllData()`**: Serializes `{ exportedAt, ...buildAiContext() }` to a downloadable Blob (`life-os-ai-export-YYYY-MM-DD.json`).

### 4.3 `applyProposedActions(actions: ProposedAction[]): Promise<number>`
Iterates approved actions with defensive coercion, per-action `try/catch`, and returns count succeeded:
- `create_task` → `addTask` (defaults category `'General'`, priority `'medium'`, status `'pending'`, dueDate `todayISO()`)
- `create_goal` → `addGoal` (validates category enum, caps milestones at 12, status `'active'`, progress `0`)
- `create_habit` → `addHabit` (validates frequency enum)
- `create_workout` → `addWorkout` (validates type & intensity enums, default duration `35`)
- `create_meal` → `addMeal` (validates mealType enum, default prep `25`)
- `create_grocery` → `addGroceryItem` (`checked: false`)
- `create_career_item` → `addCareerItem` (validates `itemType` & `status` enums)
- `create_memory` → skipped if `profile.memoryEnabled === false`; upserts by `(category, lowercase label)` with `source: 'assistant'`
- `reschedule_task` → requires `payload.taskId`; calls `updateTask` with new `dueDate`, `startTime`, `endTime`

---

## 5. Client API & Utilities

### 5.1 `src/lib/api.ts`
- `postJson<T>(url, body)`: Sends `POST` with `Content-Type: application/json`; attempts `res.json().catch(() => ({}))`; if `!res.ok` and `!data.error` for HTTP `502`/`503`/`504`, throws `'The AI service timed out or is temporarily unavailable. Please try again.'`; otherwise throws `data.error || 'Request failed with status <status>'`.
- Exports: `sendAiChat`, `summarizeConversation`, `fetchDailyBriefing`, `decomposeGoalWithAi`, `suggestMealsWithAi`, `fetchWeeklyReview`.

### 5.2 `src/types/lifeos.ts` Helpers
- `todayISO()`: Local `YYYY-MM-DD` string.
- `offsetDateISO(days, baseIso?)`: Local date math anchored at `12:00:00` to avoid DST shifts.
- `nextRecurrenceISO(baseIso, rule?)`: `+7` days for weekly, skips Sat/Sun for weekdays, else `+1` day.
- `sanitizeId(prefix)`: `${prefix}_${Date.now().toString(36)}_${random8}` — guaranteed to match Firestore's `^[a-zA-Z0-9_\-]+$` regex.
- `LIFE_ASSETS`: Central map of `/src/assets/images/*.jpg` paths copied to `dist/src/assets` during build.

### 5.3 `src/lib/demoSeed.ts`
- `seedSampleWorkspace(uid)` writes sample records flagged `isDemo: true` across goals, tasks, habits, career items, and expenses so users can explore the UI and later remove them cleanly via `clearDemoData()`.

---

## 6. Frontend UI Component & View Internals

### 6.1 `AppShell` (`src/App.tsx`)
- Local state: `activeTab` (`NavTab`), `activeModule` (`LifeModule`), `aiPrefill`, `selectedConvId`, `searchOpen`, `alertsOpen`.
- Global `keydown` listener toggles `GlobalSearchModal` on `Cmd/Ctrl + K`.
- Renders `WorkspaceSkeleton` until `authReady && (!user || !dataLoading)`.
- Renders `AuthLanding` when `!user`.
- Navigation groups:
  - Mobile 5-tab bottom bar: `Home`, `Planner`, `Goals`, `AI`, `My Life`
  - Desktop sidebar groups: **Workspace** (`Dashboard`, `Planner & Habits`, `Goals & Roadmaps`), **Intelligence & Life** (`AI Assistant`, `Life Modules`), **System** (`Reminders` badge + `Profile & Memory`)
- Floating AI action button hidden when `activeTab === 'assistant'`.

### 6.2 View Mechanics (`src/components/views/`)
- **`HomeView.tsx`**:
  - `getGreeting()` (time-of-day greeting), `detectConflicts(tasks)` (pairwise overlap check on incomplete tasks with `startTime` & `endTime` sorted chronologically).
  - `pendingTop3` (sorted by priority + time), `balanceData` (Recharts bar data across life pillars), `upcomingEvents`, `latestMood`.
  - Calls `fetchDailyBriefing(buildAiContext())` on user click (never auto-fires on mount to conserve API quota).
- **`PlannerView.tsx`**:
  - `weekRange`, `weekDates`, `filteredTasks` (day/week/month + status/priority filters), `conflictIds` (`Set<string>` highlighting overlapping slots), `last7Days` habit check-in matrix.
  - Task modal supports editing `isRecurring`, `recurrenceRule`, `isConfirmedAppointment`, linked `goalId`, and `subtasks` (capped at 12).
- **`GoalsView.tsx`**:
  - `ProgressRing` (SVG circle stroke-dasharray ring).
  - `computePacePercent(startDate, targetDate)` compares elapsed calendar percentage against actual `goal.progress`.
  - Milestone toggle recalculates completion percentage.
  - AI Goal Engine modal invokes `decomposeGoalWithAi` and lets the user approve/save generated goal + milestones + starter tasks.
- **`AssistantView.tsx`**:
  - Maintains its own `onSnapshot` listener for `users/{uid}/conversations/{activeConvId}/messages` (`limit(60)`, sorted client-side by `createdAt.seconds`).
  - `selectedActionIds` (`Record<msgId, Set<actionKey>>`) initializes all proposed actions selected by default so users can selectively check/uncheck individual actions before saving.
  - `handleSend`: creates thread if none active, passes `messages.slice(-8)` as `history` + `activeConversation.summary`, persists user & assistant messages, and triggers non-blocking `summarizeConversation` every 6th message (`updatedCount >= 6 && updatedCount % 6 === 0`).
  - Stores `lastFailedPrompt` for one-click retry on API errors.
- **`MyLifeView.tsx`**:
  - Six tabs controlled by `activeModule`: `career`, `fitness`, `nutrition`, `care`, `finance`, `personal`.
  - Computed memo summaries: `sleepData` (chart series), `fitnessWeekly`, `nutritionWeekly`, `financeSummary` (spend vs savings vs budget & category breakdown), `moodSummary`.
  - Calls `suggestMealsWithAi` with pantry/custom ingredients, `maxMinutes`, `mealType`, `profile.dietaryPreferences`, and `profile.allergies`.
- **`ProfileView.tsx`**:
  - Editable profile, diet/allergy, schedule/quiet-hours, and budget form.
  - Calls `fetchWeeklyReview(buildAiContext())` on demand.
  - Searchable/filterable AI Memory CRUD panel.
  - Triggers `exportAllData`, `loadSampleData`, `clearDemoData`, `toggleTheme`, and `signOutUser`.

### 6.3 Shared Components (`src/components/`)
- **`GlobalSearchModal.tsx`**: Searches across 8 live context arrays (`goals`, `tasks`, `habits`, `careerItems`, `journalEntries`, `personalEvents`, `memories`, `conversations`), capping results at `10` (empty query) or `24` (active query), navigating directly to tab/module/conversation on select; `Escape` closes.
- **`NotificationsDrawer.tsx` (`useWorkspaceAlerts`)**: Derives alerts reactively (disabled if `profile.notificationsEnabled === false`):
  1. Overdue incomplete tasks (`high`)
  2. Today's schedule overlaps (`high`)
  3. Active goals past `targetDate` with `progress < 100` (`medium`)
  4. Upcoming personal events within 7 days (`info`)
  5. Incomplete daily habits (`info`)
- **`FormattedMessage.tsx`**: Line-by-line parser emitting React elements (`<p>`, `<ul>`, `<ol>`, `<strong>`, `<code>`) — zero `dangerouslySetInnerHTML`.
- **`PWAInstallButton.tsx` + `usePWAInstall.ts`**: Listens to `beforeinstallprompt` / `appinstalled`; hides when `display-mode: standalone`; renders Safari instructions on iOS (`iphone|ipad|ipod`).
- **`OfflineIndicator.tsx` + `useOnlineStatus.ts`**: Renders banner when `!isOnline`.
- **`ErrorBoundary.tsx`**: Catches uncaught render errors with a reload button.

---

## 7. Build, PWA & Asset Configuration (`vite.config.ts`)

- **Plugins**: `@vitejs/plugin-react`, `@tailwindcss/vite`, `VitePWA`, and custom `copy-unbundled-src-assets` plugin (`closeBundle` copies `src/assets/` → `dist/src/assets/`).
- **Workbox Config**:
  - `maximumFileSizeToCacheInBytes`: `6 * 1024 * 1024` (6 MiB)
  - `globPatterns`: `['**/*.{js,css,html,ico,png,svg,woff,woff2,jpg}']`
  - `navigateFallbackDenylist`: `[/^\/api\//]`
  - Runtime caching: `/api/*` → `NetworkOnly`; `fonts.googleapis.com` & `fonts.gstatic.com` → `CacheFirst` (10 entries, 365 days, statuses `[0, 200]`).
- **Dev Config**: `devOptions: { enabled: true, type: 'module' }`; `resolve.dedupe: ['react', 'react-dom']`; alias `@` → repo root; `hmr` and `watch` disabled when `DISABLE_HMR === 'true'`.

---

## 8. Key Edge Cases & Failure Handling

| Scenario | Current Behavior |
| --- | --- |
| Missing `GEMINI_API_KEY` | `GeminiProvider` throws `MISSING_GEMINI_API_KEY` → HTTP `503` JSON message referencing **Settings > Secrets**. |
| Gemini rate limit (`429`) | No retry; HTTP `429` JSON message returned immediately to UI. |
| Gemini latency spike / stall | SDK timeout fires at `20_000 ms` (`maxRetries: 0`) → HTTP `504` JSON message; `AssistantView` preserves `lastFailedPrompt` for retry. |
| Gateway returns non-JSON `502/503/504` | `postJson` throws user-friendly timeout/unavailable message instead of raw status fallback. |
| Malformed AI JSON or invalid action | `extractJsonObject` recovers braced JSON; `sanitizeProposedActions` drops invalid action items while preserving valid reply text. |
| AI memory disabled (`memoryEnabled: false`) | `buildAiContext()` sends `memories: []` and `applyProposedActions` ignores `create_memory`. |
| Recurring task completed twice | `toggleTaskCompletion` checks for existing incomplete task with same lowercase title & `nextDate` before spawning. |
| Unverified email or spoofed `ownerId` | Rejected by `firestore.rules` (`isVerifiedOwner` + `ownerId == request.auth.uid`). |
| Localhost `auth/unauthorized-domain` | Add `localhost` in Firebase Console → Authentication → Settings → Authorized domains. |
| Vite 8 WS console error behind proxy | Prevented by `VITE_NOOP_CLIENT` handler on `GET /@vite/client` in `server.ts`. |

---

## 9. Verification Commands

| Check | Command |
| --- | --- |
| TypeScript check | `npm run lint` (`tsc --noEmit`) |
| Production build | `npm run build` |
| Firestore rules lint | `npx eslint firestore.rules` |
| Server health probe | `curl http://localhost:3000/api/health` |
| Rules deployment | `firebase deploy --only firestore:rules` |
