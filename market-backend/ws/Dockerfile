FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TZ=Asia/Shanghai

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl tzdata \
    && rm -rf /var/lib/apt/lists/*

COPY api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ⚠️ build context = 仓库根目录（需要 collector/ 下的 writer.py）
COPY collector/ /collector/
COPY ws/ /app/

ENV PYTHONPATH=/app

EXPOSE 2348
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "2348", "--ws", "websockets"]
