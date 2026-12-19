import json

import pytest

from backend.services.movie_service import build_movie_catalog, get_movie_by_id


@pytest.fixture
def movie_storage(tmp_path):
    interstellar = tmp_path / "Interstellar (2014)"
    interstellar.mkdir()
    (interstellar / "movie.mp4").write_bytes(b"movie")
    (interstellar / "poster.jpg").write_bytes(b"poster")
    (interstellar / "backdrop.jpg").write_bytes(b"backdrop")
    (interstellar / "metadata.json").write_text(json.dumps({
        "title": "Interstellar",
        "year": 2014,
        "genres": ["Sci-Fi"],
        "tags": ["space"],
        "continue_watching": True,
    }))
    return tmp_path


def test_build_movie_catalog(movie_storage):
    catalog = build_movie_catalog(movie_storage)

    assert catalog["movies"]
    movie = catalog["movies"][0]
    assert movie["title"] == "Interstellar"
    assert movie["year"] == 2014
    assert movie["id"] == "interstellar-2014"
    assert movie["poster"].startswith("/movies/")
    assert movie["continue_watching"]


def test_build_movie_catalog_query_filter(movie_storage):
    matching = build_movie_catalog(movie_storage, query="sci-fi")
    assert matching["movies"]

    empty = build_movie_catalog(movie_storage, query="no-such-movie")
    assert empty["movies"] == []


def test_get_movie_by_id(movie_storage):
    movie = get_movie_by_id(movie_storage, "interstellar-2014")

    assert movie is not None
    assert movie["title"] == "Interstellar"

    assert get_movie_by_id(movie_storage, "missing") is None


def test_build_movie_catalog_accepts_nonstandard_video_filename(tmp_path):
    ramayana = tmp_path / "Ramayana 2026"
    ramayana.mkdir()
    (ramayana / "Ramayana.2026.1080p.mkv").write_bytes(b"movie")
    (ramayana / "poster.jpeg").write_bytes(b"poster")
    (ramayana / "metadata.json").write_text(json.dumps({
        "title": "Ramayana 2026",
        "year": 2026,
    }))

    catalog = build_movie_catalog(tmp_path)

    assert len(catalog["movies"]) == 1
    movie = catalog["movies"][0]
    assert movie["id"] == "ramayana-2026-2026"
    assert movie["title"] == "Ramayana 2026"
    assert movie["video"] == "/movies/ramayana-2026-2026/stream"
