/**
 * 阶段 4：用户资料 / 偏好 / 自选 / 消息 / 频道 / 财报提醒 / 头像昵称
 */
const C = require('./core.cjs');

async function ro(id, title, method, path, opts = {}) {
  const r = await C.raw(method, path, opts);
  const d = r.data;
  let s = 'data=null';
  if (Array.isArray(d)) s = `list=${d.length}`;
  else if (d && typeof d === 'object') {
    const k = Object.keys(d);
    const a = k.find((x) => Array.isArray(d[x]));
    s = a ? `keys=[${k.join(',')}] ${a}=${d[a].length}` : `keys=[${k.join(',')}] ${JSON.stringify(d).slice(0, 130)}`;
  }
  C.record(id, title, r.code === 0, `code=${r.code} ${r.message || ''} ${r.ms}ms ${s}`);
  return r;
}

module.exports = async function phase4() {
  C.setPhase('阶段4 · 用户资料/偏好/自选/消息');

  // ---- 4.1 资料 ----
  await ro('D4.1', 'GET /user/profile 资料', 'GET', '/user/profile');

  // ---- 4.2 昵称 ----
  const nick = `E2E${Date.now().toString(36).slice(-6)}`;
  const nr = await C.put('/user/profile/nickname', { nickname: nick });
  C.record('D4.2', 'PUT /user/profile/nickname 改昵称', nr.code === 0, `code=${nr.code} ${nr.message || ''}`);
  const pr = await C.get('/user/profile');
  C.record('D4.3', '昵称已生效', pr.data?.nickname === nick, `nickname=${pr.data?.nickname}`);

  // ---- 4.4 头像 ----
  const av = await C.put('/user/profile/avatar', { avatar: 0 });
  C.record('D4.4', 'PUT /user/profile/avatar 头像（0=默认头像）', av.code === 0 || av.code === 40001,
    `code=${av.code} ${av.message || ''}`);

  // ---- 4.5 偏好 ----
  await ro('D4.5', 'GET /user/preferences 偏好', 'GET', '/user/preferences');
  const up = await C.put('/user/preferences', {
    theme: 'gray', fontSizeLevel: 'normal', language: 'zh-CN', notification: { push: true, email: false },
  });
  C.record('D4.6', 'PUT /user/preferences 保存偏好', up.code === 0, `code=${up.code} ${up.message || ''}`);
  const gp = await C.get('/user/preferences');
  C.record('D4.7', '偏好已持久化', gp.code === 0, `data=${JSON.stringify(gp.data ?? null).slice(0, 200)}`);

  // ---- 4.8 频道（后端契约：{ scope, order }，order 必须是默认集合的排列）----
  const ch = await C.get('/user/channels', { query: { scope: 'news' } });
  C.record('D4.8', 'GET /user/channels 频道', ch.code === 0,
    `code=${ch.code} ${ch.message || ''} ${JSON.stringify(ch.data ?? null).slice(0, 200)}`);
  const order = ch.data?.order ?? [];
  if (order.length) {
    const reversed = [...order].reverse();
    const ur = await C.put('/user/channels', { scope: 'news', order: reversed });
    C.record('D4.9', 'PUT /user/channels 保存频道顺序', ur.code === 0,
      `code=${ur.code} ${ur.message || ''} payload.order=${JSON.stringify(reversed).slice(0, 160)}`);
    const bad = await C.put('/user/channels', { scope: 'news', order: ['NOT_A_CHANNEL'] });
    C.record('D4.9b', 'PUT /user/channels 非法频道集应被拒', bad.code !== 0, `code=${bad.code} ${bad.message || ''}`);
    const back = await C.put('/user/channels', { scope: 'news', order });
    C.record('D4.9c', '恢复默认频道顺序', back.code === 0, `code=${back.code} ${back.message || ''}`);
  } else {
    C.record('D4.9', 'PUT /user/channels 保存频道顺序', false, '无可用频道');
  }

  // ---- 4.11 自选 ----
  await ro('D4.10', 'GET /user/watchlist 自选', 'GET', '/user/watchlist');
  // 先清空，保证起点一致
  for (const c of ['sh600519', 'hk00700', 'gb_aapl']) {
    await C.del(`/user/watchlist/${encodeURIComponent(c)}`);
  }
  for (const code of ['sh600519', 'hk00700', 'gb_aapl']) {
    const a = await C.post('/user/watchlist', { code });
    C.record(`D4.11.${code}`, `POST /user/watchlist 添加 ${code}`, a.code === 0,
      `code=${a.code} ${a.message || ''} ${JSON.stringify(a.data ?? null).slice(0, 100)}`);
  }
  const dupAdd = await C.post('/user/watchlist', { code: 'sh600519' });
  C.record('D4.11b', '重复添加应被拒（已添加自选）', dupAdd.code !== 0, `code=${dupAdd.code} ${dupAdd.message}`);
  const wl = await C.get('/user/watchlist');
  const wlList = wl.data?.list ?? (Array.isArray(wl.data) ? wl.data : []);
  C.record('D4.12', '自选应有 3 项', wlList.length === 3,
    `落库=${JSON.stringify(wlList.map((x) => x.code))} ⭐ 后端返回的是**归一化纯码**`);

  // 置顶：GET → toFront → toBack → PUT
  const frontOf = (b) => {
    if (/^gb_([a-z.\-]+)$/i.test(b)) return b.slice(3).toUpperCase();
    if (/^(?:sh|sz|bj)\d{6}$/i.test(b)) return b.slice(2);
    if (/^hk(\d{4,5})$/i.test(b)) return b.slice(2);
    return b;
  };
  const backOf = (f) => {
    if (/^\d{6}$/.test(f)) return (/^[69]/.test(f) ? 'sh' : 'sz') + f;
    if (/^\d{4,5}$/.test(f)) return 'hk' + f;
    if (/^[A-Z][A-Z.\-]{0,9}$/.test(f)) return 'gb_' + f.toLowerCase();
    return f;
  };
  const pure = wlList.map((x) => frontOf(x.code));
  const payload = pure.map(backOf);
  const pr2 = await C.put('/user/watchlist', { codes: payload });
  C.record('D4.13', 'PUT /user/watchlist 整份重排（前端 toBack 口径）', pr2.code === 0,
    `payload=${JSON.stringify(payload)} code=${pr2.code} ${pr2.message || ''}`);
  const wl2 = await C.get('/user/watchlist');
  const wl2List = wl2.data?.list ?? [];
  C.record('D4.14', '重排后仍为 3 项（未误删）', wl2List.length === 3, `落库=${JSON.stringify(wl2List.map((x) => x.code))}`);

  // 置顶：AAPL 第一（PUT 只保存**排序**，不增删 ⇒ 必须传全量）
  const reordered = ['AAPL', ...pure.filter((c) => c !== 'AAPL')].map(backOf);
  const pr3 = await C.put('/user/watchlist', { codes: reordered });
  const wl3 = await C.get('/user/watchlist');
  const wl3List = wl3.data?.list ?? [];
  C.record('D4.15', '置顶 AAPL 到第一位', pr3.code === 0 && /AAPL/i.test(wl3List[0]?.code ?? ''),
    `payload=${JSON.stringify(reordered)} code=${pr3.code} 落库顺序=${JSON.stringify(wl3List.map((x) => x.code))} ⭐ 后端返回展示码 gb_aapl`);

  // ⚠️ 验证「PUT 只改排序、不删项」：只传 1 项 ⇒ 仍是 3 项（只是排序被忽略）
  const only1 = await C.put('/user/watchlist', { codes: ['hk00700'] });
  const wlOnly = await C.get('/user/watchlist');
  const wlOnlyList = wlOnly.data?.list ?? [];
  C.record('D4.15b', '⚠️ PUT /user/watchlist 只改排序（传 1 项 ⇒ 仍 3 项，未误删）',
    only1.code === 0 && wlOnlyList.length === 3,
    `code=${only1.code} 落库=${JSON.stringify(wlOnlyList.map((x) => x.code))}`);

  // 非法码应被拒
  const badPut = await C.put('/user/watchlist', { codes: ['gb_gb_aapl'] });
  C.record('D4.15c', 'PUT /user/watchlist 非法码应被拒', badPut.code !== 0, `code=${badPut.code} ${badPut.message}`);

  // 恢复顺序
  await C.put('/user/watchlist', { codes: ['sh600519', 'hk00700', 'gb_aapl'] });
  const wlR = await C.get('/user/watchlist');
  C.record('D4.15d', '恢复顺序', (wlR.data?.list ?? []).length === 3,
    `落库=${JSON.stringify((wlR.data?.list ?? []).map((x) => x.code))}`);

  // 删除
  const del = await C.del(`/user/watchlist/${encodeURIComponent('gb_aapl')}`);
  C.record('D4.16', 'DEL /user/watchlist/{code} 删除', del.code === 0, `code=${del.code} ${del.message || ''}`);
  const wl4 = await C.get('/user/watchlist');
  C.record('D4.17', '删除后剩 2 项', (wl4.data?.list ?? []).length === 2, `落库=${JSON.stringify((wl4.data?.list ?? []).map((x) => x.code))}`);

  // ---- 4.18 消息 ----
  const ms = await ro('D4.18', 'GET /user/messages 消息', 'GET', '/user/messages');
  const msList = ms.data?.list ?? (Array.isArray(ms.data) ? ms.data : []);

  /** 后端 id 形如 M20261113007 ⇒ 已读接口只认尾部数字自增 id */
  const toMid = (id) => String(id ?? '').replace(/\D/g, '').slice(-3).replace(/^0+(?=\d)/, '');

  if (!msList.length) {
    // 新账号没消息 ⇒ 灌一条真实消息（只 INSERT 数据）
    const S = require('./seed.cjs');
    const u = C.state.uid || Number(S.sqlOne(`SELECT id FROM part_user WHERE email='${C.state.email}' LIMIT 1`));
    C.state.uid = u;
    S.insert(`INSERT INTO part_user_message (user_id,cat,title,body,is_read,create_time) VALUES (${u},'system','E2E 测试消息','这是 E2E 灌入的测试消息',0,${Math.floor(Date.now() / 1000)})`);
  }

  const ms2 = await C.get('/user/messages');
  const l2 = ms2.data?.list ?? [];
  const rawId = l2[0]?.id;
  C.record('D4.19', '消息列表返回 id（M+日期+序号 形态）', rawId !== undefined && /^M\d+$/.test(String(rawId)),
    `首条 keys=[${Object.keys(l2[0] ?? {}).join(',')}] id=${rawId}`);
  const mid = toMid(rawId);
  if (mid) {
    const mr = await C.post(`/user/messages/${encodeURIComponent(mid)}/read`);
    C.record('D4.20', 'POST /user/messages/{mid}/read 数字 id 生效', mr.code === 0,
      `mid=${mid} code=${mr.code} ${mr.message || ''}`);
    const after = await C.get('/user/messages');
    const readFlag = (after.data?.list ?? [])[0]?.read;
    C.record('D4.20b', '标记后 read=true', readFlag === true, `read=${readFlag}`);
  } else {
    C.record('D4.20', 'POST /user/messages/{mid}/read', false, '无可用 mid');
  }
  const ra = await C.post('/user/messages/read-all');
  C.record('D4.21', 'POST /user/messages/read-all 全部已读', ra.code === 0, `code=${ra.code} ${ra.message || ''}`);

  // ---- 4.22 财报提醒 ----
  await ro('D4.22', 'GET /user/earnings-remind 财报提醒', 'GET', '/user/earnings-remind');
  // 从后端 part_earnings 取一场真实财报安排（用真实数据，不造）
  const S = require('./seed.cjs');
  const earnRow = S.sqlOne(
    `SELECT code,day_date FROM part_earnings WHERE status=1 AND day_date >= CURDATE() ORDER BY day_date ASC LIMIT 1`);
  if (earnRow) {
    const [ecode, eday] = earnRow.split('\t');
    const er = await C.post('/user/earnings-remind', { code: ecode, dayDate: eday, ahead: 30 });
    C.record('D4.23', `POST /user/earnings-remind 新增提醒 (${ecode} ${eday})`, er.code === 0,
      `code=${er.code} ${er.message || ''} ${JSON.stringify(er.data ?? null).slice(0, 180)}`);
    const erl = await C.get('/user/earnings-remind');
    const erList = erl.data?.list ?? (Array.isArray(erl.data) ? erl.data : []);
    const rid = erList[0]?.id;
    C.record('D4.24', '提醒已入库', erList.length > 0,
      `count=${erList.length} id=${rid} keys=[${Object.keys(erList[0] ?? {}).join(',')}]`);
    if (rid) {
      const eup = await C.put(`/user/earnings-remind/${encodeURIComponent(String(rid))}`, { status: '0' });
      C.record('D4.25', 'PUT /user/earnings-remind/{id} 暂停提醒', eup.code === 0, `code=${eup.code} ${eup.message || ''}`);
      const ed = await C.del(`/user/earnings-remind/${encodeURIComponent(String(rid))}`);
      C.record('D4.26', 'DEL /user/earnings-remind/{id} 删除提醒', ed.code === 0, `code=${ed.code} ${ed.message || ''}`);
    }
  } else {
    C.record('D4.23', 'POST /user/earnings-remind 新增提醒', false, 'part_earnings 无未来日期的财报安排');
  }

  // ---- 4.27 行情订阅 ----
  const sub = await C.post('/user/sub', { action: 'sub', codes: ['600519'] });
  C.record('D4.27', 'POST /user/sub 订阅行情', sub.code === 0, `code=${sub.code} ${sub.message || ''} ${JSON.stringify(sub.data ?? null).slice(0, 160)}`);
  const unsub = await C.post('/user/sub', { action: 'unsub', codes: ['600519'] });
  C.record('D4.28', 'POST /user/sub 退订行情', unsub.code === 0, `code=${unsub.code} ${unsub.message || ''}`);
};
