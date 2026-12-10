# Roomly — TODO before going to production

This file lists everything left to do to take Roomly from its current
state — "visual skeleton + on-device SQLite for some features" — to an
app that's actually deployable, hosted on a personal server. Each axis
is scoped so it can be picked up independently (by you or your
colleague), with enough technical detail to turn a section into tickets.

Reading key: 🔴 blocking for any production release · 🟠 important but
can be worked around short-term · 🟡 nice-to-have / can wait for a v2.

---

## Axis 0 — Understanding the paradigm shift ✅ done

~~Today, **every phone has its own local SQLite database**~~ — no longer
true: there's now a real server in [server/](./server) with one shared
SQLite database, and the app is an HTTP client (see Axis 1 below). This
section is kept for context on *why* Axis 1 looked the way it did.

Moving to a personal server meant:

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

## Axis 1 — Server backend 🔴 mostly done

*(Natural candidate for one person owning "the server" end to end.)*

### 1.1 Technical choices — decided

- [x] API stack: **Express** (REST, not Fastify/NestJS/tRPC — simplest to
      document and deploy, no monorepo tooling needed).
- [x] Server database: **SQLite**, via Node's built-in `node:sqlite`
      (not Postgres, not better-sqlite3 — the latter needed a native
      build toolchain this environment didn't have; `node:sqlite` ships
      inside Node 22.5+ with zero native deps, just the
      `--experimental-sqlite` flag — already wired into
      `server/package.json`'s scripts and `server/Dockerfile`'s `CMD`).
      Lighter than Postgres for a personal homelab box already running
      several containers; the schema carries over from the old
      `lib/db/client.ts` almost unchanged.
- [x] No ORM — hand-written SQL via `db.prepare(...).get/all/run(...)`,
      same style the old repositories already used.
- [x] Protocol: **REST**, zod-validated request bodies.

### 1.2 Server-side data model — done

See [server/src/db.ts](./server/src/db.ts): same tables as the old
`lib/db/client.ts` (`users`, `apartments`, `apartment_members`,
`join_requests`, `calendar_events`, `calendar_connections`, `chores`,
`expenses`, `expense_splits`), now with `updated_at` columns on
`users`/`apartments`/`chores`. Foreign keys and uniqueness constraints
(`invite_code`, `username`) carried over as-is.

- [ ] `chore_completions` history table (real done/undone history
      instead of just a `done` boolean) — still not done, same gap the
      local version had.

### 1.3 Endpoints — done (except push tokens)

All implemented in [server/src/routes/](./server/src/routes) with
`requireAuth` + per-apartment membership checks
(`requireMembership` in [server/src/shared.ts](./server/src/shared.ts)):
auth (signup/login/me), apartments (create/mine/by-code/join-requests),
join-requests (create/mine/cancel/respond), calendar-events (CRUD),
calendar-connections (list/connect/disconnect — still simulated, see
Axis 2.3), chores (CRUD/done/reassign), expenses (CRUD).

- [ ] **Push tokens** (register/remove an Expo Push token) — not built;
      genuinely depends on Axis 2.4 (push notifications) existing first,
      so there's nothing useful to do with a stored token yet.
- [ ] `POST /auth/logout` wasn't added as an endpoint — JWTs are
      stateless here (see Axis 3 note below), so "logout" is just the
      app deleting its locally-stored token; there's nothing for the
      server to do.

### 1.4 HTTP client on the app side — done

- [x] [lib/api/client.ts](./lib/api/client.ts): base URL from
      `EXPO_PUBLIC_API_URL`, attaches the stored bearer token, 401 clears
      the session, non-2xx throws `AppError` with the server's message.
- [x] Every `lib/repositories/*.ts` file rewritten to call it instead of
      `getDb()` — same exported function names/signatures, so
      `AppStateContext` barely changed (it now calls `getCurrentUser()`
      on cold start instead of looking up a local id by a stored userId,
      since the session holds a JWT now, not a plain id).
- [x] `app/index.tsx`'s existing spinner now also resolves (and falls
      back to the logged-out redirect) if the server is unreachable on
      cold start, instead of hanging.
- [x] API URL is configurable via `EXPO_PUBLIC_API_URL` (root
      `.env`/`.env.example`) — no `app.config.ts` conversion needed,
      Expo exposes `EXPO_PUBLIC_*` vars to app code automatically.

### 1.5 Deploying on the personal server — code ready, deploy step is yours

- [x] `server/Dockerfile` (multi-stage, `node:22-alpine`) +
      `server/docker-compose.yml` (no host port, joins the external
      `proxy` network, bind-mounts `./data` for the SQLite file) — drops
      into the exact recipe in `DEPLOYMENT.md` (one folder under
      `~/docker/projets/<name>/`, routed by NPM, no router changes
      needed).
