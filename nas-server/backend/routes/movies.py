import os
import subprocess
import time
from pathlib import Path
from shlex import quote as shlex_quote
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse

from backend.auth import get_current_user, get_current_user_media
from backend.services.movie_service import build_movie_catalog, get_movie_by_id, serialize_movie

router = APIRouter(prefix="/movies", tags=["movies"])

BASE_DIR = Path(__file__).resolve().parent.parent
STORAGE_PATH = BASE_DIR / "storage" / "movies"
STORAGE_PATH.mkdir(parents=True, exist_ok=True)
TRANSCODED_PATH = STORAGE_PATH.parent / ".transcoded_movies"
TRANSCODED_PATH.mkdir(parents=True, exist_ok=True)


def _transcode_in_progress(temp_path: Path) -> bool:
    if not temp_path.exists():
        return False
    # ffmpeg writes steadily; a recent mtime means an active transcode.
    import time
    return (time.time() - temp_path.stat().st_mtime) < 120


def prepare_video_path(movie_id: str, video_path: str) -> str:
    source_path = Path(video_path)
    if source_path.suffix.lower() != ".mkv":
        return video_path

    cached_path = TRANSCODED_PATH / f"{movie_id}.mp4"
    if cached_path.exists() and cached_path.stat().st_mtime >= source_path.stat().st_mtime:
        return str(cached_path)

    temp_path = cached_path.with_suffix(".tmp.mp4")
    if _transcode_in_progress(temp_path):
        raise HTTPException(status_code=503, detail="Movie is being prepared for playback. Please try again in a moment.")

    # Clean stale incomplete temp before starting a fresh transcode.
    if temp_path.exists():
        temp_path.unlink(missing_ok=True)

    command = (
        f"ffmpeg -y -i {shlex_quote(str(source_path))} "
        f"-c:v libx264 -preset veryfast -crf 23 -c:a aac -b:a 128k -movflags +faststart "
        f"{shlex_quote(str(temp_path))} && mv {shlex_quote(str(temp_path))} {shlex_quote(str(cached_path))} "
        f"|| rm -f {shlex_quote(str(temp_path))}"
    )

    try:
        subprocess.Popen(command, shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError as exc:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Unable to prepare movie for playback") from exc

    raise HTTPException(status_code=503, detail="Movie is being prepared for playback. Please try again in a moment.")


@router.get("")
def list_movies(
    query: Optional[str] = Query(default=None),
    current_user: str = Depends(get_current_user),
):
    return build_movie_catalog(STORAGE_PATH, query=query)


@router.get("/{movie_id}")
def get_movie(
    movie_id: str,
    current_user: str = Depends(get_current_user),
):
    movie = get_movie_by_id(STORAGE_PATH, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")
    return serialize_movie(movie)


@router.get("/{movie_id}/stream")
def stream_movie(
    movie_id: str,
    request: Request,
    current_user: str = Depends(get_current_user_media),
):
    movie = get_movie_by_id(STORAGE_PATH, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")

    video_path = movie.get("_video_path")
    if not video_path or not os.path.exists(video_path):
        raise HTTPException(status_code=404, detail="Video file not found")

    video_path = prepare_video_path(movie_id, video_path)

    ext = Path(video_path).suffix.lower()
    media_type_map = {
        ".mp4": "video/mp4",
        ".m4v": "video/x-m4v",
        ".mov": "video/quicktime",
        ".mkv": "video/x-matroska",
        ".webm": "video/webm",
    }
    media_type = media_type_map.get(ext, "application/octet-stream")

    response = FileResponse(
        path=video_path,
        media_type=media_type,
        filename=os.path.basename(video_path),
    )
    response.headers["Accept-Ranges"] = "bytes"
    response.headers["Cache-Control"] = "no-cache"
    return response


@router.get("/{movie_id}/poster")
def get_poster(
    movie_id: str,
    current_user: str = Depends(get_current_user_media),
):
    movie = get_movie_by_id(STORAGE_PATH, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")

    poster_path = movie.get("_poster_path")
    if not poster_path or not os.path.exists(poster_path):
        raise HTTPException(status_code=404, detail="Poster not found")

    return FileResponse(path=poster_path, media_type="image/jpeg", filename=os.path.basename(poster_path))


@router.get("/{movie_id}/backdrop")
def get_backdrop(
    movie_id: str,
    current_user: str = Depends(get_current_user_media),
):
    movie = get_movie_by_id(STORAGE_PATH, movie_id)
    if not movie:
        raise HTTPException(status_code=404, detail="Movie not found")

    backdrop_path = movie.get("_backdrop_path")
    if not backdrop_path or not os.path.exists(backdrop_path):
        raise HTTPException(status_code=404, detail="Backdrop not found")

    return FileResponse(path=backdrop_path, media_type="image/jpeg", filename=os.path.basename(backdrop_path))
