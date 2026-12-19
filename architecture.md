# Local_llm / VaultNAS — System Architecture

This document describes the current architecture of the **Local_llm** project (product name shown in UI: **Ashith NAS / VaultNAS**) as implemented in this repository and as deployed on the current host.

> Scope note: this is an architecture snapshot of the code + host config inspected on 2026-12-19. Runtime process state (PIDs, active transcodes) changes over time.

---

## 1) High-level overview

A self-hosted NAS/media server with a React SPA frontend and a FastAPI backend.

- **Frontend:** React + Vite SPA (`nas-server/frontend`) built to static assets and served by FastAPI.
- **Backend:** FastAPI app (`nas-server/backend/main.py`) exposing auth, file explorer, movie streaming, and music streaming APIs.
- **Storage:** Local filesystem under `nas-server/backend/storage/` (per-user cloud files + shared movies/music libraries).
- **Public access:** Cloudflare Tunnel (`cloudflared`) routes `https://vaultnas.site` -> local backend `http://localhost:8000`.
- **Process management:** systemd units for backend and tunnel (`/etc/systemd/system/nas-backend.service`, `/etc/systemd/system/vaultnas-tunnel.service`).

Planned/placeholder (not implemented as real AI serving): “Local AI / LLM Hosting” page exists in UI as “Coming Soon”.

---

## 2) Repository layout (relevant)

```text
Local_llm/
├── README.md
├── architecture.md                      # this document
├── docs/
│   ├── superpowers/specs/2026-08-06-music-section-design.md
│   └── superpowers/plans/2026-08-06-music-section.md
└── nas-server/
    ├── .env.example                     # env var template (JWT/CORS)
    ├── requirements.txt                 # backend runtime deps
    ├── requirements-dev.txt             # pytest/httpx
    ├── backend/
    │   ├── main.py                      # FastAPI app, CORS, routers, file APIs, SPA serve
    │   ├── auth.py                      # password hash/verify, auth dependencies
    │   ├── jwt_handler.py               # JWT create/verify, secret loading
    │   ├── users.json                   # user store (username -> bcrypt hash + role)
    │   ├── routes/
    │   │   ├── movies.py                # /movies endpoints + MKV transcode/serve
    │   │   └── music.py                 # /music endpoints + audio/cover serve
    │   ├── services/
    │   │   ├── movie_service.py         # movie discovery/catalog/serialization
    │   │   └── music_service.py         # music discovery/catalog/serialization
    │   └── storage/
    │       ├── users/<username>/...     # per-user NAS/cloud files
    │       ├── movies/<Movie Folder>/   # shared movie library
    │       ├── music/<Song Folder>/     # shared music library
    │       └── .transcoded_movies/      # cached transcoded movie mp4s (runtime)
    └── frontend/
        ├── package.json                 # React/Vite app
        ├── vite.config.js
        ├── index.html
        └── src/
            ├── main.jsx
            ├── App.jsx                  # routes + auth gate
            ├── api/api.js               # API base URL + fetch wrapper
            ├── components/Login.jsx     # login form
            ├── components/Dashboard.jsx # file explorer UI (Cloud)
            └── pages/{Dashboard,Cloud,Movies,Music,LLM,Login}.jsx
```

---

## 3) Frontend architecture (React/Vite)

### 3.1 Stack / build
- **Framework:** React 19 (`react`, `react-dom`) with `react-router-dom` v6.
- **Bundler/dev server:** Vite 8 (`@vitejs/plugin-react`), config at `nas-server/frontend/vite.config.js` (default React plugin only).
- **Scripts** (`nas-server/frontend/package.json`): `npm run dev` (Vite dev), `npm run build` (build to `dist/`), `npm run preview`.

### 3.2 App entry and routing
- Entry: `src/main.jsx` mounts `<App />`.
- Router: `src/App.jsx` (`BrowserRouter`) with auth gate based on `localStorage.token`.

Routes:
| Path | Auth | Page component | Purpose |
|---|---:|---|---|
| `/` | public (redirects to `/dashboard` if logged in) | `pages/Login.jsx` -> `components/Login.jsx` | Login |
| `/dashboard` | required | `pages/Dashboard.jsx` | Home/service launcher |
| `/cloud` | required | `pages/Cloud.jsx` -> `components/Dashboard.jsx` (Explorer) | File manager / NAS storage |
| `/movies` | required | `pages/Movies.jsx` | Movie catalog + player |
| `/music` | required | `pages/Music.jsx` | Music catalog + player |
| `/llm` | required | `pages/LLM.jsx` | Placeholder “Local AI / Coming Soon” |
| `*` | - | redirect | to `/dashboard` or `/` |

