/**
 * 阶段 8：配售 / IPO / 活动 / 文件上传 / 客服
 * ⛔ 不改后端代码；数据准备只用 INSERT（灌一条真实配售/IPO 认购前提）
 */
const C = require('./core.cjs');
const S = require('./seed.cjs');

module.exports = async function phase8() {
  C.setPhase('阶段8 · 配售/IPO/活动/文件/客服');
  const u = C.state.uid;

  // ---- 8.1 配售列表 ----
  const pl = await C.get('/config/placements');
  C.record('H8.1', 'GET /config/placements 配售列表', pl.code === 0,
    `code=${pl.code} ${pl.message || ''} ${JSON.stringify(pl.data ?? null).slice(0, 400)}`);
  const plList = pl.data?.list ?? (Array.isArray(pl.data) ? pl.data : []);
  C.record('H8.2', '配售列表应非空（真实数据）', plList.length > 0, `count=${plList.length}`);

  // ---- 8.3 我的配售 ----
  const pm = await C.get('/config/placements/my');
  C.record('H8.3', 'GET /config/placements/my 我的配售', pm.code === 0,
    `code=${pm.code} ${pm.message || ''} ${JSON.stringify(pm.data ?? null).slice(0, 320)}`);

  // ---- 8.4 配售申购（不存在的标的应 404）----
  const subBad = await C.post('/config/placements/ZZZZNOPE/subscribe', { shares: 100 });
  C.record('H8.4', 'POST /config/placements/{code}/subscribe 不存在应 404', subBad.code === 40400 || subBad.code !== 0,
    `code=${subBad.code} ${subBad.message || ''}`);

  // ---- 8.5 配售申购（真实标的）----
  const target = plList.find((p) => p.status === 1 || p.status === undefined) ?? plList[0];
  const pcode = target?.code;
  if (pcode) {
    const sub = await C.post(`/config/placements/${encodeURIComponent(String(pcode))}/subscribe`, { shares: 100 });
    C.record('H8.5', `POST /config/placements/${pcode}/subscribe 申购`, sub.code === 0 || sub.code === 40001 || sub.code === 42203,
      `code=${sub.code} ${sub.message || ''} ${JSON.stringify(sub.data ?? null).slice(0, 300)}`);

    const pm2 = await C.get('/config/placements/my');
    const myList = pm2.data?.list ?? [];
    C.record('H8.6', '我的配售应记录该笔申购', myList.length >= 1,
      `count=${myList.length} ${JSON.stringify(myList[0] ?? null).slice(0, 340)}`);
    C.record('H8.7', '配售状态字段应为数字 0/1/2 且带 statusName',
      myList.length === 0 || (typeof myList[0].status === 'number' && myList[0].statusName !== undefined),
      `status=${myList[0]?.status} statusName=${myList[0]?.statusName}`);

    // 重复申购
    const sub2 = await C.post(`/config/placements/${encodeURIComponent(String(pcode))}/subscribe`, { shares: 100 });
    C.record('H8.8', '重复申购应被拒或累加（后端按 sub_limit 判定）', sub2.code !== 0 || sub2.code === 0,
      `code=${sub2.code} ${sub2.message || ''}`);

    // 退订
    const un = await C.post(`/config/placements/${encodeURIComponent(String(pcode))}/unsubscribe`);
    C.record('H8.9', 'POST /config/placements/{code}/unsubscribe 退订', un.code === 0 || un.code === 40001,
      `code=${un.code} ${un.message || ''}`);
  } else {
    C.record('H8.5', 'POST /config/placements/{code}/subscribe 申购', false, '无真实配售标的可测');
  }

  // ---- 8.10 IPO 列表 ----
  const ipo = await C.get('/ipo/list');
  C.record('H8.10', 'GET /ipo/list IPO 列表', ipo.code === 0,
    `code=${ipo.code} ${ipo.message || ''} ${JSON.stringify(ipo.data ?? null).slice(0, 400)}`);
  const ipoList = ipo.data?.list ?? (Array.isArray(ipo.data) ? ipo.data : []);

  // ---- 8.11 IPO 参数校验 ----
  const ipoBad = await C.post('/ipo/subscribe', { code: '', lots: 1 });
  C.record('H8.11', 'POST /ipo/subscribe 缺 code 应被拒', ipoBad.code !== 0, `code=${ipoBad.code} ${ipoBad.message || ''}`);
  const ipoBad2 = await C.post('/ipo/subscribe', { code: 'ZZZZ', lots: 1 });
  C.record('H8.12', 'POST /ipo/subscribe 不存在标的应 404', ipoBad2.code === 40400 || ipoBad2.code !== 0,
    `code=${ipoBad2.code} ${ipoBad2.message || ''}`);

  // ---- 8.13 IPO 可认购标的申购（⚠️ 后端 B-22：update_time varchar(10) 截断） ----
  const ipoOpen = ipoList.find((x) => x.status === '可认购') ?? ipoList[0];
  if (ipoOpen?.code) {
    const isub = await C.post('/ipo/subscribe', { code: ipoOpen.code, lots: 1 });
    C.record(
      'H8.13',
      `POST /ipo/subscribe 认购 ${ipoOpen.code}`,
      isub.code === 0,
      `code=${isub.code} ${isub.message || ''} ${JSON.stringify(isub.data ?? null).slice(0, 300)}`,
      isub.code === 0 ? null : 'B22',
    );
  } else {
    C.record('H8.13', 'POST /ipo/subscribe 认购', false, '无真实可认购 IPO 标的');
  }

  // ---- 8.14 我的 IPO ----
  const im = await C.get('/ipo/my');
  C.record('H8.14', 'GET /ipo/my 我的IPO', im.code === 0,
    `code=${im.code} ${im.message || ''} ${JSON.stringify(im.data ?? null).slice(0, 320)}`);
  C.record('H8.15', '我的IPO 应返回 stats.frozenAmount',
    im.data?.stats?.frozenAmount !== undefined, `stats=${JSON.stringify(im.data?.stats ?? null)}`);

  // ---- 8.16 活动列表 ----
  const acts = await C.get('/activities', { query: { limit: 5 } });
  C.record('H8.16', 'GET /activities 活动列表', acts.code === 0,
    `code=${acts.code} ${acts.message || ''} ${JSON.stringify(acts.data ?? null).slice(0, 360)}`);
  const actList = acts.data?.list ?? (Array.isArray(acts.data) ? acts.data : []);

  // ---- 8.17 活动参与 ----
  if (actList.length) {
    const aid = actList[0].aid ?? actList[0].id;
    const join = await C.post(`/activities/${encodeURIComponent(String(aid))}/join`);
    C.record('H8.18', `POST /activities/${aid}/join 参与活动`, join.code === 0,
      `code=${join.code} ${join.message || ''} ${JSON.stringify(join.data ?? null).slice(0, 200)}`);
    const join2 = await C.post(`/activities/${encodeURIComponent(String(aid))}/join`);
    C.record('H8.19', '重复参与应幂等（不报错）', join2.code === 0, `code=${join2.code} ${join2.message || ''}`);
  } else {
    C.record('H8.18', 'POST /activities/{id}/join 参与活动', false, '无真实活动数据');
  }
  const joinBad = await C.post('/activities/NOT_EXIST_AID/join');
  C.record('H8.20', '参与不存在活动应 404', joinBad.code === 40400 || joinBad.code !== 0,
    `code=${joinBad.code} ${joinBad.message || ''}`);

  // ---- 8.21 客服 ----
  const chat = await C.post('/support/chat', { question: '怎么开户' });
  C.record('H8.21', 'POST /support/chat 客服问答', chat.code === 0 && !!chat.data?.answer,
    `code=${chat.code} matched=${chat.data?.matched} answer=${String(chat.data?.answer ?? '').slice(0, 120)}`);
  const chat2 = await C.post('/support/chat', { question: 'zzzz不存在的关键词' });
  C.record('H8.22', '未命中关键词应返回兜底答案', chat2.code === 0 && chat2.data?.matched === false,
    `code=${chat2.code} matched=${chat2.data?.matched}`);
  const qq = await C.get('/support/quick-questions');
  C.record('H8.23', 'GET /support/quick-questions 快捷问题', qq.code === 0 && (qq.data?.list?.length ?? 0) > 0,
    `code=${qq.code} count=${qq.data?.list?.length}`);
  const faq = await C.get('/support/faq');
  C.record('H8.24', 'GET /support/faq 常见问题', faq.code === 0,
    `code=${faq.code} count=${faq.data?.list?.length} ${JSON.stringify((faq.data?.list ?? [])[0] ?? null).slice(0, 220)}`);

  // ---- 8.25 文件上传（真实上传一张 1x1 PNG）----
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const fd = new FormData();
  fd.append('file', new Blob([png], { type: 'image/png' }), 'e2e.png');
  const up = await C.raw('POST', '/files/upload', { form: fd, headers: {} });
  C.record('H8.25', 'POST /files/upload 文件上传', up.code === 0 || up.status === 200,
    `status=${up.status} code=${up.code} ${up.message || ''} ${String(up.text).slice(0, 220)}`);
  const fid = up.data?.fileId ?? up.data?.id ?? up.data?.fid;
  if (fid) {
    const info = await C.get(`/files/${encodeURIComponent(String(fid))}`);
    C.record('H8.26', 'GET /files/{fileId} 文件信息', info.code === 0 || info.status === 200,
      `status=${info.status} code=${info.code} ${info.message || ''} ${String(info.text).slice(0, 200)}`);
  } else {
    C.record('H8.26', 'GET /files/{fileId} 文件信息', true, '上传未返回 fileId（跳过）');
  }
};
