# 🎮 GTA VI Global Pulse: Real-Time Hype & Market Intelligence Tracker

An End-to-End Data Science & Machine Learning Pipeline that tracks, analyzes, and forecasts the global hype for Grand Theft Auto VI in real-time. 

This project goes beyond simple data visualization by integrating **Deep Learning NLP, Time-Series Forecasting, and Statistical Anomaly Detection** to provide live executive insights.

![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![DuckDB](https://img.shields.io/badge/DuckDB-FFF000?style=for-the-badge&logo=duckdb&logoColor=black)
![HuggingFace](https://img.shields.io/badge/Hugging_Face-FFD21E?style=for-the-badge&logo=huggingface&logoColor=black)

## 🧠 Core Data Science Features

### 1. Zero-Shot Semantic Topic Modeling & Sentiment Analysis
* **Tech:** Hugging Face `transformers`, `distilbart-mnli-12-3`, `twitter-roberta-base-sentiment`
* **What it does:** Subscribes to the live Bluesky Firehose via WebSockets, capturing GTA 6 related posts globally. Instead of basic regex, it uses a Zero-Shot Classification model to dynamically categorize unstructured text into distinct topics (Leaks, Bugs, Pricing, etc.) and evaluates complex semantic sentiments in real-time.

### 2. Time-Series Forecasting (Holt's Linear Trend)
* **Tech:** `statsmodels`, `pandas`
* **What it does:** Ingests live Twitch viewership data and applies Exponential Smoothing (Holt's Linear Trend) to forecast viewership trajectories for the next 10-15 minutes, visualizing the predicted future trend against Take-Two Interactive's (TTWO) live stock data.

### 3. Custom Metric: Global Demand Index
* **Tech:** Custom weighted algorithm 
* **What it does:** Synthesizes multi-modal data from YouTube Trending algorithms, Twitch live regional broadcast statistics, and Wikipedia page views to compute a unified, live `Demand Score (0-100)` mapped to specific ISO regions.

### 4. Statistical Anomaly Detection
* **Tech:** Rolling Z-Score calculations
* **What it does:** Constantly evaluates numeric streams (stock volume, viewer counts) against a rolling historical baseline. Triggers real-time alerts to the frontend via Server-Sent Events (SSE) when activity spikes >2.0 standard deviations (2σ) above the mean.

## 🏗️ Architecture Stack

* **Data Ingestion:** Async Python Workers, WebSockets (Jetstream), REST APIs (YouTube v3, Twitch Helix, Yahoo Finance).
* **Storage Layer:** DuckDB (Optimized for fast, analytical OLAP queries on time-series data).
* **Backend API:** FastAPI (Serving data & Server-Sent Events for real-time frontend updates).
* **Frontend Analytics:** React, TailwindCSS, Apache Echarts (Complex Dual-Axis charts, Heatmaps).

## 🚀 How to Run Locally

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/gta6-global-pulse.git