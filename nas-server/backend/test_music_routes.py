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


@pytest.fixture
def flac_seeded_storage(tmp_path, monkeypatch):
    folder = tmp_path / "Deep Cut"
    folder.mkdir()
    (folder / "track.flac").write_bytes(b"fake-flac-bytes")
    (folder / "metadata.json").write_text(json.dumps({
        "title": "Deep Cut",
        "artist": "Bass Funk",
        "album": "Analog",
        "year": 2022,
        "genres": ["Funk"],
        "duration": 4,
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


def test_stream_flac_song_media_type_and_headers(flac_seeded_storage):
    response = client.get("/music/deep-cut-bass-funk/stream")

    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/flac"
    assert response.headers["accept-ranges"] == "bytes"
    assert response.headers["cache-control"] == "no-cache"


def test_cover_song_endpoint(seeded_storage):
    response = client.get("/music/midnight-drive-neon-waves/cover")

    assert response.status_code == 200
    assert response.content == b"fake-cover-bytes"
