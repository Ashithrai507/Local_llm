# Music Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Music section mirroring the Movies feature — backend `/music` endpoints + frontend `Music.jsx` page, seeded with dummy data.

**Architecture:** Folder-based discovery (`backend/storage/music/<Song>/` with `track.mp3`, `cover.jpg`, `metadata.json`) — identical pattern to `storage/movies/`. A `music_service.py` builds the catalog; `routes/music.py` exposes catalog/stream/cover endpoints; the frontend page mirrors `Movies.jsx`.

**Tech Stack:** FastAPI, python-jose (unused here), pytest, React 19 (Vite), ffmpeg (seed data generation).

## Global Constraints

- Tests run from `nas-server/` via `./venv/bin/python -m pytest backend/ -q`
- Music endpoints unauthenticated (consistent with `/movies`)
- Follow `backend/services/movie_service.py` and `backend/routes/movies.py` naming/patterns
- Frontend API base: `import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"` (same as `Movies.jsx`)
- No playlists/queue/shuffle in scope
- Test commands use the venv pytest at `nas-server/venv`

---

### Task 1: Music service (catalog build, serialize, lookup)

**Files:**
- Create: `nas-server/backend/services/music_service.py`
- Test: `nas-server/backend/test_music.py`

**Interfaces:**
- Produces (used by Task 2):
  - `build_music_catalog(storage_path: Path, query: Optional[str] = None) -> dict` returns `{"songs": [...], "artists": [...], "genres": [...]}`
  - `get_song_by_id(storage_path: Path, song_id: str) -> Optional[dict]` returns the raw song (with `_audio_path`, `_cover_path` private keys) or `None`
  - `serialize_song(song: dict) -> dict` — strips `_`-prefixed keys, adds `cover` and `stream` URL strings
  - Raw song keys: `id, title, artist, album, year, genres, duration, _audio_path, _cover_path`

- [ ] **Step 1: Write the failing test**

Create `nas-server/backend/test_music.py`:

```python
import json

import pytest

from backend.services.music_service import build_music_catalog, get_song_by_id


@pytest.fixture
def song_storage(tmp_path):
    folder = tmp_path / "Midnight Drive"
    folder.mkdir()
    (folder / "track.mp3").write_bytes(b"audio")
    (folder / "cover.jpg").write_bytes(b"cover")
    (folder / "metadata.json").write_text(json.dumps({
        "title": "Midnight Drive",
        "artist": "Neon Waves",
        "album": "City Lights",
        "year": 2024,
        "genres": ["Synthwave"],
        "duration": 5,
    }))
    return tmp_path


def test_build_music_catalog(song_storage):
    catalog = build_music_catalog(song_storage)

    assert catalog["songs"]
    song = catalog["songs"][0]
    assert song["title"] == "Midnight Drive"
    assert song["artist"] == "Neon Waves"
    assert song["year"] == 2024
    assert song["id"] == "midnight-drive-neon-waves"
    assert song["cover"].startswith("/music/")
    assert song["stream"].startswith("/music/")
    assert catalog["artists"] == ["Neon Waves"]
    assert catalog["genres"] == ["Synthwave"]


def test_build_music_catalog_query_filter(song_storage):
    matching = build_music_catalog(song_storage, query="neon")
    assert matching["songs"]

    empty = build_music_catalog(song_storage, query="no-such-song")
    assert empty["songs"] == []


def test_get_song_by_id(song_storage):
    song = get_song_by_id(song_storage, "midnight-drive-neon-waves")

    assert song is not None
    assert song["title"] == "Midnight Drive"

    assert get_song_by_id(song_storage, "missing") is None
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `nas-server/`): `./venv/bin/python -m pytest backend/test_music.py -q`
Expected: FAIL with `ModuleNotFoundError: No module named 'backend.services.music_service'`

- [ ] **Step 3: Write minimal implementation**

Create `nas-server/backend/services/music_service.py`:

```python
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional


def slugify(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value).strip("-").lower()
    return value or "song"


