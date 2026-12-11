import asyncio
import json
import re
from datetime import datetime, timezone
import websockets

from analytics.sentiment_bugs import analyze_text
from db.client import get_db

JETSTREAM_URL = "wss://jetstream2.us-east.bsky.network/subscribe?wantedCollections=app.bsky.feed.post"
KEYWORDS = re.compile(r"\b(gta\s?6|gta\s?vi|gtavi|vice\s?city|leonida)\b", re.IGNORECASE)


async def stream_posts():
    db = get_db()
    count = 0
    print("[Bluesky] Connected to live global stream. Listening for GTA 6 posts (Ctrl+C to stop)...")
    try:
        async with websockets.connect(JETSTREAM_URL, ping_interval=20, ping_timeout=20) as ws:
            async for raw in ws:
                msg = json.loads(raw)
                if msg.get("kind") != "commit":
                    continue
                commit = msg.get("commit", {})
                if commit.get("operation") != "create":
                    continue

                record = commit.get("record", {})
                text = record.get("text", "").strip()
                if not text or not KEYWORDS.search(text):
                    continue

                did = msg.get("did", "unknown")
                rkey = commit.get("rkey", str(count))
                post_id = f"{did}/{rkey}"
                langs = record.get("langs") or ["unknown"]
                lang = langs[0]
                now = datetime.now(timezone.utc)

                nlp = analyze_text(text, lang)
                db.execute(
                    """
                    INSERT INTO live_posts
                        (post_id, received_at, author_did, lang, text, sentiment_score, sentiment_label, topic_tag)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (post_id) DO NOTHING
                    """,
                    (
                        post_id,
                        now,
                        did,
                        lang,
                        text,
                        nlp["sentiment_score"],
                        nlp["sentiment_label"],
                        nlp["topic_tag"],
                    ),
                )
                count += 1
                preview = text.replace("\n", " ")[:90]
                print(f"[#{count} | {lang} | {nlp['sentiment_label']} | {nlp['topic_tag']}] {preview}")
    finally:
        total = db.fetchall("SELECT COUNT(*) FROM live_posts")[0][0]
        print(f"\n[Bluesky] Stopped. Total GTA 6 posts stored in DB: {total}")
        db.close()


if __name__ == "__main__":
    import sys
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    try:
        asyncio.run(stream_posts())
    except KeyboardInterrupt:
        pass