# Roomly — project memory for Claude

This file is the persistent context for working on this codebase. Read it
before making changes. For generic Expo/React Native guidance (commands,
"Expo changes every release, check the docs" reminder, EAS, Continuous
Native Generation), see [AGENTS.md](./AGENTS.md) — that file was generated
by `create-expo-app` and is kept up to date by Expo tooling itself.

## Concept

Roomly is a mobile app that helps roommates organize shared living. Five
features define the product:

1. **Cleaning task repartition** — a rotating list of chores assigned to
   roommates, with frequency (daily/weekly/biweekly/monthly) and due dates.
2. **Expense history & price splitting** — shared purchases logged with who
   paid, split evenly (or unevenly) across roommates, with a running "you
   owe / you're owed" balance.
3. **Shared calendar** — every roommate keeps a schedule of time windows
   they'll be away from the apartment (recurring or one-off), so the app
   can tell anyone whether they're alone or who's around; each person can
   make their own schedule private (time windows still show, titles don't),
   and can connect a personal calendar (Google/Apple/Outlook/Samsung) to
   feed it automatically.
4. **Accounts** — sign up, log in, log out.
5. **Apartments** — create a new apartment or join an existing one via
   invite code; manage roommates.

## Current state: all five features are real, server-backed features

Axis 1 of [ToDo.md](./ToDo.md) is done: there's a real server
([server/](./server), Express + SQLite — see [server/README.md](./server/README.md))
with a single shared database, and the app talks to it over HTTP instead
of touching on-device SQLite. Two roommates on two different phones now
actually see the same data.

- **Accounts** — sign up (name, username, password, confirm password — see
  password-strength rules in [lib/auth/password.ts](./lib/auth/password.ts),
  still enforced client-side for UX only), log in, log out. Users live in
  the server's SQLite database, passwords are bcrypt-hashed server-side
  (see [server/src/auth/password.ts](./server/src/auth/password.ts) —
  never stored in plaintext, and never the old local-demo SHA-256 scheme),
  and the server issues a 30-day JWT on signup/login that's persisted via
  `expo-secure-store` (see [lib/auth/session.ts](./lib/auth/session.ts))
  so sessions survive a reload.
- **Apartments** — create an apartment (gets a real random invite code), or
  request to join one by entering its code. Joining isn't instant: the
  apartment's **owner** (whoever created it) sees pending requests on the
  Apartment tab and has to accept or decline each one; the requester sees
  "Request pending" on the onboarding screen until then. One apartment per
  user, enforced server-side.
- **Calendar** — every event a roommate adds (title, description, start/end
  time, recurrence — none/daily/weekly/biweekly/monthly) represents a
  window of absence from the apartment; see
  [lib/calendarRecurrence.ts](./lib/calendarRecurrence.ts) for the pure
  date math (still client-side) and
  [server/src/routes/calendarEvents.ts](./server/src/routes/calendarEvents.ts)
  for persistence/authorization, called via
  [lib/repositories/calendarEvents.ts](./lib/repositories/calendarEvents.ts).
  The Calendar tab has a live "who's home" banner, a month grid (global
  mode shows only the initials of who's away each day; picking a roommate
  switches to their full event list), and an "Everyone"/person switcher.
  Each user has a `calendarPrivate` flag
  (`setCalendarPrivacy` in [context/AppStateContext.tsx](./context/AppStateContext.tsx)) —
  when on, roommates still see their busy time ranges but not the
  title/description. "Connecting" Google/Apple/Outlook/Samsung
  ([server/src/routes/calendarConnections.ts](./server/src/routes/calendarConnections.ts))
  is simulated (see Known limitations) — it seeds a few recurring events
  tagged with that provider's `source` so they render and behave like any
  other event, privacy included.
- **Cleaning (chores)** — add a chore (title, icon, due date, either a
  fixed assignee or a recurring round-robin rotation pool with a
  frequency in days), toggle it done, rotate every recurring chore to the
  next roommate in its pool (or in apartment order if no pool was set),
  delete a chore. Persisted server-side in the `chores` table; see
  [server/src/routes/chores.ts](./server/src/routes/chores.ts) for the
  endpoints/authorization and [lib/cleaning.ts](./lib/cleaning.ts) for the
  pure assignment/filter helpers the screen uses on top of it.
- **Expenses** — add an expense (title, category, amount, payer, which
  roommates split it), delete an expense. Splits are divided evenly
  across whoever's selected and stored per-roommate so balances and debt
  simplification can be computed from them. Persisted server-side in the
  `expenses` + `expense_splits` tables; see
  [server/src/routes/expenses.ts](./server/src/routes/expenses.ts) for the
  endpoints and [lib/expenses.ts](./lib/expenses.ts) for the pure
  balance/debt-simplification/filter helpers the screen uses on top of it.

Every `lib/repositories/*.ts` file now calls the server through
[lib/api/client.ts](./lib/api/client.ts) instead of running SQL directly —
same exported function names/signatures as before, so
[context/AppStateContext.tsx](./context/AppStateContext.tsx) and the
screens barely changed. See "Known limitations" below for what's still
not done (real OAuth calendar sync, push notifications, rate limiting —
Axes 2.3/2.4/3 in [ToDo.md](./ToDo.md)).

When a feature needs the backend to go further, follow the same layering
already in place: screens only call
[context/AppStateContext.tsx](./context/AppStateContext.tsx), which calls
`lib/repositories/*`, which is the only app code that calls the API (via
`lib/api/client.ts`) — never `fetch` directly from a screen. On the server
side, `server/src/routes/*` is the only code that touches the database.

## Stack & why

- **Expo (SDK 58) + Expo Router + TypeScript** — managed React Native
  workflow, file-based routing, works on iOS, Android, and web from one
  codebase. Chosen over bare React Native to avoid native tooling
  (Xcode/Android Studio) being required just to preview UI — Expo Go and
  the web build cover that.
- **React Native StyleSheet + a hand-rolled design-token file**
  ([constants/theme.ts](./constants/theme.ts), [constants/Colors.ts](./constants/Colors.ts))
  instead of a UI kit (NativeWind, Tamagui, RN Paper, etc.). Kept
  dependency-free since the brief was "visual skeleton" — swap in a UI kit
  later if the team wants one, but there's no lock-in today.
- **React Context** ([context/AppStateContext.tsx](./context/AppStateContext.tsx))
  for auth/apartment state — not Redux/Zustand/etc., since a handful of
  async methods plus a few pieces of state don't need a real state manager.
  Revisit if the remaining mock features grow data-fetching needs (React
  Query is the natural fit with Expo).
- **@expo/vector-icons (Ionicons)** for all icons — bundled with Expo,
  works identically on iOS/Android/web. (The template's `expo-symbols`
  `SymbolView` — iOS-only SF Symbols — was replaced with this for
  cross-platform consistency.)
- **Express + SQLite (`node:sqlite`) + JWT, in [server/](./server)** — the
  Axis 1 backend. Plain REST (not tRPC/GraphQL) so it needs no shared
  monorepo tooling; SQLite (not Postgres) because the app's existing
  schema carries over almost as-is and it's lighter on the homelab box
  this is meant to run on (see [server/README.md](./server/README.md) for
  the deployment steps). Passwords are bcrypt-hashed server-side
  ([server/src/auth/password.ts](./server/src/auth/password.ts)); login
  issues a 30-day JWT ([server/src/auth/jwt.ts](./server/src/auth/jwt.ts)).
  **expo-secure-store** persists that JWT on the app side (never
  AsyncStorage — it's a real secret now, not just a user id).

## Project structure

```
app/                        Expo Router routes — one file = one screen
  _layout.tsx                Root layout: theme + AppStateProvider + Stack
  index.tsx                  Entry point; redirects based on real auth/apartment state
                              (shows a spinner while the session restores)
  (auth)/                    Logged-out stack
    welcome.tsx
    login.tsx                 Username + password
    signup.tsx                 Name, username, password, confirm password + live strength checklist
  onboarding/
    apartment.tsx             Create / request-to-join-by-code / pending-request status (3 inline modes)
  (tabs)/                    Main app, bottom tab navigator
    _layout.tsx
    index.tsx                 Home dashboard (real apartment identity + live presence card,
                                real chore/expense preview)
    cleaning.tsx               Feature 1, real: add/toggle/rotate/delete chores, round-robin
                                 rotation pools, dynamic apartment member assignment
    expenses.tsx                Feature 2, real: add/delete expenses, even/uneven splitting,
                                  balances, debt simplification
    calendar.tsx                 Feature 3, real: presence banner, global/person month
                                   view, add/delete events, privacy toggle, connect-a-
                                   calendar (simulated)
    apartment.tsx                 Feature 5, real: roommates, invite code + share, join-request
                                   approval (owner only), logout, settings
  +not-found.tsx
  +html.tsx                  Web-only document shell

components/
  Themed.tsx                 Template's Text/View + useThemeColor (kept)
  useColorScheme.ts(.web.ts) Light/dark detection (web uses a hydration-safe
                              useSyncExternalStore wrapper around Appearance)
  ui/                        Design-system components used across screens
    Screen.tsx                 SafeAreaView + themed background — use this,
                                not SafeAreaView directly, on every screen
    Avatar.tsx                 Avatar + AvatarStack (overlapping avatars)
    Card.tsx, Chip.tsx, Button.tsx, TextField.tsx, ScreenHeader.tsx, Fab.tsx
    ErrorBanner.tsx, ErrorState.tsx, LoadingState.tsx, OfflineScreen.tsx
                               Shared themed error, loading, and offline states

constants/
  Colors.ts                  Light/dark palette (background, card, text, border, primary…)
  theme.ts                   Spacing, Radius, FontSize, FontWeight, Accent (category colors)

context/
  AppStateContext.tsx         Real auth + apartment/join-request state — the only thing
                               screens call; delegates to lib/repositories/*, see above
  WallpaperContext.tsx        Customizable wallpaper state (presets & gallery photo) persisted via AsyncStorage

types/index.ts                Domain types, all real: AuthUser (+ calendarPrivate), Roommate,
                               Apartment (+ ownerId), CleaningTask, TaskFrequency, Expense,
                               ExpenseCategory, ExpenseSplit, MyJoinRequest,
                               IncomingJoinRequest, ScheduleEvent, EventRecurrence,
                               CalendarConnection, CalendarProvider

lib/
  cleaning.ts                  Pure chore assignment, rotation, and member-filter helpers
  expenses.ts                  Pure balance calculation, debt simplification, and member filtering
  calendarGrid.ts              Pure month-grid helper for the calendar screen
  calendarRecurrence.ts        Pure date math: does an event occur on date X, is it
                                active right now, recurrence labels — no DB access
  errors.ts                    Structured AppError (code, retryable, user-safe message),
                                toAppError() normalizer, and isConnectivityError()
  __tests__/                   Jest unit tests for pure logic modules & errors
  api/
    client.ts                   Thin fetch wrapper: base URL from EXPO_PUBLIC_API_URL,
                                  attaches the stored bearer token, throws a
                                  status-carrying Error on non-2xx (toAppError turns
                                  that into the right AppErrorCode), 401 clears the session
  auth/
    password.ts                 Password *strength rules* only now (client-side UX;
                                  hashing itself moved server-side, see server/)
    session.ts                   Persisted JWT (expo-secure-store, not AsyncStorage —
                                   it's a real secret now)
    validators.ts                 Username format check
  repositories/                 Only code that calls the API — one file per resource,
                                  same exported functions/signatures as before, now
                                  backed by lib/api/client.ts instead of SQL
    users.ts, apartments.ts, joinRequests.ts, calendarEvents.ts, calendarConnections.ts,
    chores.ts, expenses.ts

server/                        Axis 1 backend — see server/README.md. Express + SQLite
                                 (node:sqlite), one route file per resource, mirroring
                                 the repositories above:
  src/
    db.ts                        Opens the server's SQLite file, creates the schema
    env.ts                        Validates PORT/JWT_SECRET/DATA_DIR (zod)
    errors.ts                     AppError + express error-handling middleware
    shared.ts                     Username/invite-code helpers, requireMembership()
                                    (every apartment-scoped route checks this)
    auth/ (password.ts bcrypt, jwt.ts sign/verify)
    middleware/auth.ts             requireAuth: Bearer token -> req.userId or 401
    routes/                        auth, users, apartments, joinRequests, chores,
                                     expenses, calendarEvents, calendarConnections
  Dockerfile, docker-compose.yml   Join the homelab's `proxy` network, no host port —
                                     see server/README.md for the NPM Proxy Host step
```

## Conventions to follow

- **Always wrap a screen in `<Screen>`** ([components/ui/Screen.tsx](./components/ui/Screen.tsx)),
  not a raw `SafeAreaView` — it applies the themed background color, which
  React Navigation's default scene background does not.
- **Read colors via `useThemeColor({}, "key")`** from
  [components/Themed.tsx](./components/Themed.tsx), never hardcode hex
  values in a screen (hardcoding is fine only inside the token files
  themselves, or for one-off brand accents from `Accent` in
  [constants/theme.ts](./constants/theme.ts)).
- **Reuse `components/ui/*`** before writing a new primitive. If a pattern
  repeats a third time, extract it there.
- **Every feature follows the same layering**: a `lib/repositories/*` file
  owns the API calls (via `lib/api/client.ts`), `AppStateContext` exposes
  methods/state built on it, screens only call the context — never call
  `fetch`/`apiClient` directly from a screen. Follow this when adding new
  actions to an existing feature. On the server, `server/src/routes/*` is
  the only code that touches the database, the same way repositories used
  to be the only code that touched SQL.
- `<Fab comingSoonLabel="…" />` (default `onPress`) shows
  `Alert.alert("Coming soon", ...)` for any tapped action that has no real
  handler yet — don't silently no-op a stub. Every current feature's `Fab`
  passes its own `onPress` instead, since all five are wired up for real.

## Known limitations (by design, for now)

- **Testing the join flow now works across two real devices/sessions**,
  since every account lives in the one server-side database: sign up
  account A, create an apartment (note the invite code), sign up account B
  (on the same device, a different device, or the web preview — doesn't
  matter anymore), enter A's invite code on the "join" screen (this only
  creates a pending request — B does not join yet), log in as A, accept
  B's request from the Apartment tab's "Join requests" section, log in as
  B to land in the shared apartment. Both still need
  `EXPO_PUBLIC_API_URL` pointed at the same running server (see
  [server/README.md](./server/README.md)).
- **`Share.share()` has no real implementation on web** (react-native-web
  throws "Share is not supported in this browser") — the "Share invite"
  button on the Apartment tab catches that and falls back to copying the
  invite message to the clipboard (or, if that's unavailable too, just
  shows the code in an alert). Native iOS/Android use the real share sheet.
- **The JWT has no refresh/blacklist — logout is purely local.** A token
  is valid for 30 days from issue and can't be revoked server-side; "log
  out" just deletes the locally-stored token
  ([lib/auth/session.ts](./lib/auth/session.ts)). Fine for a personal app
  with no sensitive-session requirements; a product that needed real
  revocation would need a refresh-token/blacklist scheme (Axis 3 in
  [ToDo.md](./ToDo.md)).
- **No rate limiting, and CORS is wide open** on the server
  ([server/src/app.ts](./server/src/app.ts)) — both are called out as
  remaining in Axis 3 of [ToDo.md](./ToDo.md), not done here. Zod
  validates every request body server-side regardless, so malformed input
  can't reach the database either way.
- **Chores/expenses have no history or settle-up action.** `done` is a
  boolean (no `chore_completions` audit trail), and an expense split is
  only ever marked settled at creation time for the payer — there's no UI
  or endpoint to mark another roommate's share paid later. Both are called
  out as remaining in Axis 2.1/2.2 of [ToDo.md](./ToDo.md).
- **Calendar provider connections are simulated, not real OAuth/CalDAV.**
  Real OAuth against Google/Microsoft (and CalDAV for Apple) is Axis 2.3
  in [ToDo.md](./ToDo.md) — for now, "Connect Google/Apple/Outlook/Samsung
  Calendar" just records a connection row server-side and seeds a couple
  of believable recurring events tagged with that provider's `source` —
  no real account is ever contacted. The UI says this explicitly when
  connecting. See [server/src/routes/calendarConnections.ts](./server/src/routes/calendarConnections.ts).
- **Calendar privacy is still a UI convention, not server-enforced access
  control.** The server's `GET /apartments/:id/calendar-events` returns
  every field to every apartment member regardless of `calendarPrivate` —
  `calendarPrivate` only governs what the calendar *screens* choose to
  render for someone else's events (time range yes, title/description
  no). Making the server itself withhold private fields is called out as
  remaining in Axis 3 of [ToDo.md](./ToDo.md).