def discover_songs(storage_path: Path) -> List[Dict[str, Any]]:
    if not storage_path.exists():
        return []

    songs: List[Dict[str, Any]] = []

    for entry in sorted(storage_path.iterdir()):
        if not entry.is_dir():
            continue

        track_file = None
        for candidate in ["track.mp3", "track.m4a", "track.wav", "track.flac", "track.ogg"]:
            candidate_path = entry / candidate
            if candidate_path.exists():
                track_file = candidate_path
                break

        if track_file is None:
            continue

        metadata_path = entry / "metadata.json"
        metadata: Dict[str, Any] = {}
        if metadata_path.exists():
            with metadata_path.open("r", encoding="utf-8") as fh:
                metadata = json.load(fh)

        title = metadata.get("title") or entry.name
        artist = metadata.get("artist") or "Unknown Artist"
        album = metadata.get("album") or "Unknown Album"
        year = metadata.get("year")
        song_id = metadata.get("id") or slugify(f"{title} {artist}")

        cover_path = None
        for candidate in ["cover.jpg", "cover.jpeg", "cover.png", "cover.webp"]:
            candidate_path = entry / candidate
            if candidate_path.exists():
                cover_path = candidate_path
                break

        genres = metadata.get("genres") or metadata.get("genre") or ["Pop"]
        if isinstance(genres, str):
            genres = [genres]

        song = {
            "id": song_id,
            "title": title,
            "artist": artist,
            "album": album,
            "year": year,
            "genres": genres,
            "duration": metadata.get("duration", 0),
            "_audio_path": str(track_file),
            "_cover_path": str(cover_path) if cover_path else None,
        }
        songs.append(song)

    return songs


def serialize_song(song: Dict[str, Any]) -> Dict[str, Any]:
    payload = {key: value for key, value in song.items() if not key.startswith("_")}
    payload["cover"] = f"/music/{song['id']}/cover" if song.get("_cover_path") else None
    payload["stream"] = f"/music/{song['id']}/stream"
    return payload


def build_music_catalog(storage_path: Path, query: Optional[str] = None) -> Dict[str, Any]:
    songs = discover_songs(storage_path)

    if query:
        q = query.lower()
        songs = [
            song for song in songs
            if q in song["title"].lower()
            or q in song["artist"].lower()
            or q in song["album"].lower()
            or q in " ".join(song["genres"]).lower()
        ]

    serialized = [serialize_song(song) for song in songs]
    artists = sorted({song["artist"] for song in serialized})
    genres = sorted({genre for song in serialized for genre in song["genres"]})

    return {
        "songs": serialized,
        "artists": artists,
        "genres": genres,
    }


def get_song_by_id(storage_path: Path, song_id: str) -> Optional[Dict[str, Any]]:
    for song in discover_songs(storage_path):
        if song["id"] == song_id:
            return song
    return None
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `nas-server/`): `./venv/bin/python -m pytest backend/test_music.py -q`
Expected: 3 passed

- [ ] **Step 5: Commit**

```bash
git add backend/services/music_service.py backend/test_music.py
git commit -m "feat: add music catalog service"
```

---

### Task 2: Music API routes

**Files:**
- Create: `nas-server/backend/routes/music.py`
- Modify: `nas-server/backend/main.py` (import + `include_router`)
- Test: `nas-server/backend/test_music_routes.py`

**Interfaces:**
- Consumes: `build_music_catalog`, `get_song_by_id`, `serialize_song` from `backend.services.music_service` (Task 1)
- Produces: `GET /music`, `GET /music/{song_id}`, `GET /music/{song_id}/stream`, `GET /music/{song_id}/cover`

- [ ] **Step 1: Write the failing test**

Create `nas-server/backend/test_music_routes.py`:

