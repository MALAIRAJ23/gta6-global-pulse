import json
import os
from collections import defaultdict
from datetime import datetime, timezone

import httpx
from db.client import get_db


def get_twitch_token(client: httpx.Client, client_id: str, client_secret: str) -> str:
    resp = client.post(
        "https://id.twitch.tv/oauth2/token",
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "grant_type": "client_credentials",
        },
    )
    resp.raise_for_status()
    return resp.json()["access_token"]


def find_gta6_game_id(client: httpx.Client, headers: dict) -> tuple[str, str]:
    # Direct exact match first
    resp = client.get(
        "https://api.twitch.tv/helix/games",
        headers=headers,
        params={"name": "Grand Theft Auto VI"},
    )
    resp.raise_for_status()
    data = resp.json().get("data", [])
    if data:
        return data[0]["id"], data[0]["name"]

    # Fallback category search
    resp = client.get(
        "https://api.twitch.tv/helix/search/categories",
        headers=headers,
        params={"query": "Grand Theft Auto VI", "first": 5},
    )
    resp.raise_for_status()
    for item in resp.json().get("data", []):
        if "grand theft auto vi" in item["name"].lower():
            return item["id"], item["name"]

    raise RuntimeError("Could not find 'Grand Theft Auto VI' category on Twitch.")


def collect_twitch(max_pages: int = 5):
    db = get_db()
    client_id = os.getenv("TWITCH_CLIENT_ID", "").strip()
    client_secret = os.getenv("TWITCH_CLIENT_SECRET", "").strip()

    if not client_id or not client_secret:
        print("[Twitch] Missing TWITCH_CLIENT_ID or TWITCH_CLIENT_SECRET in backend/.env")
        db.close()
        return

    try:
        with httpx.Client(timeout=20.0) as client:
            token = get_twitch_token(client, client_id, client_secret)
            headers = {
                "Client-ID": client_id,
                "Authorization": f"Bearer {token}",
            }

            game_id, game_name = find_gta6_game_id(client, headers)

            total_viewers = 0
            active_channels = 0
            lang_viewers: dict[str, int] = defaultdict(int)
            cursor = None

            for _ in range(max_pages):
                params = {"game_id": game_id, "first": 100}
                if cursor:
                    params["after"] = cursor

                resp = client.get("https://api.twitch.tv/helix/streams", headers=headers, params=params)
                resp.raise_for_status()
                payload = resp.json()
                streams = payload.get("data", [])
                if not streams:
                    break

                for s in streams:
                    viewers = int(s.get("viewer_count", 0))
                    lang = (s.get("language") or "other").lower()
                    total_viewers += viewers
                    active_channels += 1
                    lang_viewers[lang] += viewers

                cursor = payload.get("pagination", {}).get("cursor")
                if not cursor:
                    break

        sorted_langs = dict(sorted(lang_viewers.items(), key=lambda x: x[1], reverse=True))
        top_language = next(iter(sorted_langs), "unknown")
        now = datetime.now(timezone.utc)

        db.execute(
            """
            INSERT INTO twitch_snapshots
                (fetched_at, total_viewers, active_channels, top_language, language_breakdown_json)
            VALUES (?, ?, ?, ?, ?)
            """,
            (now, total_viewers, active_channels, top_language, json.dumps(sorted_langs)),
        )

        # Store top language viewer counts for Global Demand Index
        for lang, viewers in list(sorted_langs.items())[:25]:
            db.execute(
                """
                INSERT INTO regional_signals (fetched_at, region_code, source, metric_name, metric_value)
                VALUES (?, ?, ?, ?, ?)
                """,
                (now, lang.upper(), "twitch", "live_viewers", float(viewers)),
            )

        top_3 = ", ".join(f"{k}:{v:,}" for k, v in list(sorted_langs.items())[:5])
        print(f"[Twitch] {game_name} | Viewers (Top {active_channels} ch): {total_viewers:,} | Top Langs: {top_3}")
    finally:
        db.close()


if __name__ == "__main__":
    collect_twitch()