- [x] Secrets: `server/.env` (gitignored) holds `JWT_SECRET`; never
      committed, `server/.env.example` documents the shape.
- [x] `restart: unless-stopped` in the compose file covers "restarts
      after a crash/reboot" — no separate process manager needed inside
      the container.
- [ ] **Actually getting it onto the homelab box** (clone/stream the
      `server/` folder, `docker compose up --build -d`, add the NPM Proxy
      Host entry) is a step only you can do — it needs SSH access to
      `louis-drnn.duckdns.org` that isn't available from here. Exact
      commands are in [server/README.md](./server/README.md). Per
      `homelab-guide.md`'s 13 Nov audit, double-check the laptop is
      actually powered on and plugged into Ethernet first — nothing
      answered externally as of that check.
- [ ] Database backups (`~/backup.sh` already covers `~/docker/` broadly
      per `homelab-guide.md` §10 — just confirm `roomly-api`'s `data/`
      folder is under `~/docker/projets/`, which it will be if deployed
      per `server/README.md`, so no extra script needed).
- [ ] Reverse proxy / HTTPS / domain: not a separate step — this is the
      existing NPM + DuckDNS setup, just one more Proxy Host entry (see
      `server/README.md` step 5).

### 1.6 CI/CD — not done

- [ ] Pipeline (GitHub Actions): lint + `tsc --noEmit` on every PR (now
      two projects to check — app root and `server/`).
- [ ] API deployment pipeline: build → push to the server (SSH + docker
      compose pull/up, or a personal Docker registry) on merge to
      `master`. Still manual for now — see `server/README.md`.

---

## Axis 2 — Finish the incomplete features 🔴/🟠

### 2.1 Cleaning (chores) — 🟠 server-backed now, a few behaviors still open

