from datetime import datetime, timedelta, timezone
from urllib.parse import quote
import feedparser
import httpx

from analytics.sentiment_bugs import analyze_text
from db.client import get_db

NEWS_RSS_URL = "https://news.google.com/rss/search?q=%22GTA+6%22+OR+%22GTA+VI%22&hl=en-US&gl=US&ceid=US:en"

# Region/Language -> Wikipedia edition & article title
WIKI_TARGETS = [
    ("US_EN", "en", "Grand_Theft_Auto_VI"),
    ("ES_LATAM", "es", "Grand_Theft_Auto_VI"),
    ("BR_PT", "pt", "Grand_Theft_Auto_VI"),
    ("FR", "fr", "Grand_Theft_Auto_VI"),
    ("DE", "de", "Grand_Theft_Auto_VI"),
    ("IT", "it", "Grand_Theft_Auto_VI"),
    ("JP", "ja", "グランド・セフト・オートVI"),
]


def collect_news(db):
    feed = feedparser.parse(NEWS_RSS_URL)
    now = datetime.now(timezone.utc)
    inserted = 0

    for entry in feed.entries[:15]:
        title = entry.get("title", "").strip()
        link = entry.get("link", "").strip()
        if not title or not link:
            continue

        source = entry.get("source", {}).get("title", "Google News")
        published = entry.get("published", "")
        nlp = analyze_text(title)

        db.execute(
            """
            INSERT INTO news_items (link, fetched_at, title, source, published_at, sentiment_score)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (link) DO NOTHING
            """,
            (link, now, title, source, published, nlp["sentiment_score"]),
        )
        inserted += 1

    print(f"[News] Processed {inserted} latest GTA 6 headlines.")


def collect_wikipedia_views(db):
    end_date = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y%m%d")
    start_date = (datetime.now(timezone.utc) - timedelta(days=4)).strftime("%Y%m%d")
    headers = {"User-Agent": "GTA6Pulse/1.0 (student-data-science-project)"}
    now = datetime.now(timezone.utc)

    with httpx.Client(timeout=15.0, headers=headers) as client:
        for region_code, lang, article in WIKI_TARGETS:
            encoded_article = quote(article, safe="")
            url = (
                f"https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
                f"{lang}.wikipedia/all-access/user/{encoded_article}/daily/{start_date}/{end_date}"
            )
            try:
                resp = client.get(url)
                if resp.status_code != 200:
                    continue
                items = resp.json().get("items", [])
                if not items:
                    continue
                latest_views = int(items[-1]["views"])
                db.execute(
                    """
                    INSERT INTO regional_signals (fetched_at, region_code, source, metric_name, metric_value)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (now, region_code, "wikipedia", "daily_pageviews", latest_views),
                )
                print(f"[Wiki] {region_code} ({lang}): {latest_views:,} daily views")
            except Exception as exc:
                print(f"[Wiki] Skipped {region_code}: {exc}")


def run():
    db = get_db()
    try:
        collect_news(db)
        collect_wikipedia_views(db)
    finally:
        db.close()


if __name__ == "__main__":
    run()