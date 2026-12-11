FROM python:3.10-slim

ARG INSTALL_ML=true

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app/backend

WORKDIR /app/backend

COPY requirements.txt /app/backend/requirements.txt

# Allow building a lightweight API-only image with --build-arg INSTALL_ML=false
RUN if [ "$INSTALL_ML" = "true" ]; then \
        pip install --no-cache-dir -r /app/backend/requirements.txt; \
    else \
        grep -vE '^(torch|transformers|sentencepiece)==' /app/backend/requirements.txt > /tmp/requirements-api.txt && \
        pip install --no-cache-dir -r /tmp/requirements-api.txt && \
        rm -f /tmp/requirements-api.txt; \
    fi

COPY . /app/backend

RUN mkdir -p /app/data

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
