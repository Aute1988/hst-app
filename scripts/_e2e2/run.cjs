const C = require('./core.cjs');
const S = require('./session.cjs');
const p1 = require('./p1-auth.cjs');
const p2 = require('./p2-market.cjs');
const p3 = require('./p3-content.cjs');
const p4 = require('./p4-user.cjs');
const p5 = require('./p5-account.cjs');
const p6 = require('./p6-fund.cjs');
const p7 = require('./p7-trade.cjs');
const p8 = require('./p8-placement.cjs');
const p9 = require('./p9-margin.cjs');
const p10 = require('./p10-socket.cjs');
const fs = require('fs');
const path = require('path');

const PHASES = { 1: p1, 2: p2, 3: p3, 4: p4, 5: p5, 6: p6, 7: p7, 8: p8, 9: p9, 10: p10 };

(async () => {
  const want = process.argv[2] ? process.argv[2].split(',').map(Number) : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const list = want.sort((a, b) => a - b);
  try {
    for (const n of list) {
      const fn = PHASES[n];
      if (!fn) { console.log(`跳过未知阶段 ${n}`); continue; }
      // 阶段1 自己会注册+登录；其它阶段先保证有会话
      if (n !== 1) await S.ensure();
      await fn();
    }
  } catch (e) {
    console.log('  💥 异常:', e.message);
    C.record('E2E.99', '整体执行', false, String(e.stack).slice(0, 1200));
  }
  const s = C.summary();
  const out = path.join(__dirname, `result-${Date.now()}.json`);
  fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), email: C.state.email, uid: C.state.uid, summary: s, results: C.results }, null, 2));
  console.log('\n结果文件:', out);
  console.log('测试账号:', C.state.email, 'uid=', C.state.uid);
})();
