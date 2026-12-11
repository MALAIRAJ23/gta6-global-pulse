"""Multilingual sentiment analysis and tuned zero-shot + keyword topic modeling for GTA 6."""

import re
import threading
import warnings

from transformers import pipeline

try:
    from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
except Exception:  # pragma: no cover - optional fallback dependency
    SentimentIntensityAnalyzer = None

warnings.filterwarnings("ignore")

SENTIMENT_MODEL_NAME = "cardiffnlp/twitter-xlm-roberta-base-sentiment"
EN_SENTIMENT_FALLBACK_MODEL = "cardiffnlp/twitter-roberta-base-sentiment-latest"
EN_ZERO_SHOT_MODEL_NAME = "valhalla/distilbart-mnli-12-3"
MULTI_ZERO_SHOT_MODEL_NAME = "MoritzLaurer/mDeBERTa-v3-base-mnli-xnli"

_SENTIMENT_LOCK = threading.Lock()
_EN_ZS_LOCK = threading.Lock()
_MULTI_ZS_LOCK = threading.Lock()

sentiment_model = None
_sentiment_failed = False
_vader_analyzer = None

en_zero_shot_model = None
_en_zs_failed = False

_multi_zero_shot_model = None
_multi_zs_failed = False

VALID_TOPICS = (
    "Leaks/Security",
    "Bugs/Crashes",
    "Performance/FPS",
    "Pricing/Editions",
    "Spoilers/Story",
    "Hype/Praise",
    "General",
)

EN_HYPOTHESIS_TEMPLATE = "This social media post about Grand Theft Auto 6 discusses {}."
MULTI_HYPOTHESIS_TEMPLATE = "This Grand Theft Auto 6 post is about {}."

TOPIC_LABELS = [
    "leaked footage, source code leaks, datamines, hacks, or Rockstar security",
    "game bugs, crashes, glitches, error codes, or broken gameplay",
    "frame rate, FPS, graphics performance, lag, stuttering, or console heat",
    "game price, cost, pre-order, deluxe editions, or microtransactions",
    "story plot, characters like Lucia or Jason, ending spoilers, or map locations",
    "excitement, hype, praise, countdown, or anticipation for the game",
    "unrelated off-topic chatter",
]

LABEL_TO_TAG = {
    "leaked footage, source code leaks, datamines, hacks, or Rockstar security": "Leaks/Security",
    "game bugs, crashes, glitches, error codes, or broken gameplay": "Bugs/Crashes",
    "frame rate, FPS, graphics performance, lag, stuttering, or console heat": "Performance/FPS",
    "game price, cost, pre-order, deluxe editions, or microtransactions": "Pricing/Editions",
    "story plot, characters like Lucia or Jason, ending spoilers, or map locations": "Spoilers/Story",
    "excitement, hype, praise, countdown, or anticipation for the game": "Hype/Praise",
    "unrelated off-topic chatter": "General",
}

MULTILINGUAL_LABELS = [
    "leaks, datamine, security breach, or hacks",
    "bugs, crashes, glitches, or errors",
    "FPS, performance, lag, or graphics quality",
    "price, cost, pre-order, or editions",
    "story, characters, plot, or spoilers",
    "excitement, hype, praise, or love for the game",
    "unrelated off-topic chatter",
]

MULTI_LABEL_TO_TAG = {
    "leaks, datamine, security breach, or hacks": "Leaks/Security",
    "bugs, crashes, glitches, or errors": "Bugs/Crashes",
    "FPS, performance, lag, or graphics quality": "Performance/FPS",
    "price, cost, pre-order, or editions": "Pricing/Editions",
    "story, characters, plot, or spoilers": "Spoilers/Story",
    "excitement, hype, praise, or love for the game": "Hype/Praise",
    "unrelated off-topic chatter": "General",
}

THREAT_TAGS = {"Bugs/Crashes", "Leaks/Security"}
THREAT_MIN_CONFIDENCE = 0.36
MULTI_THREAT_MIN_CONFIDENCE = 0.32
DEFAULT_MIN_CONFIDENCE = 0.24

