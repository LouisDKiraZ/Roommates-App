# Roomly — TODO before going to production

This file lists everything left to do to take Roomly from its current
state — "visual skeleton + on-device SQLite for some features" — to an
app that's actually deployable, hosted on a personal server. Each axis
is scoped so it can be picked up independently (by you or your
colleague), with enough technical detail to turn a section into tickets.

Reading key: 🔴 blocking for any production release · 🟠 important but
can be worked around short-term · 🟡 nice-to-have / can wait for a v2.

---

## Axis 0 — Understanding the paradigm shift

Today, **every phone has its own local SQLite database**
([lib/db/client.ts](./lib/db/client.ts)). Nothing is shared between
devices: two roommates on two phones never see the same data. That's why
the README says testing the invite flow currently means using two
accounts *on the same device*.

Moving to a personal server means:

- **A single database on the server**, shared by every user and every
  device.
- **The mobile app becomes an HTTP client** — it no longer touches
  `expo-sqlite` for shared data (users, apartments, chores, expenses,
  calendar...). It calls an API instead.
- Everything currently living in `lib/repositories/*.ts` (direct SQL)
  has to be rewritten as network calls to that API. The good news: the
  layered architecture (screen → `AppStateContext` → repository) is
  already in place, so **only the contents of the repository layer
  change**, not the screens or the context (or barely).
- You now have to handle network situations that didn't exist before:
  latency, dropped connections, server errors, retries, loading states.

This is the project that everything else hangs off of (do Axis 1 first,
everything else depends on it).

---

## Axis 1 — Server backend 🔴

*(Natural candidate for one person owning "the server" end to end.)*

### 1.1 Technical choices to settle before starting

- [ ] API stack: Node.js + Fastify or Express (closest to what you
      likely already know in JS/TS), or NestJS if you want a more
      opinionated structure. Decide together before writing code.
- [ ] Server database: PostgreSQL (recommended, handles multi-device
      concurrency well) or a single SQLite file on the server (simpler
      to deploy, fine for personal/small-scale usage). The current
      schema (see `lib/db/client.ts`) carries over almost as-is either
      way.
