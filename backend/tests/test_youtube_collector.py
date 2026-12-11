"""Unit tests for YouTube collector snapshot preservation and video filtering."""

from collectors import youtube_collector
from collectors.youtube_collector import collect_youtube, extract_gta6_videos, select_top_videos


class _DummyResp:
    status_code = 200

    def __init__(self, items):
        self._items = items

    def json(self):
        return {"items": self._items}


class _DummyClient:
    def __init__(self, items):
        self._items = items

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def get(self, *args, **kwargs):
        return _DummyResp(self._items)


def test_extract_gta6_videos_and_select_top():
    items = [
        {
            "id": "vid1",
            "snippet": {"title": "GTA 6 Official Trailer Breakdown", "tags": ["gtavi"], "channelTitle": "ChanA"},
            "statistics": {"viewCount": "500000", "likeCount": "20000"},
        },
        {
            "id": "vid2",
            "snippet": {"title": "Minecraft Speedrun", "tags": ["minecraft"], "channelTitle": "ChanB"},
            "statistics": {"viewCount": "900000", "likeCount": "30000"},
        },
        {
            "id": "vid3",
            "snippet": {"title": "Vice City Map Leaks", "tags": ["gta vi"], "channelTitle": "ChanC"},
            "statistics": {"viewCount": "1200000", "likeCount": "50000"},
        },
    ]
    matched, dom_pct, views = extract_gta6_videos(items)
    assert len(matched) == 2
    assert dom_pct == 66.7
    assert views == 1_700_000
    top = select_top_videos(matched, limit=1)
    assert top[0]["id"] == "vid3"


def test_collect_youtube_preserves_historical_snapshots(mem_db, monkeypatch):
    sample_items = [
        {
            "id": f"v{i}",
            "snippet": {"title": f"GTA 6 Clip {i}", "tags": ["gta6"], "channelTitle": "Tester"},
            "statistics": {"viewCount": str(1000 * (i + 1)), "likeCount": "100"},
        }
        for i in range(6)
    ]

    monkeypatch.setenv("YOUTUBE_API_KEY", "dummy-test-key")
    monkeypatch.setattr(youtube_collector, "TARGET_COUNTRIES", ["US"])
    monkeypatch.setattr(youtube_collector.httpx, "Client", lambda **kwargs: _DummyClient(sample_items))

    collect_youtube(db=mem_db)
    first_count = mem_db.fetchall("SELECT COUNT(*) FROM youtube_trending_videos WHERE region_code = 'US'")[0][0]
    assert first_count == 5

    # Run a second collection cycle: previous 5 rows must NOT be deleted
    collect_youtube(db=mem_db)
    second_count = mem_db.fetchall("SELECT COUNT(*) FROM youtube_trending_videos WHERE region_code = 'US'")[0][0]
    assert second_count == 10