# Curated priority-ordered keyword patterns evaluated before falling back to "General"
TOPIC_KEYWORD_RULES: list[tuple[str, re.Pattern[str]]] = [
    (
        "Leaks/Security",
        re.compile(
            r"\b(leak|leaks|leaked|leaking|leaker|datamine|datamined|datamining|"
            r"source\s?code|hacked|hacker|breach|security\s+breach|insider\s+info|"
            r"filtraci[oó]n|vazamento|fuite|geleakt)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Bugs/Crashes",
        re.compile(
            r"\b(bug|bugs|buggy|crash|crashed|crashing|ctd|glitch|glitches|glitched|"
            r"broken|unplayable|softlock|freeze|freezing|frozen|error\s+code|"
            r"corrupted|fallo|erro|bogue|fehler)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Performance/FPS",
        re.compile(
            r"\b(\d{2,3}\s?fps|fps|framerate|frame\s?rate|frame\s?drop|stutter|stuttering|"
            r"lag|lagging|laggy|optimization|optimized|ray\s?tracing|rtgi|upscaling|"
            r"dlss|fsr|ps5\s+pro|overheat|melt|30fps|60fps|120fps|4k|resolution|"
            r"rendimiento|desempenho)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Pricing/Editions",
        re.compile(
            r"(\$\s?\d{2,3}|\b(price|pricing|overpriced|cost|expensive|pre-?order|preorder|"
            r"deluxe|collector'?s?\s+edition|standard\s+edition|shark\s+card|gta\+|"
            r"microtransaction|mtx|paywall|precio|pre[cç]o|preis|prix)\b)",
            re.IGNORECASE,
        ),
    ),
    (
        "Spoilers/Story",
        re.compile(
            r"\b(spoiler|spoilers|story|plot|ending|protagonist|lucia|jason|"
            r"vice\s+beach|port\s+gellhorn|mission|campaign|cutscene|character|villain|"
            r"trama|historia|histoire|geschichte)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "Hype/Praise",
        re.compile(
            r"\b(hype|hyped|excited|can'?t\s+wait|goty|masterpiece|incredible|insane|"
            r"peak|goat|amazing|awesome|legendary|promise\s+kept|best\s+game|"
            r"countdown|so\s+good|banger|incre[ií]ble|incr[ií]vel|g[eé]nial|geil)\b",
            re.IGNORECASE,
        ),
    ),
]


def _get_sentiment_model():
    """Thread-safely load multilingual sentiment pipeline with English/VADER fallback."""
    global sentiment_model, _sentiment_failed, SENTIMENT_MODEL_NAME
    if sentiment_model is not None or _sentiment_failed:
        return sentiment_model
    with _SENTIMENT_LOCK:
        if sentiment_model is None and not _sentiment_failed:
            try:
                sentiment_model = pipeline(
                    "sentiment-analysis",
                    model=SENTIMENT_MODEL_NAME,
                    max_length=512,
                    truncation=True,
                )
            except Exception as exc:
                print(f"[DS Initialization] Multilingual sentiment fallback to EN ({exc})")
                try:
                    sentiment_model = pipeline(
                        "sentiment-analysis",
                        model=EN_SENTIMENT_FALLBACK_MODEL,
                        max_length=512,
                        truncation=True,
                    )
                    SENTIMENT_MODEL_NAME = EN_SENTIMENT_FALLBACK_MODEL
                except Exception as inner_exc:
                    print(f"[DS Initialization] Sentiment models unavailable ({inner_exc})")
                    _sentiment_failed = True
    return sentiment_model


def _get_en_zero_shot():
    """Thread-safely load English zero-shot classification pipeline with graceful fallback."""
    global en_zero_shot_model, _en_zs_failed
    if en_zero_shot_model is not None or _en_zs_failed:
        return en_zero_shot_model
    with _EN_ZS_LOCK:
        if en_zero_shot_model is None and not _en_zs_failed:
            try:
                en_zero_shot_model = pipeline(
                    "zero-shot-classification",
                    model=EN_ZERO_SHOT_MODEL_NAME,
                )
            except Exception as exc:
                print(f"[NLP] English zero-shot load skipped ({exc})")
                _en_zs_failed = True
    return en_zero_shot_model


def _get_multilingual_zero_shot():
    """Thread-safely load multilingual XNLI zero-shot pipeline on first non-EN post."""
    global _multi_zero_shot_model, _multi_zs_failed
    if _multi_zero_shot_model is not None or _multi_zs_failed:
        return _multi_zero_shot_model
    with _MULTI_ZS_LOCK:
        if _multi_zero_shot_model is None and not _multi_zs_failed:
            try:
                _multi_zero_shot_model = pipeline(
                    "zero-shot-classification",
                    model=MULTI_ZERO_SHOT_MODEL_NAME,
                )
            except Exception as exc:
                print(f"[NLP] Multilingual zero-shot load skipped ({exc})")
                _multi_zs_failed = True
    return _multi_zero_shot_model


def _normalize_sentiment(sent_result: dict) -> tuple[str, float]:
    """Map Hugging Face sentiment label and probability onto (label, signed_score)."""
    label_raw = sent_result["label"].lower()
    score_raw = round(float(sent_result["score"]), 4)
    if "positive" in label_raw or label_raw == "label_2":
        return "positive", score_raw
    if "negative" in label_raw or label_raw == "label_0":
        return "negative", -score_raw
    return "neutral", 0.0


def _vader_fallback_sentiment(text: str) -> tuple[str, float]:
    """Compute lightweight VADER sentiment when transformer models cannot be loaded."""
    global _vader_analyzer
    if SentimentIntensityAnalyzer is None:
        return "neutral", 0.0
    if _vader_analyzer is None:
        _vader_analyzer = SentimentIntensityAnalyzer()
    compound = round(float(_vader_analyzer.polarity_scores(text)["compound"]), 4)
    if compound >= 0.05:
        return "positive", compound
    if compound <= -0.05:
        return "negative", compound
    return "neutral", 0.0


def classify_topic_keywords(text: str) -> str | None:
    """
    Match curated GTA 6 domain keywords/patterns onto one of the 6 non-General topics.

    Returns None when no curated pattern matches so callers can default to 'General'.
    """
    if not text or not text.strip():
        return None
    for topic_tag, pattern in TOPIC_KEYWORD_RULES:
        if pattern.search(text):
            return topic_tag
    return None


def select_topic_from_zero_shot(
    zs_result: dict,
    label_map: dict[str, str],
    *,
    threat_min_confidence: float = THREAT_MIN_CONFIDENCE,
    default_min_confidence: float = DEFAULT_MIN_CONFIDENCE,
) -> str:
    """
    Select a dashboard topic tag from a zero-shot result dictionary.

    If the top prediction is 'General' or below its confidence threshold, inspects
    the highest-scoring non-General label when it still meets the minimum confidence
    so borderline GTA posts are not unnecessarily discarded into 'General'.
    """
    labels = zs_result.get("labels") or []
    scores = zs_result.get("scores") or []
    if not labels or not scores:
        return "General"

    for raw_label, raw_score in zip(labels, scores):
        candidate = label_map.get(raw_label, "General")
        if candidate == "General":
            continue
        confidence = float(raw_score)
        min_conf = threat_min_confidence if candidate in THREAT_TAGS else default_min_confidence
        if confidence >= min_conf:
            return candidate
        # Only inspect top-1 or runner-up if top-1 was General
        if raw_label != labels[0]:
            break
        return "General"
    return "General"


def analyze_text(text: str, lang: str = "en") -> dict:
    """
    Run topic classification and multilingual sentiment analysis on a social post or headline.

    Uses English or multilingual zero-shot classification with tuned thresholds and
    hypothesis templates, backed by curated GTA 6 keyword rules before defaulting
    to 'General'. Gracefully degrades if transformer models are unavailable.
    """
    clean_lang = (lang or "en").lower().split("-")[0]

    if not text or len(text.strip()) < 3:
        return {
            "sentiment_score": 0.0,
            "sentiment_label": "neutral",
            "topic_tag": "General",
        }

    is_english = clean_lang in ("en", "unknown")

    # --- 1. Zero-Shot Topic Modeling (EN or Multilingual XNLI) + Keyword Fallback ---
    topic = "General"
    try:
        if is_english:
            en_zs = _get_en_zero_shot()
            if en_zs is not None:
                zs_result = en_zs(
                    text,
                    TOPIC_LABELS,
                    hypothesis_template=EN_HYPOTHESIS_TEMPLATE,
                    multi_label=False,
                )
                topic = select_topic_from_zero_shot(
                    zs_result,
                    LABEL_TO_TAG,
                    threat_min_confidence=THREAT_MIN_CONFIDENCE,
                    default_min_confidence=DEFAULT_MIN_CONFIDENCE,
                )
        else:
            multi_zs = _get_multilingual_zero_shot()
            if multi_zs is not None:
                zs_result = multi_zs(
                    text,
                    MULTILINGUAL_LABELS,
                    hypothesis_template=MULTI_HYPOTHESIS_TEMPLATE,
                    multi_label=False,
                )
                topic = select_topic_from_zero_shot(
                    zs_result,
                    MULTI_LABEL_TO_TAG,
                    threat_min_confidence=MULTI_THREAT_MIN_CONFIDENCE,
                    default_min_confidence=DEFAULT_MIN_CONFIDENCE,
                )
    except Exception as exc:
        print(f"[NLP] Topic Modeling Error: {exc}")
        topic = "General"

    if topic == "General":
        kw_topic = classify_topic_keywords(text)
        if kw_topic is not None:
            topic = kw_topic

    # --- 2. Multilingual Transformer Sentiment Analysis ---
    try:
        model = _get_sentiment_model()
        if model is not None:
            sent_result = model(text)[0]
            label, compound = _normalize_sentiment(sent_result)
        else:
            label, compound = _vader_fallback_sentiment(text)
    except Exception as exc:
        print(f"[NLP] Sentiment Error: {exc}")
        label, compound = _vader_fallback_sentiment(text)

    return {
        "sentiment_score": compound,
        "sentiment_label": label,
        "topic_tag": topic,
    }