- [ ] ORM / query builder: Prisma or Drizzle (shared typing possible
      with the app's TS client).
- [ ] Protocol: classic REST API (simpler to document/test) or tRPC
      (shares TS types between app and server, no OpenAPI layer
      needed). Recommended here: tRPC, since the app and server are
      already all-TypeScript and could live in the same monorepo.

### 1.2 Server-side data model

Start from the schema in [lib/db/client.ts](./lib/db/client.ts):
`users`, `apartments`, `apartment_members`, `join_requests`,
`calendar_events`, `calendar_connections`, **plus the tables still
missing** for the mock features (see Axis 2): `chores`,
`chore_completions`, `expenses`, `expense_splits`.

- [ ] Write the migrations (Prisma Migrate / Drizzle Kit / raw SQL).
- [ ] Revisit foreign keys and uniqueness constraints (e.g. unique
      `invite_code`, unique `username`, one apartment per user).
- [ ] Add useful audit columns (`updated_at`) missing today.

### 1.3 Endpoints to expose (one group per current repository)

- [ ] **Auth**: `POST /auth/signup`, `POST /auth/login`,
      `POST /auth/logout`, `GET /auth/me` — replaces
      [lib/repositories/users.ts](./lib/repositories/users.ts) +
      [lib/auth/session.ts](./lib/auth/session.ts).
- [ ] **Apartments**: create, join-by-code (creates a `join_request`),
      list pending requests, accept/decline — replaces
      [lib/repositories/apartments.ts](./lib/repositories/apartments.ts)
      and [lib/repositories/joinRequests.ts](./lib/repositories/joinRequests.ts).
- [ ] **Calendar**: CRUD events, toggle privacy, "who's home right
      now" — replaces
      [lib/repositories/calendarEvents.ts](./lib/repositories/calendarEvents.ts).
      ⚠️ this is where real privacy enforcement has to happen server-side
      (see Axis 3.4), not just at the screen level.
- [ ] **Calendar connections**: replaces
      [lib/repositories/calendarConnections.ts](./lib/repositories/calendarConnections.ts) —
      but see Axis 2.3, this time with real OAuth providers.
- [ ] **Chores** (new, see Axis 2.1): CRUD tasks, rotation, mark
      done/not done.
- [ ] **Expenses** (new, see Axis 2.2): CRUD expenses, balance
      calculation, debt simplification.
- [ ] **Push tokens** (new, see Axis 2.4): register/remove a device's
      Expo Push token.

### 1.4 HTTP client on the app side

- [ ] Build a small API client (`lib/api/client.ts`) that centralizes
      the base URL, attaches the auth token to every request, and
      handles common errors (401 → log out, 5xx → generic message).
- [ ] Rewrite each file in `lib/repositories/*.ts` to call this client
      instead of `getDb()`. The function signatures (what
      `AppStateContext` calls) can stay the same — only the inside
      changes, not the internal API. That limits the blast radius on
      screens.
- [ ] Handle initial load (there's already a spinner in `app/index.tsx`,
      but it was waiting on AsyncStorage — now it has to wait on a
      network call, with failure/offline handling).
- [ ] Make the API URL configurable per environment (local dev, prod)
      via `app.config.ts` + Expo env vars (`EXPO_PUBLIC_API_URL`).

### 1.5 Deploying on the personal server

- [ ] Containerize the API (Dockerfile) + `docker-compose.yml` with the
      API service plus the DB service (Postgres) if that's the choice.
- [ ] Reverse proxy (Caddy or nginx) in front of the API for HTTPS —
      Caddy is recommended if you want automatic Let's Encrypt
      certificates without manual config.
- [ ] A domain / subdomain pointing to the server
      (e.g. `api.roomly.yourdomain.com`).
- [ ] Secrets management (server-side `.env`, never committed — JWT
      signing key, DB credentials, future OAuth keys from Axis 2.3).
- [ ] A process manager so the API restarts on its own after a crash or
      a server reboot (pm2, or a systemd service if you're on Docker
      directly with `restart: always`).
- [ ] Regular database backups (cron + `pg_dump`, or a simple file copy
      if you stay on SQLite).
- [ ] Centralized logs with rotation (otherwise the disk fills up).
- [ ] (Optional but recommended) basic monitoring — an uptime check,
      an alert if the API stops responding.

### 1.6 CI/CD

- [ ] Pipeline (GitHub Actions): lint + `tsc --noEmit` on every PR.
- [ ] API deployment pipeline: build → push to the server (SSH + docker
      compose pull/up, or a personal Docker registry) on merge to
      `master`.

---

## Axis 2 — Finish the incomplete features 🔴/🟠

### 2.1 Cleaning (chores) — 🔴 currently 100% mock

- [ ] Create the server tables `chores` and `chore_completions` (see
      Axis 1.2) and the matching endpoints.
- [ ] Replace the logic in [lib/cleaning.ts](./lib/cleaning.ts) (which
      currently rotates in-memory data pulled from
      [mocks/data.ts](./mocks/data.ts)) with calls to the new
      repository — the pure rotation/assignment logic can stay on the
      client if it doesn't need the server to compute, but the source
      of truth (who did what, when) must come from the server.
- [ ] Add methods to `AppStateContext` (`addChore`, `completeChore`,
      `deleteChore`...) following the pattern already used for the
      calendar.
- [ ] Remove the `Alert.alert("...", "Not implemented yet.")` calls on
      [app/(tabs)/cleaning.tsx](./app/(tabs)/cleaning.tsx) and the
      matching FAB in [components/ui/Fab.tsx](./components/ui/Fab.tsx).
- [ ] Decide on the final rotation rules (currently baked into the
      mocks): who gets assigned what, how it rotates on due date.

### 2.2 Expenses (shared spending) — 🔴 currently 100% mock

- [ ] Create the server tables `expenses` and `expense_splits`.
- [ ] Replace [lib/expenses.ts](./lib/expenses.ts) (balance calculation
      and debt simplification, currently run on mock data) with server
      calls for persistence; the debt-simplification calculation itself
      can stay a pure client-side computation from the fetched data, or
      move server-side if you want a single source of truth for the
      math — decide as a team.
- [ ] Add `AppStateContext` methods (`addExpense`, `deleteExpense`,
      `settleUp`...).
- [ ] Remove the `Alert.alert(...)` calls on
      [app/(tabs)/expenses.tsx](./app/(tabs)/expenses.tsx).
- [ ] Define what happens when a roommate is removed / changes
      apartment while expenses are already split with them (a case the
      current mock doesn't cover).

### 2.3 Real calendar connections (Google/Apple/Outlook/Samsung) — 🟠

Currently fully simulated in
[lib/repositories/calendarConnections.ts](./lib/repositories/calendarConnections.ts):
no real account is ever contacted. Making this real means **each
provider is its own project**:

- [ ] **Google Calendar**: create a Google Cloud project, enable the
      Calendar API, configure the OAuth consent screen, run an OAuth2
      flow (the server needs a callback endpoint), store refresh tokens
      server-side (encrypted), sync periodically or via webhook push
      (Google's `watch()` API).
- [ ] **Microsoft Outlook**: same idea via Microsoft Graph API + an
      Azure AD app registration.
- [ ] **Apple Calendar**: no simple consumer-facing OAuth — goes through
      CalDAV with app-specific (iCloud) credentials; more friction, worth
      weighing against the effort.
- [ ] **Samsung Calendar**: no equivalent public API — document as
      unsupported, or drop the option from the UI rather than leaving it
      simulated indefinitely (right now the UI already explicitly says
      "simulated", so the most honest short-term option is: **keep the
      simulated mode clearly labeled as such**, and only build the real
      version for Google/Outlook, which actually have accessible public
      APIs).
- [ ] In every case: disconnecting (the button already exists in the
      app) must actually revoke the token with the provider, not just
      delete the local row.
- [ ] 🟡 Given the scope, consider shipping v1 of production **without**
      real calendar connections (keep the simulated mode, clearly
      labeled in the UI) and handling this in v2 — it's a self-contained
      project that doesn't block anything else.

### 2.4 Push notifications — 🔴 currently disabled with a "not available yet" message

See [app/(tabs)/apartment.tsx:280-287](<./app/(tabs)/apartment.tsx>) —
the Notifications row just shows an alert saying it's not launched yet.

- [ ] Add `expo-notifications` to the project.
- [ ] Request permission + fetch the Expo push token on login, send it
      to the server (new endpoint, see Axis 1.3), and store it per
      user/device.
- [ ] The **server** must send the actual pushes (via the Expo Push API
      or a third-party service) on relevant events: a new join request
      (seen by the owner), a request accepted (seen by the requester), a
      chore assigned to me / coming due, a new expense added.
- [ ] Handle the token lifecycle (renewal, removal on logout/uninstall).
- [ ] Replace the pre-launch `Alert.alert` with a real ON/OFF
      notifications toggle once the above is in place.
- [ ] Required EAS config: APNs credentials (iOS) and FCM (Android) so
      pushes work in production builds (not just Expo Go).

---

## Axis 3 — Security 🔴

*(Client-side `expo-secure-store` refresh wiring and server-side security items below are deferred until Axis 1 (Backend API) is defined.)*

- [ ] **Password hashing**: replace the salted, iterated SHA-256 in
      [lib/auth/password.ts](./lib/auth/password.ts) (chosen only
      because there was no backend to run bcrypt on) with **bcrypt or
      argon2 on the server**. Plaintext passwords should never travel or
      be stored anywhere except as that server-side hash.
- [ ] **Sessions / tokens**: replace the plain `userId` stored in
      AsyncStorage ([lib/auth/session.ts](./lib/auth/session.ts)) with a
      real signed token (JWT or an opaque session) issued by the server
      on login, with expiry + refresh. Store the token on the app side
      with `expo-secure-store` (not raw AsyncStorage — it's a secret
      now, not just an id).
- [ ] **API input validation**: validate every payload received
      server-side (zod or equivalent) — don't rely on the client-side
      validation that already exists
      ([lib/auth/validators.ts](./lib/auth/validators.ts)), which is
      still useful for UX but not for security.
- [ ] **Rate limiting** on `/auth/login` and `/auth/signup` (brute-force
      / account-enumeration protection).
- [ ] **HTTPS everywhere** (see Axis 1.5) — no API call in the clear
      once in production.
- [ ] **CORS** configured strictly on the API (if a web version ends up
      publicly exposed).
- [ ] **Server-side authorization**: consistently check server-side that
      a user can only act on **their own** apartment's data (e.g. it
      should be impossible to call the calendar API for another
      apartment just by changing an id in the request). None of this
      exists today since everything is local to the device.
- [ ] **Real calendar privacy** (also see Axis 2): today
      `calendarPrivate` is just a display convention at the screen level
      — every row lives in the same database, so in theory anyone can
      read anything. Server-side, the endpoint itself must never return
      a private event's title/description to anyone but its owner — it
      shouldn't rely on the screen to hide it.
- [x] **Initial dependency audit (`npm audit`)**: ran `npm audit` and
      applied safe non-breaking fixes on branch `Abdullah` (**0 critical,
      0 high** remaining; 5 dev/build-only moderate advisories documented
      and intentionally left untouched to avoid a breaking downgrade off
      Expo SDK 58).
- [ ] **Recurring dependency audit in CI**: add an `npm audit` step to
      GitHub Actions once CI (Axis 1.6) is set up.

---

## Axis 4 — Mobile app robustness 🟠

- [x] **Shared error/loading/offline UI & bootstrap recovery**: added
      themed UI primitives (`ErrorBanner`, `ErrorState`, `LoadingState`,
      `OfflineScreen` under `components/ui/`) and wired recoverable
      bootstrap error handling into [app/index.tsx](./app/index.tsx) and
      [context/AppStateContext.tsx](./context/AppStateContext.tsx) so
      failures render a clean recoverable state instead of hanging on a
      blank screen.
- [ ] **Live API network states**: wire dropped connections, 4xx/5xx
      errors, timeouts, and per-screen retry states into every
      API-backed screen once Axis 1 endpoints are live.
- [x] **Web dark mode**: updated
      [components/useColorScheme.web.ts](./components/useColorScheme.web.ts)
      with a hydration-safe `useSyncExternalStore` wrapper around
      `Appearance` so web respects `prefers-color-scheme` without SSR
      hydration mismatches.
- [ ] **`app.json` → `web.output: "single"`**: deferred until Axis 1 —
      worth re-evaluating once the real backend is in place (currently
      forced to a classic SPA because the `"server"` default rendered a
      blank page).
- [x] **Tests**: configured Jest + `jest-expo` with TypeScript path
      alias support (`npm test`) and added unit tests for pure logic and
      error normalization (`lib/__tests__/`: **7 test suites / 59 tests
      passing** covering `calendarRecurrence`, `calendarGrid`,
      `cleaning`, `expenses`, `validators`, `isStrongPassword`, and
      `errors`).
- [x] **Consistent error handling (`AppError`)**: standardized
      [lib/errors.ts](./lib/errors.ts) with structured `AppError`
      (`code`, `retryable`, safe user-facing messages), `toAppError()`
      normalizer, `isConnectivityError()`, unit tests
      ([lib/__tests__/errors.test.ts](./lib/__tests__/errors.test.ts)),
      and audited `try/catch` blocks across
      [context/AppStateContext.tsx](./context/AppStateContext.tsx) and
      screens.

---

## Axis 5 — Getting ready to publish 🟡

*(handle once Axes 1-3 are in place — no point before that.)*

- [ ] EAS Build config (`eas.json`) for production iOS/Android builds
      pointing at the production API URL (vs. a possible staging
      server).
- [ ] Push notification credentials (Axis 2.4) registered in EAS.
- [ ] Privacy policy + terms of service — becomes necessary as soon as
      real personal data (accounts, passwords, calendars, expenses) is
      stored for real, especially if hosted in Europe (GDPR: right to
      export/delete data, purpose of collection, retention period).
- [ ] Store copy/screenshots (if App Store / Play Store publication is
      planned), "Data safety" / "App Privacy" forms that require listing
      exactly what data is collected — directly tied to the previous
      point.
- [ ] Crash/error reporting in production (Sentry or equivalent) so you
      know what breaks once you're not the one testing anymore.
- [ ] Final icon/splash assets (currently `assets/logo.jpg` reused
      everywhere).

---

## Suggested split between the two of you

A split that minimizes blocking dependencies between you two:

- **Person A — "Server"**: all of Axis 1 (API + deployment + CI/CD) +
  Axis 3 (security, which lives almost entirely server-side) + Axis 2.4
  (notifications, which mostly needs the server).
- **Person B — "App"**: wiring up the HTTP client once A's API is
  available (Axis 1.4), then Axis 2.1/2.2 (cleaning/expenses on the
  screen + context side), then Axis 4 (robustness/network states),
  Axis 5.

Mandatory sync point: **the API contract** (endpoints, request/response
shapes). The most efficient approach is to pin that down together first
(possibly starting with API mocks while A builds the real thing), so B
isn't blocked waiting on A to finish the server.

Axis 2.3 (real calendar connections) is the most self-contained and the
highest effort-for-payoff — a good candidate to tackle last, or even
after the first release goes live.
