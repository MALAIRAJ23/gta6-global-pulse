"""Executive intelligence summary cards, trending keyword extraction, and post timeline."""

from collections import Counter
import json
import re

from db.client import get_db

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "you", "are", "was", "have", "from",
    "not", "but", "they", "what", "all", "can", "just", "like", "about", "out", "when",
    "how", "your", "more", "will", "there", "their", "has", "been", "one", "would",
    "into", "some", "them", "than", "then", "its", "get", "got", "now", "only", "really",
    "even", "much", "also", "still", "because", "going", "being", "over", "after", "very",
    "https", "http", "com", "www", "bsky", "app", "status", "watch", "video",
    # Generic GTA terms filtered out so real sub-topics surface
    "gta", "gta6", "gtavi", "grand", "theft", "auto", "game", "games", "gaming", "playing",
    "play", "played", "vice", "city", "rockstar", "new", "day", "people", "time", "don",
    "can", "did", "doesn", "isn", "won", "think", "know", "want", "see", "look", "looks",
    "make", "good", "bad", "way", "thing", "things", "first", "already", "actually",
    "que", "los", "las", "por", "para", "con", "una", "del", "como", "mais", "não", "com",
    "les", "des", "est", "pas", "une", "und", "der", "die", "das", "ist", "nicht", "ein",
}

WORD_RE = re.compile(r"[a-zA-Z0-9#]{3,}")


def extract_keywords_from_texts(texts: list[str], limit: int = 14) -> list[dict]:
    """Count per-post unique non-stopword tokens across a list of post strings."""
    counter: Counter[str] = Counter()
    for text in texts:
        if not text:
            continue
        cleaned = re.sub(r"https?://\S+", "", text.lower())
        tokens = WORD_RE.findall(cleaned)
        unique_in_post = {
            tok.lstrip("#")
            for tok in tokens
            if tok.lstrip("#") not in STOPWORDS and not tok.isdigit() and len(tok.lstrip("#")) >= 3
        }
        counter.update(unique_in_post)

    return [{"word": word, "count": count} for word, count in counter.most_common(limit)]


def extract_trending_keywords(db, limit: int = 14) -> list[dict]:
    """Extract the top trending non-generic GTA 6 keywords from recent Bluesky posts."""
    rows = db.fetchall(
        "SELECT text FROM live_posts ORDER BY received_at DESC LIMIT 400"
    )
    return extract_keywords_from_texts([r[0] for r in rows], limit=limit)


def build_executive_insights(db=None) -> dict:
    """Build executive intelligence cards, trending keywords, and minute-level post timeline."""
    owns_db = db is None
    if owns_db:
        db = get_db()
    try:
        insights = []

        # 1. Global Demand Leader
        top_country = db.fetchall(
            """
            SELECT region_code, demand_score, youtube_component
            FROM demand_index_snapshots
            ORDER BY computed_at DESC, demand_score DESC
            LIMIT 1
            """
        )
        if top_country:
            code, score, yt_score = top_country[0]
            insights.append({
                "tag": "DEMAND LEADER",
                "title": f"{code} leads global hype ({score:.1f}/100)",
                "detail": f"Driven by {yt_score:.1f} YouTube trending velocity alongside peak live engagement.",
                "tone": "amber",
            })

        # 2. Global Non-English Twitch Dominance
        tw = db.fetchall(
            "SELECT total_viewers, language_breakdown_json FROM twitch_snapshots ORDER BY fetched_at DESC LIMIT 1"
        )
        if tw and tw[0][1]:
            total_v = tw[0][0] or 1
            langs = json.loads(tw[0][1])
            en_v = langs.get("en", 0)
            non_en_pct = round(((total_v - en_v) / total_v) * 100, 1)
            top_non_en = [(k.upper(), v) for k, v in langs.items() if k != "en"][:2]
            runners = ", ".join(f"{k} ({v:,})" for k, v in top_non_en)
            insights.append({
                "tag": "GLOBAL REACH",
                "title": f"{non_en_pct}% of Twitch viewers are non-English",
                "detail": f"Top international streams: {runners}.",
                "tone": "rose",
            })

        # 3. Sentiment Balance & Dominant Conversation
        sent_rows = db.fetchall(
            "SELECT sentiment_label, COUNT(*) FROM live_posts WHERE sentiment_label != 'non-en' GROUP BY sentiment_label"
        )
        sent_map = {r[0]: int(r[1]) for r in sent_rows}
        pos = sent_map.get("positive", 0)
        neg = sent_map.get("negative", 0)
        en_total = sum(sent_map.values()) or 1
        pos_pct = round((pos / en_total) * 100, 1)
        neg_pct = round((neg / en_total) * 100, 1)

        top_topic = db.fetchall(
            "SELECT topic_tag, COUNT(*) AS c FROM live_posts WHERE topic_tag != 'General' GROUP BY topic_tag ORDER BY c DESC LIMIT 1"
        )
        dom_topic = top_topic[0][0] if top_topic else "General"
        insights.append({
            "tag": "COMMUNITY MOOD",
            "title": f"{pos_pct}% Positive vs {neg_pct}% Negative",
            "detail": f"Primary conversation driver right now is {dom_topic} across live global posts.",
            "tone": "emerald" if pos_pct >= neg_pct else "rose",
        })

        # 4. Top Trending Sub-Topic Keyword
        keywords = extract_trending_keywords(db, limit=14)
        if keywords:
            top_3 = ", ".join(f"#{k['word']}" for k in keywords[:3])
            insights.append({
                "tag": "VIRAL BUZZ",
                "title": f"Spiking keywords: {top_3}",
                "detail": "Extracted live via NLP token frequency across recent Bluesky discussions.",
                "tone": "violet",
            })

        # Post velocity per minute (last 20 recent buckets)
        timeline_rows = db.fetchall(
            """
            SELECT
                STRFTIME(received_at, '%H:%M') AS minute_bucket,
                COUNT(*) AS post_count,
                AVG(CASE WHEN sentiment_label != 'non-en' THEN sentiment_score END) AS avg_sent
            FROM live_posts
            GROUP BY minute_bucket
            ORDER BY minute_bucket DESC
            LIMIT 20
            """
        )
        timeline = [
            {
                "minute": r[0],
                "posts": int(r[1]),
                "avg_sentiment": round(float(r[2] or 0.0), 3),
            }
            for r in reversed(timeline_rows)
        ]

        return {
            "insights": insights,
            "keywords": keywords,
            "post_timeline": timeline,
        }
    finally:
        if owns_db:
            db.close()