Done: chores persist server-side in the `chores` table
([server/src/routes/chores.ts](./server/src/routes/chores.ts)), with
add/toggle-done/rotate/delete wired through `AppStateContext` →
[lib/repositories/chores.ts](./lib/repositories/chores.ts) → the API.
Server-side authorization (only apartment members can touch a given
apartment's chores) is in via `requireMembership`
([server/src/shared.ts](./server/src/shared.ts)). `lib/cleaning.ts` stays
pure client-side assignment/filter logic on top of that.

- [ ] `chore_completions` history table instead of just a `done` boolean
      — still not built (see Axis 1.2).
- [ ] Decide on the final rotation rules: who gets assigned what, how
      it rotates on due date (today rotation is manual, via the repeat
      icon in the header — there's no automatic "rotate when overdue").

### 2.2 Expenses (shared spending) — 🟠 server-backed now, a few behaviors still open

Done: expenses and their splits persist server-side in the `expenses` +
`expense_splits` tables
([server/src/routes/expenses.ts](./server/src/routes/expenses.ts)), with
add/delete wired through `AppStateContext` →
[lib/repositories/expenses.ts](./lib/repositories/expenses.ts) → the API.
`lib/expenses.ts` stays pure client-side balance calculation, debt
simplification, and filtering on top of the fetched data (kept
client-side rather than moved server-side — it's pure and cheap to
recompute, and keeping it client-side meant zero screen changes). Server-
side authorization is in via the same `requireMembership` check as
chores.

- [ ] Add a real "settle up" action (today marking a split settled isn't
      exposed in the UI — splits are created pre-settled only for the
      payer's own share).
- [ ] Define what happens when a roommate is removed / changes
      apartment while expenses are already split with them (not handled
      today, local or server).

### 2.3 Real calendar connections (Google/Apple/Outlook/Samsung) — 🟠

Currently fully simulated server-side in
[server/src/routes/calendarConnections.ts](./server/src/routes/calendarConnections.ts)
(moved there from the old on-device repository, same simulated behavior):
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

- [x] **Password hashing**: the local SHA-256 scheme is gone — passwords
      are bcrypt-hashed server-side
      ([server/src/auth/password.ts](./server/src/auth/password.ts)).
      Plaintext never travels anywhere except the signup/login request
      body itself (over HTTPS once deployed, see Axis 1.5).
- [x] **Sessions / tokens**: the app stores a real server-issued JWT
      ([server/src/auth/jwt.ts](./server/src/auth/jwt.ts), 30-day expiry)
      via `expo-secure-store`
      ([lib/auth/session.ts](./lib/auth/session.ts)), not a plain userId
      in AsyncStorage.
      - [ ] No refresh-token flow and no server-side revocation/blacklist
            — a stolen token stays valid until it expires on its own, and
            "logout" is purely local. Fine for a personal app, worth
            revisiting for anything handling more sensitive data.
- [x] **API input validation**: every endpoint validates its body with
      zod server-side ([server/src/routes/](./server/src/routes)) — the
      client-side checks in
      [lib/auth/validators.ts](./lib/auth/validators.ts) and
      [lib/auth/password.ts](./lib/auth/password.ts) are UX-only now, not
      the security boundary.
- [ ] **Rate limiting** on `/auth/login` and `/auth/signup` (brute-force
      / account-enumeration protection) — not built.
- [ ] **HTTPS everywhere** (see Axis 1.5) — depends on the NPM Proxy Host
      + Let's Encrypt step you still need to do on the server.
- [ ] **CORS** configured strictly on the API — currently wide open
      (`cors()` with no options in
      [server/src/app.ts](./server/src/app.ts)); fine while only this app
      calls it, worth restricting to the app's own origin before anything
      else is exposed publicly.
- [x] **Server-side authorization**: every apartment-scoped route checks
      the authenticated user is actually a member (`requireMembership` in
      [server/src/shared.ts](./server/src/shared.ts)) and join-request
      responses check `owner_id` — verified by hand (two real accounts,
      one stranger account correctly got a 403).
- [ ] **Real calendar privacy** (also see Axis 2): still not done —
      `calendarPrivate` is still only a display convention at the screen
      level; the server returns every field to every apartment member
      regardless. Deliberately deferred — see
      [server/src/routes/calendarEvents.ts](./server/src/routes/calendarEvents.ts).
- [x] **Initial dependency audit (`npm audit`)**: ran on the app root on
      branch `Abdullah` with safe non-breaking fixes applied (**0
      critical, 0 high** remaining; 5 dev/build-only moderate advisories
      documented and intentionally left untouched to avoid a breaking
      downgrade off Expo SDK 58); `server/`'s own `npm audit` is
      separately clean as of this writing (zod was bumped to v4 there
      specifically to avoid a high-severity advisory in v3).
- [ ] **Recurring dependency audit in CI**: add an `npm audit` step to
      GitHub Actions once CI (Axis 1.6) is set up — now two
      `package.json`s to cover (app root and `server/`).

---

## Axis 4 — Mobile app robustness 🟠

- [x] **Shared error/loading/offline UI & bootstrap recovery**: added
      themed UI primitives (`ErrorBanner`, `ErrorState`, `LoadingState`,
      `OfflineScreen` under `components/ui/`) and wired recoverable
      bootstrap error handling into [app/index.tsx](./app/index.tsx) and
      [context/AppStateContext.tsx](./context/AppStateContext.tsx) so
      failures render a clean recoverable state instead of hanging on a
      blank screen. Now wired to the real server:
      [lib/api/client.ts](./lib/api/client.ts) throws a status-carrying
      error on a failed fetch / non-2xx response, `toAppError` maps that
      to the right code, and `getCurrentUser()`
      ([lib/repositories/users.ts](./lib/repositories/users.ts))
      distinguishes "token is just stale" (401/404 → silently log out)
      from "server is actually unreachable" (anything else →
      `bootstrapError`, which is what triggers `OfflineScreen`/`ErrorState`
      on cold start).
- [ ] **Live per-screen network states**: cold start is covered (above),
      but individual screen actions (add a chore, post an expense, …)
      still just show `toAppError(err).message` inline with no retry
      affordance — worth extending the `ErrorBanner`/retry pattern to
      those actions now that Axis 1 endpoints are live.
- [x] **Web dark mode**: updated
      [components/useColorScheme.web.ts](./components/useColorScheme.web.ts)
      with a hydration-safe `useSyncExternalStore` wrapper around
      `Appearance` so web respects `prefers-color-scheme` without SSR
      hydration mismatches.
- [ ] **`app.json` → `web.output: "single"`**: Axis 1 is done now, so
      this is worth actually retesting (`npx expo start --web` with
      `"server"` or `"static"`) rather than staying deferred — not done
      as part of this change.
- [x] **Tests**: configured Jest + `jest-expo` with TypeScript path
      alias support (`npm test`) and added unit tests for pure logic and
      error normalization (`lib/__tests__/`: **7 test suites / 59 tests
      passing** covering `calendarRecurrence`, `calendarGrid`,
      `cleaning`, `expenses`, `validators`, `isStrongPassword`, and
      `errors`) — these all cover pure, DB-agnostic logic so they keep
      passing unchanged after the Axis 1 server move.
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