```python
import json

import pytest
from fastapi.testclient import TestClient

import backend.routes.music as music_routes
from backend.main import app

client = TestClient(app)


@pytest.fixture
def seeded_storage(tmp_path, monkeypatch):
    folder = tmp_path / "Midnight Drive"
    folder.mkdir()
    (folder / "track.mp3").write_bytes(b"fake-audio-bytes")
    (folder / "cover.jpg").write_bytes(b"fake-cover-bytes")
    (folder / "metadata.json").write_text(json.dumps({
        "title": "Midnight Drive",
        "artist": "Neon Waves",
        "album": "City Lights",
        "year": 2024,
        "genres": ["Synthwave"],
        "duration": 5,
    }))
    monkeypatch.setattr(music_routes, "STORAGE_PATH", tmp_path)
    return tmp_path


def test_list_songs_endpoint(seeded_storage):
    response = client.get("/music")

    assert response.status_code == 200
    payload = response.json()
    assert payload["songs"]
    assert payload["songs"][0]["title"] == "Midnight Drive"
    assert payload["artists"] == ["Neon Waves"]


def test_get_song_endpoint(seeded_storage):
    response = client.get("/music/midnight-drive-neon-waves")

    assert response.status_code == 200
    assert response.json()["title"] == "Midnight Drive"


def test_get_song_not_found(seeded_storage):
    response = client.get("/music/missing")

    assert response.status_code == 404


def test_stream_song_endpoint(seeded_storage):
    response = client.get("/music/midnight-drive-neon-waves/stream")

    assert response.status_code == 200
    assert response.content == b"fake-audio-bytes"


def test_cover_song_endpoint(seeded_storage):
    response = client.get("/music/midnight-drive-neon-waves/cover")

    assert response.status_code == 200
    assert response.content == b"fake-cover-bytes"
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `nas-server/`): `./venv/bin/python -m pytest backend/test_music_routes.py -q`
Expected: FAIL — `/music` returns 404 (router not registered)

- [ ] **Step 3: Write minimal implementation**

Create `nas-server/backend/routes/music.py`:

```python
import os
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse

from backend.services.music_service import build_music_catalog, get_song_by_id, serialize_song

router = APIRouter(prefix="/music", tags=["music"])

BASE_DIR = Path(__file__).resolve().parent.parent
STORAGE_PATH = BASE_DIR / "storage" / "music"
STORAGE_PATH.mkdir(parents=True, exist_ok=True)


@router.get("")
def list_songs(query: Optional[str] = Query(default=None)):
    return build_music_catalog(STORAGE_PATH, query=query)


@router.get("/{song_id}")
def get_song(song_id: str):
    song = get_song_by_id(STORAGE_PATH, song_id)
    if not song:
        raise HTTPException(status_code=404, detail="Song not found")
    return serialize_song(song)


@router.get("/{song_id}/stream")
def stream_song(song_id: str):
    song = get_song_by_id(STORAGE_PATH, song_id)
    if not song:
        raise HTTPException(status_code=404, detail="Song not found")

    audio_path = song.get("_audio_path")
    if not audio_path or not os.path.exists(audio_path):
        raise HTTPException(status_code=404, detail="Audio file not found")

    return FileResponse(path=audio_path, media_type="audio/mpeg", filename=os.path.basename(audio_path))


@router.get("/{song_id}/cover")
def get_cover(song_id: str):
    song = get_song_by_id(STORAGE_PATH, song_id)
    if not song:
        raise HTTPException(status_code=404, detail="Song not found")

    cover_path = song.get("_cover_path")
    if not cover_path or not os.path.exists(cover_path):
        raise HTTPException(status_code=404, detail="Cover not found")

    return FileResponse(path=cover_path, media_type="image/jpeg", filename=os.path.basename(cover_path))
```

Modify `nas-server/backend/main.py`:

- Add import after `from backend.routes.movies import router as movies_router`:

```python
from backend.routes.music import router as music_router
```

- Add next to `app.include_router(movies_router)`:

```python
app.include_router(music_router)
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `nas-server/`): `./venv/bin/python -m pytest backend/test_music_routes.py -q`
Expected: 5 passed

- [ ] **Step 5: Run the full suite**

Run (from `nas-server/`): `./venv/bin/python -m pytest backend/ -q`
Expected: 23 passed (15 existing + 3 service + 5 routes)

- [ ] **Step 6: Commit**

```bash
git add backend/routes/music.py backend/main.py backend/test_music_routes.py
git commit -m "feat: add music API routes"
```

---

### Task 3: Seed dummy data

**Files:**
- Create: `nas-server/backend/storage/music/` — 6 song folders, each with `track.mp3`, `cover.jpg`, `metadata.json`