- **Web dark mode uses a hydration-safe `useSyncExternalStore` wrapper**
  in [components/useColorScheme.web.ts](./components/useColorScheme.web.ts) —
  it returns `'light'` for SSR/hydration snapshots and subscribes to the
  browser's `prefers-color-scheme` via `Appearance` on the client; native
  iOS/Android follow the system theme directly via
  [components/useColorScheme.ts](./components/useColorScheme.ts).
- **`app.json`'s `web.output` is `"single"`** (classic client-rendered SPA),
  not `"server"` (the SDK 58 default) or `"static"`. Both alternatives
  produced a blank page in this app during testing — likely because the
  app is inherently client-only (Context-driven auth redirect logic isn't
  a good fit for prerendering/SSR). If a real backend and SSR-friendly data
  fetching are introduced later, this is worth revisiting — but don't
  change it without testing `npx expo start --web` after.

## Commands

The app now needs the server running to do anything beyond the login
screen — start that first:

```bash
cd server && cp .env.example .env   # once, then set JWT_SECRET — see server/README.md
npm install
npm run dev                          # roomly-api on http://localhost:3001
```

Then, from the repo root (copy `.env.example` to `.env` once — the
default `EXPO_PUBLIC_API_URL=http://localhost:3001` works for web/
simulator; a physical device needs your machine's LAN IP instead, see
`.env.example`). See [AGENTS.md](./AGENTS.md) for the full app command
list. The ones used most:

```bash
npx expo start              # dev server — scan the QR code with Expo Go
npx expo start --web        # web preview in a browser
npm test                    # run Jest unit tests
npx tsc --noEmit            # typecheck
npx expo lint               # lint
npx expo-doctor             # diagnose dependency/config issues
```
