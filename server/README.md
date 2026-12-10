# roomly-api

Axis 1 backend for Roomly (see [../TODO.md](../TODO.md) and
[../CLAUDE.md](../CLAUDE.md)) — Express + SQLite, one JSON endpoint per
thing the app used to do directly against on-device SQLite.

## Local development

```bash
cd server
cp .env.example .env    # then edit JWT_SECRET to something random
npm install
npm run dev              # http://localhost:3001
```

Point the app at it by setting `EXPO_PUBLIC_API_URL=http://localhost:3001`
in the repo root's `.env` (see `../.env.example`). On a physical device
(not web/simulator), `localhost` means the device itself — use your
computer's LAN IP instead (e.g. `http://192.168.1.50:3001`).

## Deploying on the homelab server

Following the conventions in `DEPLOYMENT.md` — every project gets its own
folder under `~/docker/projets/<name>/`, joins the shared `proxy` Docker
network NPM is on, and gets one NPM Proxy Host entry. No host port is
published; NPM reaches the container by name on that network.

1. Get this folder onto the server (from the repo root, push to GitHub
   and clone there, or stream just this folder over SSH):
   ```bash
   ssh -p 2026 louis@louis-drnn.duckdns.org "mkdir -p ~/docker/projets/roomly-api"
   tar --exclude='node_modules' --exclude='dist' --exclude='data' -czf - -C server . \
     | ssh -p 2026 louis@louis-drnn.duckdns.org "tar -xzf - -C ~/docker/projets/roomly-api"
   ```
2. On the server, create the real `.env` (never commit this — it holds
   `JWT_SECRET`):
   ```bash
   ssh -p 2026 louis@louis-drnn.duckdns.org
   cd ~/docker/projets/roomly-api
   cp .env.example .env
   nano .env   # set JWT_SECRET to a long random string, e.g.:
               # node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. Build and start it:
   ```bash
   docker compose up --build -d
   ```
4. Verify it's reachable on the `proxy` network (isolates "is my
   container OK" from "is NPM configured right"):
   ```bash
   docker exec nginx-proxy-manager curl -s -o /dev/null -w 'HTTP %{http_code}\n' http://roomly-api:3001/health
   ```
   Should print `HTTP 200`.
5. In NPM's web UI (`http://louis-drnn.duckdns.org:81`, or tunnel to it
   per `DEPLOYMENT.md` if working from outside the home network): **Proxy
   Hosts → Add Proxy Host**
   - Domain Names: `roomly-api.louis-drnn.duckdns.org` (the wildcard
     subdomain resolves with no extra DuckDNS step)
   - Scheme: `http`, Forward Hostname/IP: `roomly-api`, Forward Port: `3001`
   - Block Common Exploits: on
   - SSL tab: Request a new SSL Certificate, Force SSL
6. Set `EXPO_PUBLIC_API_URL=https://roomly-api.louis-drnn.duckdns.org` for
   production app builds (EAS env config — see TODO.md Axis 5).

## What's intentionally not here yet

Per `TODO.md`: real OAuth calendar sync (Axis 2.3 — calendar connections
below stay simulated, same as before, just server-side now), push
notifications (Axis 2.4), rate limiting / stricter CORS (Axis 3), and
CI/CD (Axis 1.6).
