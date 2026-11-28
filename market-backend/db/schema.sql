# =============================================================================
# 华盛通 · 自建行情后端 · 数据库 Schema
# =============================================================================
# PostgreSQL 16 + TimescaleDB
# 用途：实时行情快照（md_tick）、K 线（md_kline）、标的元数据（md_symbol）
# =============================================================================

-- ---------- 扩展 ----------
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- ---------- ① 标的元数据（代码映射的唯一真源） ----------
-- code       : 后端/前端通用代码（sh600519 / hk00700 / gb_aapl）
-- src_symbol : 数据源原始代码（600519.SH / 00700.HK / AAPL.US）
CREATE TABLE IF NOT EXISTS md_symbol (
  code        TEXT PRIMARY KEY,
  src_symbol  TEXT NOT NULL UNIQUE,
  name        TEXT,
  market      TEXT NOT NULL,           -- CN / HK / US
  exch        TEXT,                    -- SSE / SZSE / HKEX / NYSE / NASDAQ / AMEX
  type        TEXT,                    -- equity / etf / index
  is_index    BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_md_symbol_market ON md_symbol(market);
CREATE INDEX IF NOT EXISTS idx_md_symbol_name   ON md_symbol(name);

-- ---------- ② 实时行情快照（时序，只落变化的 tick） ----------
CREATE TABLE IF NOT EXISTS md_tick (
  ts      TIMESTAMPTZ      NOT NULL,
  code    TEXT             NOT NULL,
  last    DOUBLE PRECISION,
  prev    DOUBLE PRECISION,
  open    DOUBLE PRECISION,
  high    DOUBLE PRECISION,
  low     DOUBLE PRECISION,
  volume  BIGINT,
  amount  DOUBLE PRECISION,
  -- ⚠️⚠️ 2026-11-28 —— 数据源**权威涨跌幅 %**（ext.change_pct）
  --   为什么必须单独存：`prev`（昨收）在 CN/HK 上不可靠
  --   （实测 5486/5576 只的 `prev` 与 K 线昨收差 >0.5%）
  --   ⇒ 涨跌分布 / 排行榜一律用 `chg`，没有才回退 `(last-prev)/prev`。
  chg     DOUBLE PRECISION,
  -- ⚠️⚠️ 2026-11-28 —— **入库时间**（= now()）
  --   为什么必须有：`ts` 是数据源的**成交时间**，在一次轮询周期里**不变**
  --   ⇒ 多次轮询全部撞到同一个 (code, ts) ⇒ `ON CONFLICT` 覆盖成 1 行
  --   ⇒ 日内逐笔序列丢失 ⇒ 资金流算不出来。
  --   ⇒ `its` 才是「我们在什么时候观察到这一笔」⇒ 资金流/逐笔分析用它。
  its     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (code, ts)
);
CREATE INDEX IF NOT EXISTS idx_md_tick_its ON md_tick(its DESC);
SELECT create_hypertable('md_tick', 'ts',
       chunk_time_interval => INTERVAL '1 day', if_not_exists => TRUE);

ALTER TABLE md_tick SET (timescaledb.compress, timescaledb.compress_segmentby = 'code');
SELECT add_compression_policy('md_tick', INTERVAL '7 days', if_not_exists => TRUE);
SELECT add_retention_policy('md_tick', INTERVAL '90 days', if_not_exists => TRUE);

-- ---------- ③ K 线 ----------
CREATE TABLE IF NOT EXISTS md_kline (
  ts     TIMESTAMPTZ      NOT NULL,
  code   TEXT             NOT NULL,
  period TEXT             NOT NULL,    -- 1m / 5m / 15m / 30m / 1h / 1d
  o      DOUBLE PRECISION,
  h      DOUBLE PRECISION,
  l      DOUBLE PRECISION,
  c      DOUBLE PRECISION,
  v      BIGINT,
  a      DOUBLE PRECISION,
  PRIMARY KEY (code, period, ts)
);
SELECT create_hypertable('md_kline', 'ts',
       chunk_time_interval => INTERVAL '7 days', if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS idx_md_kline_code_period ON md_kline(code, period, ts DESC);

-- ---------- ④ 每日行情统计（分布 / 涨跌统计等派生数据） ----------
CREATE TABLE IF NOT EXISTS md_daily_stat (
  trade_date DATE NOT NULL,
  market     TEXT NOT NULL,
  up_count     INTEGER DEFAULT 0,
  down_count   INTEGER DEFAULT 0,
  flat_count   INTEGER DEFAULT 0,
  limit_up     INTEGER DEFAULT 0,
  limit_down   INTEGER DEFAULT 0,
  total_amount DOUBLE PRECISION DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trade_date, market)
);

-- ---------- ⑤ 采集任务日志（便于排查断流） ----------
CREATE TABLE IF NOT EXISTS md_ingest_log (
  id         BIGSERIAL PRIMARY KEY,
  ts         TIMESTAMPTZ NOT NULL DEFAULT now(),
  source     TEXT NOT NULL,            -- ws / poll
  rows       INTEGER NOT NULL DEFAULT 0,
  changed    INTEGER NOT NULL DEFAULT 0,
  elapsed_ms INTEGER NOT NULL DEFAULT 0,
  note       TEXT
);
CREATE INDEX IF NOT EXISTS idx_md_ingest_log_ts ON md_ingest_log(ts DESC);
