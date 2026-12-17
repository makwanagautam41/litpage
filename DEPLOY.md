# Production deployment: Vercel (web) + VPS (API)

This app was originally built to run as one Node process serving both the API and the built web app.
The split setup below runs:

- **Web app** on Vercel: `https://app.example.com`
- **API + SQLite + uploaded files** on a VPS: `https://api.example.com` (Docker, currently exposed directly on port 3001; Caddy is optional/later)

> **Use one custom domain with subdomains**: `app.example.com` and `api.example.com`.
> They are "same-site" for cookies, so the `SameSite=Lax` session cookie works in all browsers.
> If you put the frontend on a `*.vercel.app` domain and the API on a different domain, you must set
> `NC_COOKIE_SAMESITE=None`, and some browsers will still block the cookie as a third-party cookie.
> For production use, point a custom domain at Vercel.

## 1. Push the code to your own GitHub repository

The repo is already prepared for this split (backend CORS/cookie support, configurable frontend API URL,
`Dockerfile.server`, `docker-compose.yml`, `vercel.json`).

```bash
# inside the project folder
rm -f package-lock.json                 # repo uses pnpm; don't commit an npm lockfile
# if this copy has no .git folder, start a fresh repo first: git init -b main
git remote -v                           # currently points to the upstream repo
git remote remove origin
git remote add origin git@github.com:<your-username>/<your-repo>.git
git add .
git commit -m "Prepare split deployment"
git push -u origin main
```

Notes:

- `.gitignore` excludes `.env*` and `apps/server/data/`; double-check `git status` before pushing.
- The Docker image is `makwanagautam/litepage-server:latest` (Docker Hub).
- Build and push it from your machine with:
  ```bash
  docker login
  npm run docker:publish
  ```
- `.github/workflows/deploy.yml` is the only workflow: every push to `main` SSHes into the VPS,
  runs `docker compose pull`, and recreates the container with the new image.
- GitHub repo secrets required: `VPS_HOST`, `VPS_SSH_USER`, `VPS_SSH_PORT` (optional, default 22),
  `VPS_DEPLOY_PATH` (e.g. `/opt/litpage`), `VPS_SSH_PRIVATE_KEY`, `VPS_SSH_KNOWN_HOSTS`.
- The repo uses **pnpm 10.32.1** and **Node 26** (required by the backend). Run `npm install -g pnpm@10.32.1`
  locally if needed.

## 2. DNS records

At your domain/DNS provider, create:

| Type | Name | Value |
|---|---|---|
| A | `api` | `<your VPS IPv4>` |
| A / CNAME | `app` | Vercel's value from Project → Domains (e.g. `cname.vercel-dns.com` or `76.76.21.21`) |

Replace every `api.example.com` / `app.example.com` below with your real domains, including in
`vercel.json` (`rewrites[0].destination`).

## 3. Deploy the backend on the VPS

Recommended VPS: Ubuntu 24.04, 2 vCPU / 2 GB RAM (1 GB can work), 20 GB disk.

```bash
# as root or a sudo user
apt update && apt upgrade -y
apt install -y docker.io docker-compose-v2 git ufw sqlite3

# firewall: SSH + direct API port (3001) for now
ufw allow OpenSSH
ufw allow 3001/tcp
# later, if you put Caddy in front: ufw allow 80/tcp && ufw allow 443/tcp
ufw enable

# Clone your new repo once (the VPS only needs docker-compose.yml and .env at this path;
# automatic deploys only pull the Docker image, they do not pull git on the VPS)
git clone https://github.com/<your-username>/<your-repo>.git /opt/litpage
cd /opt/litpage
```

Create the backend environment file from the example:

```bash
cp .env.example .env
nano .env
```

Required values:

```dotenv
NC_PUBLIC_URL=https://app.example.com
NC_ALLOWED_ORIGINS=https://app.example.com
NC_BOOTSTRAP_EMAIL=you@example.com
NC_BOOTSTRAP_PASSWORD=use-a-long-random-password
NC_SMTPLITE_API_KEY=<your SMTPLite API key>
```