### 3.3 API client
- `src/api/api.js`:
  - `API_URL` is hardcoded to `https://vaultnas.site` (production domain).
  - `apiFetch(endpoint, options)` attaches `Authorization: Bearer <token>` from `localStorage` when present.
  - On `401` response it clears `token`/`username` and reloads (forces re-login).
  - `src/pages/Movies.jsx` / `Music.jsx` also build direct media URLs with `?token=` for `<img>/<video>/<audio>` (because media elements cannot set Authorization headers).

### 3.4 UI modules
- **Login (`components/Login.jsx`):** POSTs form credentials to `${API_URL}/login`, stores `access_token` + `username` in `localStorage`, calls `onLogin()`.
- **Dashboard (`pages/Dashboard.jsx`):** service cards linking to Cloud/Movies/Music/LLM; logout clears localStorage.
- **Cloud/Explorer (`components/Dashboard.jsx`):** folder navigation, breadcrumbs/history, grid/list view, create folder, upload, download, delete via backend file APIs.
- **Movies (`pages/Movies.jsx`):** fetches `/movies`, client-side search/genre filter, poster grid/list, plays via `/movies/{id}/stream?token=...`.
- **Music (`pages/Music.jsx`):** fetches `/music`, search/artist filter, cover art, HTML5 audio via `/music/{id}/stream?token=...`.
- **LLM (`pages/LLM.jsx`):** static placeholder (no backend LLM endpoints).

---

## 4) Backend architecture (FastAPI)

### 4.1 App entry and middleware
- Entry: `backend/main.py`, `app = FastAPI(title="NAS Server3", version="2.0.0")`.
- **CORS:** `CORSMiddleware` using `CORS_ORIGINS` env (comma-separated). Defaults to `["*"]` when unset; `allow_credentials=False` (required for wildcard).
- **Rate limiting:** `slowapi` limiter keyed by remote address; applied to `/register` (`5/minute`) and `/login` (`10/minute`).
- **Routers included:** `movies_router` (`/movies`) and `music_router` (`/music`).
- **Static frontend serving:** mounts `../frontend/dist/assets` at `/assets` when build exists; `/` and catch-all `/{full_path:path}` return `frontend/dist/index.html` for SPA routing (except paths starting with `docs`/`openapi.json`/`movies` which are not intercepted as SPA pages).

### 4.2 AuthN/AuthZ model
- **User store:** `backend/users.json` (JSON map `{username: {password_hash, role}}`). Passwords hashed with `bcrypt` (`auth.hash_password` / `verify_password`).
- **Tokens:** JWT (HS256) via `python-jose` (`backend/jwt_handler.py`).
  - `JWT_SECRET` is **required** (loaded from `nas-server/.env` by default, or `JWT_ENV_FILE` override); server refuses to start without it.
  - Optional `JWT_LEGACY_SECRET` accepted for verification only (secret rotation).
  - Token TTL: 1 hour (`TOKEN_TTL_HOURS = 1`), payload carries `username` + `exp`.
- **Dependencies (`backend/auth.py`):**
  - `get_current_user` — `HTTPBearer` (Authorization header) required; verifies JWT and returns `username`.
  - `get_current_user_media` — accepts bearer token OR `?token=` query param (for `<img>/<video>/<audio>`); verifies JWT.
- **Authorization:** no roles/ACL beyond “authenticated user”. Cloud file operations are scoped to the authenticated user’s storage root. Movies/music catalogs are shared (auth required, not per-user).

### 4.3 Storage model & path safety
- Base storage dir: `nas-server/backend/storage` (absolute, relative to `backend/main.py`).
- Per-user cloud root: `storage/users/<username>/` (created on register / on access).
- `safe_path(username, relative_path)` resolves and normalizes paths and rejects traversal outside the user root (`HTTP 400 Invalid path`). `validate_username()` restricts usernames to `[a-zA-Z0-9][a-zA-Z0-9_.-]{0,31}`.

### 4.4 API endpoints

#### System / frontend
| Method | Path | Auth | Purpose |
|---|---|---:|---|
| GET | `/` | no | Serve React `index.html` (SPA) |
| GET | `/assets/*` | no | Static built frontend assets |
| GET | `/{full_path:path}` | no | SPA catch-all (returns `index.html`; excludes `docs`, `openapi.json`, `movies*`) |
| GET | `/docs`, `/openapi.json` | no | FastAPI Swagger/OpenAPI (default) |

#### Auth / account
| Method | Path | Auth | Notes |
|---|---|---:|---|
| POST | `/register` | no | rate-limited 5/min; body `{username,password}`; creates user + user storage dir |
| POST | `/login` | no | rate-limited 10/min; body `{username,password}`; returns `{access_token, token_type, username}` |
| GET | `/me` | bearer | returns current `{username}` |

