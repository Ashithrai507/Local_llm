# Music Section — Design

Date: 2026-08-06
Status: Approved (approach A)

## Goal

Add a Music section to the NAS media area, mirroring the existing Movies section in architecture and UI. Seed with dummy data; the owner will later add real music and metadata manually by dropping folders into storage.

## Architecture

Mirror of the Movies feature:

- **Service** — `backend/services/music_service.py`
  - `discover_songs(storage_path) -> list[dict]` — scans `storage/music/<Song Name>/`
  - Each song folder contains: `track.mp3`, `cover.jpg`, `metadata.json`
  - `metadata.json` fields: `title`, `artist`, `album`, `year`, `genres` (list), `duration` (seconds)
  - `id` = `slugify(title + artist)`, fallback to folder name
  - `serialize_song(song)` strips private keys, adds `cover` + `stream` URLs
  - `build_music_catalog(storage_path, query)` returns `{ songs, artists, genres }`
  - `get_song_by_id(storage_path, song_id)`

- **Routes** — `backend/routes/music.py`, prefix `/music`, unauthenticated (same as `/movies`)
  - `GET /music` — catalog, optional `?query=`
  - `GET /music/{song_id}/stream` — `FileResponse` of the track
  - `GET /music/{song_id}/cover` — `FileResponse` of the cover image

- **Registration** — `app.include_router(music_router)` in `backend/main.py`

- **Dummy seed data** — `backend/storage/music/` (gitignored)
  - ~6 song folders: generated sine-tone MP3s (short, a few KB, via ffmpeg), generated solid-color cover JPEGs, hand-written `metadata.json`
  - Covers generated with Python (`PIL` not assumed) — use a minimal hand-built JPEG or ffmpeg color source; prefer ffmpeg since it is already a dependency.

- **Frontend** — rewrite `frontend/src/pages/Music.jsx` to mirror `Movies.jsx`
  - API base: `import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"` (same as Movies)
  - Toolbar: back, 🎵 title, search box, grid/list toggle
  - Sidebar: Artists filter (natural for music)
  - Grid view: song cards (cover, title, artist)
  - List view: cover thumbnail, title, artist, album, year, duration
  - Detail panel on select: cover, title, artist, album, year, genres, duration, Play button
  - Player modal: `<audio controls autoplay>` with track info header, mirrored modal styling

## Data flow

`Music.jsx` fetches `/music` once on mount → `build_music_catalog` returns songs/artists/genres → client filters by artist + search (mirrors Movies) → selecting a song shows detail panel → Play opens modal streaming `/music/{id}/stream`.

## Error handling

- Missing song / cover / stream → `404`
- Empty storage → empty catalog, frontend shows "No songs found" empty state (mirrors Movies)

## Testing

- `backend/test_music.py` (TDD):
  - catalog build returns songs + artists grouping
  - query filter matches/empty
  - `get_song_by_id` found/missing
  - uses a temp storage dir fixture (like `test_movies.py`)

## Non-goals

- Playlists, queue, shuffle — not requested
- Auth on music endpoints — kept consistent with movies (none)
- Real audio files — owner adds them later