Outgoing email (login codes, invites, notifications) goes exclusively through the SMTPLite API. If SMTPLite runs
on the same VPS in its own Docker stack (network `smtplite`, service `smtp-server:5000`), the included compose file
joins that external network and sets `NC_SMTPLITE_BASE_URL` to `http://smtp-server:5000` by default — no Tailscale
hop is needed. Otherwise the default base URL is a Tailscale hostname (`smtplite-api.tail69e379.ts.net`), so the VPS
must be able to reach it (join the tailnet with Tailscale, or set `NC_SMTPLITE_BASE_URL` to another reachable HTTPS
URL).
Optional: AI keys (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`).
Do **not** set `NC_DEMO_MODE` or `NC_DEV_LOGIN_CODES` for a personal production instance.

Publish the image from your machine first (run this in the repo root):

```bash
docker login
npm run docker:publish
```

Then on the VPS, pull and start it:

```bash
docker compose pull litpage-server-api
docker compose up -d --wait --wait-timeout 120
docker compose logs -f litpage-server-api          # expect "[server] listening on http://0.0.0.0:3001"
curl -I http://127.0.0.1:3001/      # any HTTP response means the server is up
```

The Docker Hub repository `makwanagautam/litepage-server` should be public (or log in on the VPS
with `docker login` using an account/token that can read it).

The API is exposed directly at `http://<VPS_IP>:3001` (Docker publishes `3001:3001`) and
`NC_TRUST_PROXY=0` because there is no reverse proxy in front. SQLite and uploaded files live in
the Docker volume `litpage-data` mounted at `/data`.

After this first manual setup, pushes to `main` deploy automatically through
`.github/workflows/deploy.yml` (VPS `docker compose pull` → `docker compose down` →
`docker compose up -d --wait`).

> **Note:** Vercel serves the frontend over HTTPS, so calling an `http://<IP>:3001` API from it will be
> blocked as mixed content (and WebSocket/cookies need HTTPS). For the final Vercel split, put HTTPS in front
> of the API later (the `deploy/Caddyfile` is kept for that, or use Cloudflare/Nginx). Direct Docker on
> port 3001 is fine for getting the server running now.

### Optional later: HTTPS reverse proxy (Caddy — not used right now)

`deploy/Caddyfile` is kept in the repo for later. When you're ready for HTTPS, install Caddy, copy that
file to `/etc/caddy/Caddyfile`, replace the domain, remove the direct `3001:3001` port mapping (bind
`127.0.0.1:3001:3001`) and set `NC_TRUST_PROXY: "1"` in `docker-compose.yml`.

### Backups

Back up `/data/litpage.db` and `/data/files` regularly. Example consistent SQLite backup
(check the volume name with `docker volume ls`; it is usually `<project>_litpage-data`):

```bash
mkdir -p /opt/litpage/backups
docker run --rm -v litpage_litpage-data:/data -v /opt/litpage/backups:/backup alpine \
  sh -c 'apk add --no-cache sqlite >/dev/null && sqlite3 /data/litpage.db ".backup /backup/litpage-$(date +%F).db" && cp -a /data/files /backup/files-$(date +%F)'
```

Run that daily with cron/systemd and copy `/opt/litpage/backups` off the server occasionally.

## 4. Deploy the frontend on Vercel

1. Go to Vercel → **Add New → Project** → import your new GitHub repo.
2. Project settings:
   - **Root Directory**: repository root (`.`)
   - **Framework Preset**: Vite (config comes from `vercel.json`)
   - **Install Command**: `pnpm install --frozen-lockfile`
   - **Build Command**: `pnpm --filter @nc/web build`
   - **Output Directory**: `apps/web/dist`
   - **Node.js Version**: 26.x if available (otherwise 24.x is fine for building the frontend)
3. Environment Variables (Production):

   ```text
   VITE_API_URL = https://api.example.com
   ```

   `VITE_API_URL` is baked in at build time, so redeploy after changing it.
4. Edit `vercel.json` in your repo before the first deploy and replace
   `https://api.example.com` in the `/files` rewrite with your real API domain, then push.
5. Deploy, then add the custom domain `app.example.com` in Vercel → Settings → Domains and follow
   the DNS instructions.

Preview deployments get their own `*.vercel.app` URL; because cookies are not same-site with
`api.example.com`, sign-in may not persist there. Use the production `app.example.com` domain.

## 5. Verify the deployment

1. Open `https://app.example.com` and sign in with `NC_BOOTSTRAP_EMAIL` / `NC_BOOTSTRAP_PASSWORD`
   ("Continue with a password"). On an existing database, keep the same account/workspace.
2. Check the browser console: no CORS or mixed-content errors; the sync indicator should be online
   (WebSocket to `wss://api.example.com/ws`).
3. Create a page, upload an image (uploads go directly to `https://api.example.com/api/upload`),
   verify the image renders.
4. Try AI streaming (if an AI key is configured) and a file export download.
5. Check `curl -i -X OPTIONS https://api.example.com/api/rpc/listMyWorkspaces -H "Origin: https://app.example.com" -H "Access-Control-Request-Method: POST"`
   returns `204` with `Access-Control-Allow-Origin: https://app.example.com`.
6. Restart the container and confirm data survives:

   ```bash
   docker compose restart litpage-server-api
   ```

## Updating later

```bash
# From your machine: build + push the new image to Docker Hub
npm run docker:publish

# Then push to main → GitHub Actions makes the VPS pull + restart automatically.
# Manual VPS alternative:
cd /opt/litpage && docker compose pull litpage-server-api && docker compose down && docker compose up -d --wait --wait-timeout 120 --remove-orphans

# If you changed docker-compose.yml (not app code), also update the copy on the VPS:
cd /opt/litpage && git pull
```

## Troubleshooting

- **Login appears to succeed but you're logged out**: domain is cross-site or cookie blocked.
  Use `app.example.com` + `api.example.com` (same registrable domain) and HTTPS on both.
- **403 "Cross-site request blocked"**: `NC_ALLOWED_ORIGINS` must exactly match the browser origin
  (scheme + host, no trailing slash), e.g. `https://app.example.com`. Restart the container after changing `.env`.
- **Images under `/files/...` show 404 on Vercel**: fix the `/files/:path*` rewrite destination in
  `vercel.json` and redeploy.
- **WebSocket offline**: confirm port 3001 (or your future HTTPS proxy for `/ws`) is reachable and
  `NC_ALLOWED_ORIGINS` includes the frontend origin.
- **Uploads fail**: make sure `/data` volume is writable and the VPS firewall allows port 3001.
- **Emails link to the wrong host**: set `NC_PUBLIC_URL` to the frontend URL (`https://app.example.com`).
