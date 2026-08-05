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
