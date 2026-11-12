/**
 * 阶段 3：资讯 / 新闻 / 活动 / 公告 / 客服 / 文档 / APP信息
 */
const C = require('./core.cjs');

async function ro(id, title, method, path, opts = {}, check) {
  const r = await C.raw(method, path, opts);
  /**
   * ⚠️ **判定口径**：
   *   · 给了 `check` ⇒ **完全按 `check` 判**（用于「应返 40400」这类反例）；
   *   · 没给 `check` ⇒ 默认要求 `code === 0`。
   */
  const ok = check ? !!check(r) : r.code === 0;
  const d = r.data;
  let s = 'data=null';
  if (Array.isArray(d)) s = `list=${d.length} 样例=${JSON.stringify(d[0] ?? null).slice(0, 150)}`;
  else if (d && typeof d === 'object') {
    const k = Object.keys(d);
    const a = k.find((x) => Array.isArray(d[x]));
    s = a ? `keys=[${k.join(',')}] ${a}=${d[a].length} 样例=${JSON.stringify(d[a][0] ?? null).slice(0, 150)}`
          : `keys=[${k.join(',')}] ${JSON.stringify(d).slice(0, 150)}`;
  }
  C.record(id, title, ok, `code=${r.code} ${r.message || ''} ${r.ms}ms ${s}`);
  return r;
}

module.exports = async function phase3() {
  C.setPhase('阶段3 · 资讯/新闻/活动/客服/配置');

  await ro('C3.1', 'GET /news/list 新闻列表', 'GET', '/news/list', {
    query: { page: 1, pageSize: 5 },
  });
  await ro('C3.2', 'GET /news/headlines 头条', 'GET', '/news/headlines', { query: { limit: 5 } });
  await ro('C3.3', 'GET /news/live 直播/快讯', 'GET', '/news/live', { query: { limit: 5 } });
  await ro('C3.4', 'GET /news/flash 7x24快讯', 'GET', '/news/flash', { query: { limit: 5 } });
  await ro('C3.5', 'GET /news/earnings-calendar 财报日历', 'GET', '/news/earnings-calendar', {
    query: { limit: 5 },
  });
  await ro('C3.6', 'GET /news/earnings-preview 财报预告', 'GET', '/news/earnings-preview', {
    query: { limit: 5 },
  });

  // 新闻详情 —— 需要真实 id
  const nl = await C.get('/news/list', { query: { page: 1, pageSize: 3 } });
  const newsList = nl.data?.list ?? nl.data?.items ?? (Array.isArray(nl.data) ? nl.data : []);
  const nid = newsList[0]?.id;
  if (nid !== undefined && nid !== null) {
    await ro('C3.7', `GET /news/{id} 新闻详情 (id=${nid})`, 'GET', `/news/${encodeURIComponent(String(nid))}`);
  } else {
    C.record('C3.7', 'GET /news/{id} 新闻详情', false, `未从 /news/list 取到 id（data=${JSON.stringify(nl.data ?? null).slice(0, 200)}）`);
  }

  // ---- 活动 ----
  const act = await ro('C3.8', 'GET /activities 活动列表', 'GET', '/activities', { query: { limit: 5 } });
  const actList = act.data?.list ?? act.data?.items ?? (Array.isArray(act.data) ? act.data : []);
  const aid = actList[0]?.id;
  if (aid !== undefined && aid !== null) {
    const j = await C.post(`/activities/${encodeURIComponent(String(aid))}/join`);
    // 参与失败（已参与/需实名/未开户）也算接口通
    C.record('C3.9', `POST /activities/{id}/join 参与活动 (id=${aid})`, j.code !== 40400,
      `code=${j.code} ${j.message || ''}`);
  } else {
    C.record('C3.9', 'POST /activities/{id}/join 参与活动', false, '未取到活动 id');
  }

  // ---- Banner ----
  await ro('C3.10', 'GET /content/banners Banner', 'GET', '/content/banners', { query: { position: 'home' } });
  await ro('C3.10b', 'GET /content/banners Banner(空 position)', 'GET', '/content/banners', { query: {} });

  // ---- 客服 ----
  await ro('C3.11', 'GET /support/faq FAQ', 'GET', '/support/faq', { query: { limit: 5 } });
  await ro('C3.12', 'GET /support/quick-questions 快捷问题', 'GET', '/support/quick-questions');
  const chat = await C.post('/support/chat', { question: '怎么开户' });
  C.record('C3.13', 'POST /support/chat 智能客服', chat.code === 0,
    `code=${chat.code} ${chat.message || ''} matched=${chat.data?.matched} answer=${String(chat.data?.answer ?? '').slice(0, 80)}`);

  // ---- 配置 ----
  await ro('C3.14', 'GET /config/fee-rates 费率表', 'GET', '/config/fee-rates', { query: { mkt: 'all' } });
  await ro('C3.15', 'GET /config/margin-rules 两融规则', 'GET', '/config/margin-rules');
  await ro('C3.16', 'GET /config/margin-targets 两融标的', 'GET', '/config/margin-targets', { query: { limit: 5 } });
  await ro('C3.17', 'GET /config/short-pool 融券池', 'GET', '/config/short-pool', { query: { limit: 5 } });

  // ---- 配售 ----
  const plc = await ro('C3.18', 'GET /config/placements 配售列表', 'GET', '/config/placements', { query: { limit: 5 } });
  const plcList = plc.data?.list ?? (Array.isArray(plc.data) ? plc.data : []);
  const pcode = plcList[0]?.code;
  if (pcode) {
    const sub = await C.post(`/config/placements/${encodeURIComponent(pcode)}/subscribe`, { shares: 1 });
    C.record('C3.19', `POST /config/placements/{code}/subscribe 认购 (code=${pcode})`, sub.code === 0 || sub.code === 40001,
      `code=${sub.code} ${sub.message || ''} ${JSON.stringify(sub.data ?? null).slice(0, 150)}`);
    const un = await C.post(`/config/placements/${encodeURIComponent(pcode)}/unsubscribe`);
    C.record('C3.20', `POST /config/placements/{code}/unsubscribe 退认 (code=${pcode})`, un.code === 0 || un.code === 40001,
      `code=${un.code} ${un.message || ''}`);
  } else {
    C.record('C3.19', 'POST /config/placements/{code}/subscribe 认购', false, '无可用配售标的');
  }
  await ro('C3.21', 'GET /config/placements/my 我的配售', 'GET', '/config/placements/my', {
    query: { status: 'all' },
  });

  // ---- IPO ----
  await ro('C3.22', 'GET /ipo/list IPO列表', 'GET', '/ipo/list', { query: { limit: 5 } });
  await ro('C3.23', 'GET /ipo/my 我的IPO', 'GET', '/ipo/my');

  // ---- 文档 / APP信息（后端只认 userAgreement / privacyPolicy / riskDisclosure）----
  for (const t of ['userAgreement', 'privacyPolicy', 'riskDisclosure']) {
    await ro(`C3.24.${t}`, `GET /config/docs/${t} 文档`, 'GET', `/config/docs/${t}`);
  }
  await ro('C3.24x', 'GET /config/docs/{非法type} 应 404', 'GET', '/config/docs/account', {},
    (r) => r.code === 40400);
  await ro('C3.25', 'GET /app/info APP信息', 'GET', '/app/info');
};
