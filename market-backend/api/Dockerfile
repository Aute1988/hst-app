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

# ⚠️ api/main.py 会 import collector/writer.py（Redis 缓存层）
#    ⇒ 构建上下文必须是仓库根目录
#    ⇒ collector 装在 `/collector`（含 __init__.py ⇒ 是包）
COPY collector/ /collector/
COPY api/ /app/

# ⚠️ `/` 要在 PYTHONPATH ⇒ `from collector import writer` 才成立
ENV PYTHONPATH=/app:/

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]
