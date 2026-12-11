"""Unit tests for topic classification, threshold tuning, and keyword fallback."""

from analytics import sentiment_bugs
from analytics.sentiment_bugs import (
    LABEL_TO_TAG,
    VALID_TOPICS,
    analyze_text,
    classify_topic_keywords,
    select_topic_from_zero_shot,
)


def test_classify_topic_keywords_covers_all_domains():
    assert classify_topic_keywords("Massive GTA 6 source code leak just hit Twitter") == "Leaks/Security"
    assert classify_topic_keywords("Game keeps crashing on startup with error code") == "Bugs/Crashes"
    assert classify_topic_keywords("Hope GTA VI runs at 60fps without frame drops on PS5") == "Performance/FPS"
    assert classify_topic_keywords("Pre-order deluxe edition price is $99?!") == "Pricing/Editions"
    assert classify_topic_keywords("Lucia and Jason story ending spoilers everywhere") == "Spoilers/Story"
    assert classify_topic_keywords("Cannot wait for GTA 6, absolute masterpiece hype!") == "Hype/Praise"
    assert classify_topic_keywords("Just making coffee this morning") is None


def test_select_topic_from_zero_shot_thresholds():
    labels = list(LABEL_TO_TAG.keys())
    hype_label = [k for k, v in LABEL_TO_TAG.items() if v == "Hype/Praise"][0]
    bug_label = [k for k, v in LABEL_TO_TAG.items() if v == "Bugs/Crashes"][0]
    gen_label = [k for k, v in LABEL_TO_TAG.items() if v == "General"][0]

    # Non-threat topic passes at lowered threshold (0.28 >= 0.24)
    res_hype = {"labels": [hype_label, gen_label], "scores": [0.28, 0.22]}
    assert select_topic_from_zero_shot(res_hype, LABEL_TO_TAG) == "Hype/Praise"

    # Top-1 is General, runner-up Hype passes threshold -> selects Hype instead of General
    res_runner_up = {"labels": [gen_label, hype_label], "scores": [0.32, 0.27]}
    assert select_topic_from_zero_shot(res_runner_up, LABEL_TO_TAG) == "Hype/Praise"

    # Threat topic requires >= 0.36
    res_weak_bug = {"labels": [bug_label, gen_label], "scores": [0.30, 0.25]}
    assert select_topic_from_zero_shot(res_weak_bug, LABEL_TO_TAG) == "General"

    res_strong_bug = {"labels": [bug_label, gen_label], "scores": [0.42, 0.20]}
    assert select_topic_from_zero_shot(res_strong_bug, LABEL_TO_TAG) == "Bugs/Crashes"


def test_analyze_text_graceful_fallback_uses_keywords(monkeypatch):
    # Simulate offline / failed HF model loaders without hitting network
    monkeypatch.setattr(sentiment_bugs, "_get_en_zero_shot", lambda: None)
    monkeypatch.setattr(sentiment_bugs, "_get_multilingual_zero_shot", lambda: None)
    monkeypatch.setattr(sentiment_bugs, "_get_sentiment_model", lambda: None)

    res_fps = analyze_text("Wanna get GTA6 but worried about 30fps lag on PS5", lang="en")
    assert res_fps["topic_tag"] == "Performance/FPS"
    assert res_fps["topic_tag"] in VALID_TOPICS
    assert res_fps["sentiment_label"] in ("positive", "negative", "neutral")

    res_leak = analyze_text("Nueva filtracion de GTA 6 hoy", lang="es")
    assert res_leak["topic_tag"] == "Leaks/Security"

    res_empty = analyze_text("  ", lang="en")
    assert res_empty == {"sentiment_score": 0.0, "sentiment_label": "neutral", "topic_tag": "General"}