**Interfaces:**
- Consumes: none (data files consumed by Task 1's `discover_songs` at runtime)
- Produces: populated `backend/storage/music/` so `/music` returns 6 songs in dev

- [ ] **Step 1: Generate the 6 dummy song folders**

Run (from `nas-server/`):

```bash
mkdir -p backend/storage/music

make_song () {
  name="$1"
  freq="$2"
  color="$3"
  title="$4"
  artist="$5"
  album="$6"
  year="$7"
  genre="$8"
  mkdir -p "backend/storage/music/$name"
  ffmpeg -y -f lavfi -i "sine=frequency=$freq:duration=5" -q:a 9 -ac 1 -ar 22050 "backend/storage/music/$name/track.mp3" -loglevel error
  ffmpeg -y -f lavfi -i "color=c=$color:s=600x600" -frames:v 1 "backend/storage/music/$name/cover.jpg" -loglevel error
  printf '{\n  "title": "%s",\n  "artist": "%s",\n  "album": "%s",\n  "year": %s,\n  "genres": ["%s"],\n  "duration": 5\n}\n' \
    "$title" "$artist" "$album" "$year" "$genre" > "backend/storage/music/$name/metadata.json"
}

make_song "Midnight Drive"        440  "0x1e3a8a" "Midnight Drive"    "Neon Waves"             "City Lights"       2024 "Synthwave"
make_song "Sunset Boulevard"      330  "0x7c2d12" "Sunset Boulevard"  "Neon Waves"             "City Lights"       2024 "Synthwave"
make_song "Golden Hour"           523  "0x713f12" "Golden Hour"       "Aurora Sky"             "Sunlit"            2023 "Indie Pop"
make_song "Winter Solstice"       392  "0x0f766e" "Winter Solstice"   "Aurora Sky"             "Sunlit"            2023 "Indie Pop"
make_song "Bassline Theory"       220  "0x4c1d95" "Bassline Theory"   "Mono Funk"              "Frequencies"       2022 "Funk"
make_song "Lo-fi Morning"         587  "0x9a3412" "Lo-fi Morning"     "Chill Beats Collective" "Study Sessions"    2025 "Lo-fi"
```

- [ ] **Step 2: Verify the catalog picks up the seed data**

Run (from `nas-server/`):

```bash
./venv/bin/python -c "
from pathlib import Path
from backend.services.music_service import build_music_catalog
catalog = build_music_catalog(Path('backend/storage/music'))
print(len(catalog['songs']), 'songs')
print(catalog['artists'])
print([s['title'] for s in catalog['songs']])
"
```

Expected: `6 songs`, artists `['Aurora Sky', 'Chill Beats Collective', 'Mono Funk', 'Neon Waves']`, all 6 titles listed.

- [ ] **Step 3: Commit**

```bash
git add -f backend/storage/music
git commit -m "chore: seed dummy music data"
```

> Note: `.gitignore` ignores `nas-server/backend/storage/`; use `-f` to force-add. If you prefer not to track dummy audio, skip `git add` and just leave the files on disk (storage is local-only by design).

---

### Task 4: Music frontend page

**Files:**
- Modify: `nas-server/frontend/src/pages/Music.jsx` (replace placeholder)

**Interfaces:**
- Consumes: `GET /music` → `{ songs, artists, genres }`; each song has `id, title, artist, album, year, genres, duration, cover, stream`

- [ ] **Step 1: Replace `Music.jsx`**

Write `nas-server/frontend/src/pages/Music.jsx` mirroring `Movies.jsx`:

```jsx
import { useEffect, useMemo, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const C = {
  bg: "#1c1c1e",
  sidebar: "#242426",
  toolbar: "#2c2c2e",
  surface: "#2c2c2e",
  surfaceHover: "#3a3a3c",
  border: "#3a3a3c",
  borderLight: "#48484a",
  accent: "#0a84ff",
  accentHover: "#409cff",
  text: "#f5f5f7",
  muted: "#8e8e93",
  danger: "#ff453a",
};

const css = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body, #root { height: 100%; }
  body {
    background: ${C.bg}; color: ${C.text};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
    font-size: 13px;
  }
  ::-webkit-scrollbar { width: 6px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #48484a; border-radius: 3px; }

  input[type=text] {
    background: ${C.bg}; border: 1px solid ${C.borderLight};
    border-radius: 6px; color: ${C.text}; font-size: 13px;
    padding: 6px 10px; outline: none;
  }
  input[type=text]:focus { border-color: ${C.accent}; }

  .sidebar-label {
    font-size: 10px; font-weight: 600; color: ${C.muted};
    padding: 14px 14px 5px; letter-spacing: 0.07em; text-transform: uppercase;
  }
  .sidebar-item {
    display: flex; align-items: center; gap: 10px;
    padding: 7px 14px; border-radius: 7px; cursor: pointer;
    color: ${C.muted}; font-size: 13px; margin: 0 6px;
    transition: background 0.1s, color 0.1s;
  }
  .sidebar-item:hover { background: ${C.surfaceHover}; color: ${C.text}; }
  .sidebar-item.active { background: ${C.accent}22; color: ${C.accent}; }

  .toolbar-btn {
    background: transparent; color: ${C.muted}; border: none;
    border-radius: 6px; padding: 5px 9px;
    display: flex; align-items: center; gap: 5px; font-size: 15px;
    cursor: pointer; transition: background 0.1s, color 0.1s;
    font-family: inherit;
  }
  .toolbar-btn:hover { background: ${C.surfaceHover}; color: ${C.text}; }
  .toolbar-btn.active { color: ${C.accent}; }

  .song-card {
    background: ${C.surface}; border: 1px solid ${C.border};
    border-radius: 10px; overflow: hidden; cursor: pointer;
    transition: border-color 0.12s, transform 0.12s;
    display: flex; flex-direction: column;
  }
  .song-card:hover { border-color: ${C.borderLight}; transform: translateY(-2px); }
  .song-card.selected { border-color: ${C.accent}; }

  .song-cover {
    width: 100%; aspect-ratio: 1/1; object-fit: cover;
    background: ${C.toolbar}; display: block;
  }

  .song-info { padding: 10px 12px 12px; flex: 1; display: flex; flex-direction: column; gap: 4px; }
  .song-title { font-size: 13px; font-weight: 500; color: ${C.text}; line-height: 1.3; }
  .song-meta { font-size: 11px; color: ${C.muted}; }
  .genre-pill {
    display: inline-block; font-size: 10px; font-weight: 600;
    letter-spacing: 0.04em; text-transform: uppercase;
    padding: 2px 6px; border-radius: 4px; margin: 1px 2px 0 0;
    background: ${C.bg}; color: ${C.muted}; border: 1px solid ${C.border};
  }

  .list-header {
    display: flex; align-items: center; gap: 10px;
    padding: 6px 16px; border-bottom: 1px solid ${C.border};
    background: ${C.toolbar}; position: sticky; top: 0; z-index: 5;
    font-size: 11px; color: ${C.muted};
  }
  .list-row {
    display: flex; align-items: center; gap: 12px;
    padding: 8px 16px; border-bottom: 1px solid ${C.border};
    cursor: pointer; transition: background 0.1s;
  }
  .list-row:hover { background: ${C.surfaceHover}; }
  .list-row.selected { background: ${C.accent}11; }
  .list-thumb {
    width: 36px; height: 36px; object-fit: cover;
    border-radius: 4px; background: ${C.toolbar}; flex-shrink: 0;
  }

  .player-overlay {
    position: fixed; inset: 0; background: #000000cc;
    display: flex; align-items: center; justify-content: center;
    z-index: 9999; padding: 24px;
  }
  .player-modal {
    background: ${C.surface}; border: 1px solid ${C.borderLight};
    border-radius: 14px; width: min(100%, 480px);
    box-shadow: 0 24px 64px #00000088;
    display: flex; flex-direction: column; overflow: hidden;
  }
  .player-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 18px; border-bottom: 1px solid ${C.border}; flex-shrink: 0;
  }
  .player-audio { width: 100%; flex-shrink: 0; }
  .player-body { padding: 16px 18px 20px; }
  .player-close {
    background: ${C.surfaceHover}; border: 1px solid ${C.borderLight};
    color: ${C.text}; border-radius: 6px; padding: 5px 12px;
    cursor: pointer; font-size: 13px; font-family: inherit;
    transition: background 0.1s;
  }
  .player-close:hover { background: ${C.bg}; }

  .empty {
    display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: 10px; color: ${C.muted};
    padding: 60px 24px; text-align: center;
  }

  @media (max-width: 600px) {
    .layout-sidebar { display: none !important; }
  }
`;

const GENRE_COLORS = {
  Synthwave: "#0984e3", "Indie Pop": "#fd79a8", Funk: "#e17055",
  "Lo-fi": "#f7b731", Rock: "#6c5ce7", Jazz: "#81ecec",
  Pop: "#fdcb6e", Hip-Hop: "#a29bfe", Electronic: "#74b9ff",
};

function GenrePill({ genre }) {
  const color = GENRE_COLORS[genre];
  return (
    <span className="genre-pill" style={color ? { background: color + "22", color, borderColor: color + "44" } : {}}>
      {genre}
    </span>
  );
}

function formatDuration(seconds) {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function Music() {
  const [data, setData] = useState({ songs: [] });
  const [query, setQuery] = useState("");
  const [selectedSong, setSelectedSong] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("grid");
  const [activeArtist, setActiveArtist] = useState("All");

  useEffect(() => {
    document.title = "Music — Personal Server";
    fetch(`${API_BASE}/music`)
      .then(r => r.json())
      .then(d => setData(d))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    let list = data.songs;
    if (activeArtist !== "All") list = list.filter(s => s.artist === activeArtist);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.album.toLowerCase().includes(q) ||
        s.genres?.some(g => g.toLowerCase().includes(q))
      );
    }
    return [...list].sort((a, b) => a.title.localeCompare(b.title));
  }, [data.songs, query, activeArtist]);

  function openPlayer(song) { setPlaying(song); }
  function closePlayer() { setPlaying(null); }

  return (
    <>
      <style>{css}</style>
      <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>

        {/* ── Toolbar ── */}
        <div style={{
          background: C.toolbar, borderBottom: `1px solid ${C.border}`,
          padding: "8px 16px", display: "flex", alignItems: "center", gap: "10px", flexShrink: 0,
        }}>
          <button className="toolbar-btn" onClick={() => window.history.back()} title="Back">‹</button>
          <span style={{ fontSize: "15px" }}>🎵</span>
          <span style={{ fontWeight: "500", fontSize: "14px", color: C.text }}>Music</span>
          <div style={{ flex: 1 }} />
          <input
            type="text"
            placeholder="🔍  Search songs"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{ width: "200px" }}
          />
          <button className={`toolbar-btn${viewMode === "grid" ? " active" : ""}`} onClick={() => setViewMode("grid")} title="Grid">⊞</button>
          <button className={`toolbar-btn${viewMode === "list" ? " active" : ""}`} onClick={() => setViewMode("list")} title="List">≡</button>
        </div>

        <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>

          {/* ── Sidebar ── */}
          <div className="layout-sidebar" style={{
            width: "175px", background: C.sidebar,
            borderRight: `1px solid ${C.border}`,
            display: "flex", flexDirection: "column", flexShrink: 0, overflowY: "auto",
          }}>
            <div className="sidebar-label">Artists</div>
            {["All", ...data.artists].map(artist => (
              <div
                key={artist}
                className={`sidebar-item${activeArtist === artist ? " active" : ""}`}
                onClick={() => setActiveArtist(artist)}
              >
                <span style={{ fontSize: "13px" }}>
                  {artist === "All" ? "⊞" : "🎤"}
                </span>
                {artist}
              </div>
            ))}

            {selectedSong && (
              <>
                <div className="sidebar-label" style={{ marginTop: "8px" }}>Selected</div>
                <div style={{ padding: "0 14px 8px", color: C.muted, fontSize: "11px", lineHeight: 1.5 }}>
                  {selectedSong.title} — {selectedSong.artist}
                </div>
                <div
                  className="sidebar-item"
                  onClick={() => openPlayer(selectedSong)}
                >
                  <span>▶</span> Play
                </div>
              </>
            )}

            <div style={{ flex: 1 }} />
            <div style={{
              padding: "12px 14px", borderTop: `1px solid ${C.border}`,
              fontSize: "11px", color: C.muted,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Songs</span>
                <strong style={{ color: C.text }}>{filtered.length}</strong>
              </div>
            </div>
          </div>

          {/* ── Main ── */}
          <div style={{ flex: 1, overflow: "auto", background: C.bg }}
            onClick={() => setSelectedSong(null)}
          >
            <div style={{
              padding: "7px 16px", borderBottom: `1px solid ${C.border}`,
              display: "flex", alignItems: "center", gap: "8px",
              background: C.bg, position: "sticky", top: 0, zIndex: 5,
            }}>
              <span style={{ fontSize: "12px", color: C.muted }}>
                {loading ? "Loading…" : `${filtered.length} song${filtered.length !== 1 ? "s" : ""}${activeArtist !== "All" ? ` by ${activeArtist}` : ""}`}
              </span>
              {query && (
                <button
                  onClick={() => setQuery("")}
                  style={{ background: "none", border: "none", color: C.muted, cursor: "pointer", fontSize: "13px", marginLeft: "4px" }}
                >
                  ✕ Clear
                </button>
              )}
            </div>

            {loading && (
              <div className="empty">
                <div style={{ fontSize: "36px" }}>🎵</div>
                <div>Loading songs…</div>
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <div className="empty">
                <div style={{ fontSize: "40px" }}>🎵</div>
                <div style={{ fontSize: "14px", color: C.text, fontWeight: "500" }}>No songs found</div>
                <div>Try a different search or artist</div>
              </div>
            )}

            {/* ── Grid view ── */}
            {!loading && filtered.length > 0 && viewMode === "grid" && (
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                gap: "12px", padding: "16px",
              }}>
                {filtered.map(song => (
                  <div
                    key={song.id}
                    className={`song-card${selectedSong?.id === song.id ? " selected" : ""}`}
                    onClick={e => { e.stopPropagation(); setSelectedSong(song); }}
                    onDoubleClick={() => openPlayer(song)}
                  >
                    <img className="song-cover" src={`${API_BASE}${song.cover}`} alt={song.title} />
                    <div className="song-info">
                      <div className="song-title">{song.title}</div>
                      <div className="song-meta">{song.artist}</div>
                      <div style={{ marginTop: "4px" }}>
                        {song.genres?.slice(0, 2).map(g => <GenrePill key={g} genre={g} />)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── List view ── */}
            {!loading && filtered.length > 0 && viewMode === "list" && (
              <div>
                <div className="list-header">
                  <div style={{ width: "36px", flexShrink: 0 }} />
                  <span style={{ flex: 1 }}>Title</span>
                  <span style={{ width: "150px" }}>Artist</span>
                  <span style={{ width: "120px" }}>Album</span>
                  <span style={{ width: "50px" }}>Year</span>
                  <span style={{ width: "60px" }}>Time</span>
                </div>
                {filtered.map(song => (
                  <div
                    key={song.id}
                    className={`list-row${selectedSong?.id === song.id ? " selected" : ""}`}
                    onClick={e => { e.stopPropagation(); setSelectedSong(song); }}
                    onDoubleClick={() => openPlayer(song)}
                  >
                    <img className="list-thumb" src={`${API_BASE}${song.cover}`} alt={song.title} />
                    <span style={{ flex: 1, color: selectedSong?.id === song.id ? C.accent : C.text, fontWeight: "500" }}>
                      {song.title}
                    </span>
                    <span style={{ width: "150px", color: C.muted, fontSize: "12px" }}>{song.artist}</span>
                    <span style={{ width: "120px", color: C.muted, fontSize: "12px" }}>{song.album}</span>
                    <span style={{ width: "50px", color: C.muted, fontSize: "12px" }}>{song.year}</span>
                    <span style={{ width: "60px", color: C.muted, fontSize: "12px" }}>{formatDuration(song.duration)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Detail panel ── */}
          {selectedSong && !playing && (
            <div style={{
              width: "220px", background: C.sidebar,
              borderLeft: `1px solid ${C.border}`,
              display: "flex", flexDirection: "column", flexShrink: 0,
              overflowY: "auto",
            }}>
              <img
                src={`${API_BASE}${selectedSong.cover}`}
                alt={selectedSong.title}
                style={{ width: "100%", aspectRatio: "1/1", objectFit: "cover", display: "block" }}
              />
              <div style={{ padding: "14px" }}>
                <div style={{ fontWeight: "500", fontSize: "14px", marginBottom: "4px" }}>{selectedSong.title}</div>
                <div style={{ fontSize: "12px", color: C.muted, marginBottom: "4px" }}>{selectedSong.artist}</div>
                <div style={{ fontSize: "12px", color: C.muted, marginBottom: "10px" }}>
                  {selectedSong.album}{selectedSong.year ? ` · ${selectedSong.year}` : ""} · {formatDuration(selectedSong.duration)}
                </div>
                <div style={{ marginBottom: "10px" }}>
                  {selectedSong.genres?.map(g => <GenrePill key={g} genre={g} />)}
                </div>
                <button
                  onClick={() => openPlayer(selectedSong)}
                  style={{
                    width: "100%", background: C.accent, color: "#fff",
                    border: "none", borderRadius: "8px", padding: "10px",
                    fontWeight: "500", fontSize: "14px", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: "7px",
                    fontFamily: "inherit",
                  }}
                >
                  ▶ Play
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Player modal ── */}
      {playing && (
        <div className="player-overlay" onClick={closePlayer}>
          <div className="player-modal" onClick={e => e.stopPropagation()}>
            <div className="player-header">
              <div>
                <div style={{ fontWeight: "500", fontSize: "15px" }}>{playing.title}</div>
                <div style={{ fontSize: "12px", color: C.muted, marginTop: "2px" }}>
                  {playing.artist} · {playing.album}{playing.year ? ` (${playing.year})` : ""}
                </div>
              </div>
              <button className="player-close" onClick={closePlayer}>✕ Close</button>
            </div>
            <audio
              className="player-audio"
              controls
              autoPlay
              controlsList="nodownload"
              src={`${API_BASE}${playing.stream}`}
            />
            <div className="player-body">
              <div style={{ fontSize: "12px", color: C.muted, lineHeight: 1.6 }}>
                {playing.genres?.join(", ")}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Build to verify it compiles**

Run (from `nas-server/frontend/`): `npm run build`
Expected: Vite build succeeds with no errors. (Note: `frontend/.env` sets `VITE_API_URL=https://vaultnas.site`.)

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/Music.jsx
git commit -m "feat: add music page mirroring movies UI"
```

---

### Task 5: End-to-end verification

**Files:** none (verification only)

- [ ] **Step 1: Full backend suite**

Run (from `nas-server/`): `./venv/bin/python -m pytest backend/ -q`
Expected: 23 passed

- [ ] **Step 2: Live smoke test**

Run (from `nas-server/`):

```bash
./venv/bin/python -m uvicorn backend.main:app --port 8012 --log-level warning > /tmp/opencode/music_smoke.log 2>&1 &
SMOKE_PID=$!
sleep 3
curl -s http://127.0.0.1:8012/music | ./venv/bin/python -c "import sys,json; d=json.load(sys.stdin); print(len(d['songs']), 'songs,', d['artists'])"
curl -s -o /dev/null -w "stream -> %{http_code}\n" http://127.0.0.1:8012/music/midnight-drive-neon-waves/stream
curl -s -o /dev/null -w "cover -> %{http_code}\n" http://127.0.0.1:8012/music/midnight-drive-neon-waves/cover
curl -s -o /dev/null -w "404 -> %{http_code}\n" http://127.0.0.1:8012/music/nope/stream
kill $SMOKE_PID
```

Expected: `6 songs`, `stream -> 200`, `cover -> 200`, `404 -> 404`

- [ ] **Step 3: Final commit (if any drift)**

```bash
git add -A
git commit -m "chore: finalize music section" || echo "nothing to commit"
```
