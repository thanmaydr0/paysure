FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    PYTHONPATH=/app/backend

WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt \
    && groupadd --system appgroup \
    && useradd --system --gid appgroup --no-create-home appuser

COPY backend/app backend/app
COPY backend/scripts backend/scripts
COPY db db

RUN mkdir -p /app/backend/outbox \
    && chown -R appuser:appgroup /app/backend/outbox

WORKDIR /app/backend
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8000\")}/health', timeout=3)"

CMD ["sh", "-c", "if [ \"${SEED_ON_START:-false}\" = \"true\" ]; then python -m scripts.seed --if-empty; fi && exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