#### File explorer (per-user NAS)
| Method | Path | Auth | Notes |
|---|---|---:|---|
| GET | `/explorer` | bearer | list user root (`{path, folders, files}`) |
| GET | `/folder/{path:path}` | bearer | list folder contents under user root |
| POST | `/folder` | bearer | create folder; body `{name, path}` (path = parent relative path) |
| POST | `/upload` | bearer | multipart `file` + form `path`; saves into user folder |
| GET | `/download/{path:path}` | bearer | stream file download (`FileResponse`) |
| DELETE | `/delete/{path:path}` | bearer | delete file or folder (recursive); refuses deleting user home root |

#### Movies (shared library)
| Method | Path | Auth | Notes |
|---|---|---:|---|
| GET | `/movies?query=` | bearer | catalog `{movies, continue_watching, recently_added, genres}` |
| GET | `/movies/{movie_id}` | bearer | single movie metadata |
| GET | `/movies/{movie_id}/stream?token=` | bearer/query token | stream video (transcodes MKV->MP4 cache as needed) |
| GET | `/movies/{movie_id}/poster?token=` | bearer/query token | poster image |
| GET | `/movies/{movie_id}/backdrop?token=` | bearer/query token | backdrop image |

#### Music (shared library)
| Method | Path | Auth | Notes |
|---|---|---:|---|
| GET | `/music?query=` | bearer | catalog `{songs, artists, genres}` |
| GET | `/music/{song_id}` | bearer | single song metadata |
| GET | `/music/{song_id}/stream?token=` | bearer/query token | stream audio (`Accept-Ranges`, `Cache-Control: no-cache`) |
| GET | `/music/{song_id}/cover?token=` | bearer/query token | cover image |

### 4.5 Media discovery & streaming details

#### Movies (`services/movie_service.py`, `routes/movies.py`)
- Library dir: `storage/movies/<folder-per-movie>/`.
- A folder is discovered if it contains a video file: prefers `movie.{mp4,m4v,mov,mkv,webm}`, else first supported video file in folder.
- Metadata: optional `metadata.json` (title/year/description/genres/rating/runtime/language/cast/tags/flags). ID defaults to slugified `title+year`.
- Assets: `poster.(jpg|jpeg|png|webp)`, `backdrop.(jpg|jpeg|png|webp)`.
- **MKV handling:** non-MKV served directly. MKV is transcoded to cached MP4 in `storage/.transcoded_movies/<movie_id>.mp4` via `ffmpeg` (`libx264 veryfast crf23, aac 128k, +faststart`).
  - Current behavior: single-flight background transcode; if cache not ready / active temp is fresh, endpoint returns `503 "Movie is being prepared for playback..."`; when transcode finishes the cached MP4 is served with `Accept-Ranges: bytes`.
- Stream endpoint chooses media type by extension (`mp4/m4v/mov/mkv/webm`).

#### Music (`services/music_service.py`, `routes/music.py`)
- Library dir: `storage/music/<folder-per-song>/`.
- Discovered by `track.(mp3|m4a|wav|flac|ogg)` + optional `metadata.json` + `cover.*`.
- Served as `FileResponse` with appropriate audio MIME and `Accept-Ranges: bytes`.

---

## 5) Data & storage layout

```text
nas-server/backend/storage/
├── users/                       # per-user private cloud storage (scoped by JWT user)
│   └── <username>/...
├── movies/                      # shared movie library
│   └── <Movie Folder>/
│       ├── movie.mp4|*.mkv|...  # video (or any supported video filename)
│       ├── metadata.json        # optional
│       ├── poster.jpg|jpeg|png|webp
│       └── backdrop.jpg|jpeg|png|webp
├── music/                       # shared music library
│   └── <Song Folder>/
│       ├── track.mp3|m4a|wav|flac|ogg
│       ├── metadata.json        # optional
│       └── cover.jpg|jpeg|png|webp
└── .transcoded_movies/          # generated MP4 cache (runtime artifact)
    └── <movie_id>.mp4
```

Notes:
- `users.json` stores credentials/roles (bcrypt hashes) in `backend/`.
- `storage/`, `.env`, and user media/data are runtime data; storage is not part of the code deploy.

---

## 6) Deployment / runtime (current host)

### 6.1 Services (systemd)
**`/etc/systemd/system/nas-backend.service`** (enabled)
- Runs as `user4vp`.
- `WorkingDirectory=/home/user4vp/Projects/Local_llm/nas-server`
- `ExecStart=/home/user4vp/Projects/Local_llm/nas-server/venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000`
- `Restart=on-failure`

**`/etc/systemd/system/vaultnas-tunnel.service`** (enabled)
- Runs as `user4vp`, requires/after `nas-backend.service`.
- `ExecStart=/usr/bin/cloudflared tunnel run vaultnas`
- `Restart=always`

