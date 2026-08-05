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

    ext = Path(audio_path).suffix.lower()
    media_type_map = {
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".wav": "audio/wav",
        ".flac": "audio/flac",
        ".ogg": "audio/ogg",
    }
    media_type = media_type_map.get(ext, "application/octet-stream")

    response = FileResponse(
        path=audio_path,
        media_type=media_type,
        filename=os.path.basename(audio_path),
    )
    response.headers["Accept-Ranges"] = "bytes"
    response.headers["Cache-Control"] = "no-cache"
    return response


@router.get("/{song_id}/cover")
def get_cover(song_id: str):
    song = get_song_by_id(STORAGE_PATH, song_id)
    if not song:
        raise HTTPException(status_code=404, detail="Song not found")

    cover_path = song.get("_cover_path")
    if not cover_path or not os.path.exists(cover_path):
        raise HTTPException(status_code=404, detail="Cover not found")

    return FileResponse(path=cover_path, media_type="image/jpeg", filename=os.path.basename(cover_path))
