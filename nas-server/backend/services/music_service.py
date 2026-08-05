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