### 6.2 Cloudflare Tunnel
- `cloudflared` version 2026.8.3 installed at `/usr/bin/cloudflared`.
- Config: `/home/user4vp/.cloudflared/config.yml`
  - tunnel: `50fdcae8-cafa-43db-bf74-48808b952437`
  - credentials: `/home/user4vp/.cloudflared/50fdcae8-cafa-43db-bf74-48808b952437.json`
  - ingress: `vaultnas.site` -> `http://localhost:8000`, default `http_status:404`
- Effect: public HTTPS `https://vaultnas.site` terminates at Cloudflare edge and tunnels to local uvicorn on loopback.

### 6.3 Network / ports
- Backend listens on `127.0.0.1:8000` (loopback only; not directly exposed).
- Public exposure is only via Cloudflare Tunnel to port 8000.

### 6.4 Observed runtime note (2026-12-19)
- `nas-backend.service` was inactive (dead) at inspection time; a manually started uvicorn process was serving `127.0.0.1:8000`. (Operational drift: manual run vs systemd-managed service.)

---

## 7) Configuration / environment

Source: `nas-server/.env` (loaded by `jwt_handler.py`), template `nas-server/.env.example`.

| Variable | Required | Purpose |
|---|---:|---|
| `JWT_SECRET` | yes | HS256 signing key; app fails fast if missing |
| `JWT_LEGACY_SECRET` | no | old key accepted for verification during rotation |
| `JWT_ENV_FILE` | no | override path to env file (mainly tests) |
| `CORS_ORIGINS` | no | comma-separated allowed origins; unset => `*` |

Frontend runtime config:
- `VITE_API_URL` is referenced by Movies/Music pages (`import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"`), while `src/api/api.js` hardcodes `https://vaultnas.site`. (Mixed config; production build currently points API/auth to `vaultnas.site`.)

---

## 8) End-to-end request flows

### 8.1 Login
1. Browser loads SPA from `https://vaultnas.site/` (Cloudflare -> uvicorn -> `index.html`).
2. User submits login -> `POST /login` (JSON).
3. Backend validates against `users.json` (bcrypt), returns JWT (1h).
4. Frontend stores token in `localStorage`; `apiFetch` sends `Authorization: Bearer` on API calls.

### 8.2 Cloud file browse/upload/download
1. Explorer calls `GET /explorer` or `GET /folder/{path}` with bearer token.
2. Backend resolves path within `storage/users/<username>/` via `safe_path()` and lists dirs/files.
3. Upload: `POST /upload` (multipart) writes file into resolved user folder.
4. Download: `GET /download/{path}` returns `FileResponse` (bearer header).

### 8.3 Movie playback
1. Movies page `GET /movies` (bearer) -> catalog built by scanning `storage/movies/`.
2. UI sets `<video src="/movies/{id}/stream?token=...">` and poster/backdrop `<img>` URLs.
3. Backend validates bearer/query token, locates source file.
4. If source is MKV: ensure cached MP4 exists (background ffmpeg transcode + single-flight); return `503` while preparing, else serve cached MP4. Non-MKV served directly.
5. Response is `FileResponse` with `Accept-Ranges: bytes` (supports seeking).

### 8.4 Music playback
1. Music page `GET /music` -> catalog from `storage/music/`.
2. `<audio>`/`<img>` use stream/cover endpoints with `?token=`.
3. Backend serves file with audio MIME + range support.

---

## 9) Security properties (as implemented)

- JWT secret required at startup; bcrypt password hashing.
- Path traversal protection for user file APIs (`safe_path` + filename validation).
- Auth required for file/movie/music endpoints; media endpoints support query-token for native media tags.
- Rate limiting on login/register.
- CORS configurable (defaults permissive `*`, credentials disabled).
- Backend bound to localhost; public access only through Cloudflare Tunnel.
- No HTTPS termination in app itself (handled by Cloudflare).

---

## 10) Known gaps / implementation notes

- “LLM Hosting / Local AI” is UI-only placeholder; no model runtime, no LLM API endpoints.
- `backend/database.py` is empty; users stored in `users.json` (flat file), not a DB.
- Frontend API base URL is inconsistent (`api.js` hardcoded `https://vaultnas.site`; Movies/Music default to `http://127.0.0.1:8000` when `VITE_API_URL` unset).
- Movie MKV transcode is whole-file background ffmpeg to cache (not segmented/HLS/on-the-fly streaming); first play waits for transcode completion.
- Music discovery requires exact `track.*` filename (no arbitrary-audio fallback like movies now have).
- No automated test runner config in repo beyond pytest files; some tests exist for auth/jwt/movies/music routes.
- systemd service exists but was observed stopped while a manual uvicorn process was running (drift risk).
