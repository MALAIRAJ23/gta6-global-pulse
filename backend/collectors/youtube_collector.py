"""YouTube Gaming Trending collector for GTA 6 regional dominance and top video snapshots."""

import os
import re
from datetime import datetime, timezone

import httpx

from db.client import get_db

TARGET_COUNTRIES = ["US", "IN", "GB", "BR", "DE", "FR", "JP", "ES", "IT", "CA", "AU", "MX"]

GTA6_PATTERN = re.compile(
    r"(gta\s?6|gta\s?vi|gtavi|grand\s+theft\s+auto\s+(vi|6)|vice\s?city|leonida|グランド・セフト・オート)",
    re.IGNORECASE,
)


def extract_gta6_videos(videos: list[dict]) -> tuple[list[dict], float, int]:
    """
    Filter YouTube trending video payloads for GTA 6 relevance and compute metrics.

    Returns `(matching_videos, dominance_pct, total_gta_views)`.
    """
    gta_videos: list[dict] = []
    for video in videos:
        snippet = video.get("snippet", {})
        title = snippet.get("title", "")
        tags = " ".join(snippet.get("tags", []))
        if GTA6_PATTERN.search(f"{title} {tags}"):
            gta_videos.append(video)

    total_checked = len(videos) or 50
    dominance_pct = round((len(gta_videos) / total_checked) * 100.0, 1)
    gta_views = sum(int(v.get("statistics", {}).get("viewCount", 0)) for v in gta_videos)
    return gta_videos, dominance_pct, gta_views


def select_top_videos(gta_videos: list[dict], limit: int = 5) -> list[dict]:
    """Return the top `limit` GTA 6 videos ordered descending by view count."""
    return sorted(
        gta_videos,
        key=lambda x: int(x.get("statistics", {}).get("viewCount", 0)),
        reverse=True,
    )[:limit]


def collect_youtube(db=None):
    """
    Fetch YouTube Gaming Trending videos per country and append timestamped snapshots.

    Historical rows in `youtube_trending_videos` are preserved on every run using
    `fetched_at` so longitudinal video view/rank history is never wiped.
    """
    owns_db = db is None
    if owns_db:
        db = get_db()
    api_key = os.getenv("YOUTUBE_API_KEY", "").strip()

    if not api_key:
        print("[YouTube] Missing YOUTUBE_API_KEY in backend/.env")
        if owns_db:
            db.close()
        return

    now = datetime.now(timezone.utc)

    try:
        with httpx.Client(timeout=20.0) as client:
            for country in TARGET_COUNTRIES:
                resp = client.get(
                    "https://www.googleapis.com/youtube/v3/videos",
                    params={
                        "part": "snippet,statistics",
                        "chart": "mostPopular",
                        "videoCategoryId": "20",
                        "regionCode": country,
                        "maxResults": 50,
                        "key": api_key,
                    },
                )
                if resp.status_code != 200:
                    print(f"[YouTube] {country} failed ({resp.status_code}): {resp.text[:100]}")
                    continue

                videos = resp.json().get("items", [])
                gta_videos, dominance_pct, gta_views = extract_gta6_videos(videos)
                total_checked = len(videos) or 50

                db.execute(
                    """
                    INSERT INTO regional_signals (fetched_at, region_code, source, metric_name, metric_value)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (now, country, "youtube", "trending_dominance_pct", dominance_pct),
                )
                db.execute(
                    """
                    INSERT INTO regional_signals (fetched_at, region_code, source, metric_name, metric_value)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (now, country, "youtube", "trending_gta6_views", float(gta_views)),
                )

                # Append top 5 snapshot with fetched_at so historical trending trajectories are preserved
                top_5 = select_top_videos(gta_videos, limit=5)
                for video in top_5:
                    snip = video.get("snippet", {})
                    stats = video.get("statistics", {})
                    db.execute(
                        """
                        INSERT INTO youtube_trending_videos
                            (fetched_at, region_code, video_id, title, channel_title, view_count, like_count)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            now,
                            country,
                            video.get("id", ""),
                            snip.get("title", ""),
                            snip.get("channelTitle", "Unknown"),
                            int(stats.get("viewCount", 0)),
                            int(stats.get("likeCount", 0)),
                        ),
                    )

                print(
                    f"[YouTube] {country}: {len(gta_videos):>2}/{total_checked} Gaming Trending "
                    f"({dominance_pct:>4.1f}%) | {gta_views:>11,} views | Top {len(top_5)} appended"
                )
    finally:
        if owns_db:
            db.close()


if __name__ == "__main__":
    collect_youtube()
