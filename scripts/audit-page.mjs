/**
 * 页面级 1:1 审计 —— 原型运行期 DOM ↔ RN Web 实际渲染 DOM。
 *
 * 比对两个维度：
 *  1. **文本单元**：以「文本节点的实际渲染矩形」为单位（Range.getClientRects），
 *     不受 DOM 包装层级差异影响 —— 原型 `.nav` 直接持有文本、RN 用 `<Text>`，
 *     结构不同但渲染结果相同，用矩形比对才公平。
 *  2. **视觉盒**：有背景 / 描边 / 阴影的元素（卡片、药丸、按钮），
 *     按几何位置排序后比对，能抓出「卡片多一个少一个 / 顺序错」。
 *
 * 用法:
 *   node scripts/audit-page.mjs <原型Fn名> <RN路由名> [主题] [RN URL]
 *   例: node scripts/audit-page.mjs 新股IPO Ipo white
 *
 * 前置：RN Web 已启动（`npx expo start --web --port 8081`）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FN = process.argv[2];
const ROUTE = process.argv[3];
const THEME = process.argv[4] ?? 'white';
const RN_URL = process.argv[5] ?? 'http://localhost:8081';
/**
 * 可选：在抽取 DOM 前执行的额外 JS（用于切换分段 / 展开折叠）。
 * 例：`node scripts/audit-page.mjs 资金转换 Convert white "" "seg[2].click()"`
 */
const PROTO_JS = process.argv[6] ?? process.env.PROTO_JS ?? '';
const RN_JS = process.argv[7] ?? process.env.RN_JS ?? '';
/**
 * ⚠️ 可选：**在 `F[fn]()` 调用之前**执行的修复脚本（`PROTO_PRE_JS_FILE`）。
 *
 * 用途：原型 `index.html` 里存在**同名函数重复定义**，后者覆盖前者。
 *   典型：`acRender` 被定义两次（活动版 + 资产账户版），
 *   导致 `F.活动()` 实际渲染出**资产账户（银行卡）**内容 —— 原地型自身缺陷。
 *   用本钩子在调用前把正确版本重新赋值，即可还原真实设计意图。
 */
const PROTO_PRE_JS = (() => {
  const f = process.env.PROTO_PRE_JS_FILE;
  if (!f) return '';
  try {
    return fs.readFileSync(path.resolve(ROOT, f), 'utf8');
  } catch (e) {
    console.error('⚠️ 读取 PROTO_PRE_JS_FILE 失败:', e.message);
    return '';
  }
})();

/**
 * 主 Tab 页（市场 / 自选 / 交易 / 动态 / 我的）没有 `F.xxx` 函数，
 * 而是通过 `switchTab(tab)` 切换 `.page` section。
 *
 * 用法：`node scripts/audit-page.mjs --tab market Tabs white`
 *   第一个参数为 `--tab` 时，第二个参数是 tab key。
 */
const IS_TAB = FN === '--tab';
/**
 * 独立金标页模式 —— `组件/功能页/*.html`
 *
 * ⚠️ 为什么要这个模式：
 *   `index.html` 里存在**同名函数重复定义**，后者覆盖前者。
 *   典型：`acRender` 被定义两次（活动版 + 资产账户版），
 *   导致 `F.活动()` 实际渲染出**资产账户（银行卡）**的内容 —— 原地型自身缺陷。
 *   此时应以**独立金标页** `组件/功能页/67_活动中心.html` 为准。
 *
 * 用法：`PROTO_PAGE=67_活动中心.html node scripts/audit-page.mjs --page Activities white`
 */
const IS_PAGE = FN === '--page';
const PAGE_FILE = process.env.PROTO_PAGE ?? '';
const TAB_KEY = IS_TAB ? ROUTE : null;
const REAL_FN = IS_TAB || IS_PAGE ? null : FN;
const REAL_ROUTE = IS_TAB ? 'Tabs' : ROUTE;

if (!FN || !ROUTE) {
  console.error(
    '用法: node scripts/audit-page.mjs <原型Fn名> <RN路由名> [主题] [RN URL]\n' +
      '      node scripts/audit-page.mjs --tab <market|watch|open|news|me> Tabs [主题] [RN URL]\n' +
      '      PROTO_PAGE=<金标页文件名> node scripts/audit-page.mjs --page <RN路由名> [主题] [RN URL]',
  );
  process.exit(1);
}
if (IS_PAGE && !PAGE_FILE) {
  console.error('⚠️ --page 模式必须设置环境变量 PROTO_PAGE=<组件/功能页 下的文件名>');
  process.exit(1);
}

const chrome =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/* ------------------------------------------------------------------ *
 * 浏览器会话
 * ------------------------------------------------------------------ */
async function launch(port) {
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 2500));
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const { default: WS } = await import('ws');
  const ws = new WS(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  function send(method, params = {}) {
    const msgId = ++id;
    ws.send(JSON.stringify({ id: msgId, method, params }));
    return new Promise((resolve) => pending.set(msgId, resolve));
  }
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  await new Promise((r) => ws.on('open', r));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.result?.exceptionDetails) {
      return {
        __err:
          res.result.exceptionDetails.exception?.description ||
          res.result.exceptionDetails.text ||
          'unknown',
      };
    }
    return res.result?.result?.value;
  }
  return { proc, ws, send, evaluate };
}

/* ------------------------------------------------------------------ *
 * DOM 抽取 —— 文本单元（按渲染矩形）+ 视觉盒（按几何位置）
 * ------------------------------------------------------------------ */
const EXTRACT = `
(() => {
  const SKIP = new Set(['SCRIPT','STYLE','LINK','META','TITLE','HEAD','NOSCRIPT']);
  const root = (() => { __ROOTFN__ })();  if (!root) return JSON.stringify({ err: 'no root' });
  const rootRect = root.getBoundingClientRect();

  const texts = [];
  const boxes = [];

  /**
   * 伪元素（::before / ::after）—— 原型大量用它们做装饰：
   *   .msg.new:before 未读红点、.fhero .abar i:first-child、.sec-h b:before 竖条…
   * RN 里没有伪元素，只能用真实 View 还原 →
   * 若不纳入比对，这些「原型有、RN 无」的装饰会被误报为缺失盒。
   */
  /**
   * 伪元素的**文字内容** —— 原型用伪元素承载可见文字：
   *   ".faq .q2:after{content:'+'}" / ".faq .q2.open:after{content:'−'}"
   *   ".menu div:after{content:'›'}"
   *
   * ⚠️ getComputedStyle(el,'::after').content 返回**带引号**的字符串（如 '"+"'），
   *    需去引号 + 反转义。
   * ⚠️ 伪元素**不参与** getBoundingClientRect() / Range.getClientRects()，
   *    故审计此前完全看不见它们 → RN 侧多出的 '+'/'−' 一直查不出根因。
   */
  const pseudoText = (el) => {
    const out = [];
    for (const pe of ['::before', '::after']) {
      const cs = getComputedStyle(el, pe);
      if (!cs) continue;
      let raw = cs.content;
      if (!raw || raw === 'none' || raw === 'normal') continue;
      if (raw.length >= 2 && raw[0] === '"' && raw[raw.length - 1] === '"') {
        raw = raw.slice(1, -1);
      }
      if (!raw || !raw.trim()) continue;
      out.push({ pe, text: raw, cs });
    }
    return out;
  };

  /**
   * 伪元素（::before / ::after）—— 原型大量用它们做装饰：
   * .msg.new:before 未读红点、.fhero .abar i:first-child、.sec-h b:before 竖条…
   * RN 里没有伪元素，只能用真实 View 还原 →
   * 若不纳入比对，这些「原型有、RN 无」的装饰会被误报为缺失盒。
   */
  const pseudoBoxes = (el) => {
    const out = [];
    for (const pe of ['::before', '::after']) {
      const cs = getComputedStyle(el, pe);
      if (!cs) continue;
      if (cs.content === 'none' || cs.content === 'normal') continue;
      const bg = cs.backgroundColor;      const bw = [cs.borderTopWidth, cs.borderBottomWidth, cs.borderLeftWidth, cs.borderRightWidth];
      const hasBorder = bw.some((w) => parseFloat(w) > 0);
      const hasBg = bg && bg !== 'rgba(0, 0, 0, 0)';
      if (!hasBg && !hasBorder) continue;
      /* 只处理绝对定位的伪元素（参与正常流的无法可靠还原） */
      if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      const w = parseFloat(cs.width);
      const h = parseFloat(cs.height);
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) continue;
      /* 绝对定位相对 padding box → 原点 = border box 左上 + border-width */
      const elcs = getComputedStyle(el);
      const bLeft = parseFloat(elcs.borderLeftWidth) || 0;
      const bTop = parseFloat(elcs.borderTopWidth) || 0;
      let left = parseFloat(cs.left);
      let top = parseFloat(cs.top);
      if (!Number.isFinite(left)) left = 0;
      if (!Number.isFinite(top)) top = 0;
      /* 百分比圆角（50%）→ 换算成像素，与 RN 的 borderRadius:3 对齐 */
      let rad = cs.borderRadius;
      if (rad && rad.includes('%')) {
        const base = Math.min(w, h);
        rad = (parseFloat(rad) / 100) * base + 'px';
      }
      out.push({
        x: +(r.x - rootRect.x + bLeft + left).toFixed(1),
        y: +(r.y - rootRect.y + bTop + top).toFixed(1),
        w: +w.toFixed(1),
        h: +h.toFixed(1),
        rad,
        bg,
        border: hasBorder ? cs.border : 'none',
        shadow: cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow : 'none',
      });
    }
    return out;
  };

  const walk = (el) => {
    if (!el) return;
    for (const c of el.children) {
      if (SKIP.has(c.tagName)) continue;
      const cs = getComputedStyle(c);

      /**
       * ⚠️ **跳过不可见元素**（display:none 或零面积）。
       *
       * 原型用 style="display:none" 隐藏分支（如 #dpNetBox 充值网络），
       * 这些节点虽然存在于 DOM，但**不渲染** —— 审计时必须忽略，
       * 否则会误报「RN 缺少 充值网络 / TRC20 / ERC20」。
       */
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const cRect = c.getBoundingClientRect();
      if (!(cRect.width > 0 && cRect.height > 0)) continue;

      /* --- 视觉盒：有背景 / 描边 / 阴影的容器 --- */
      const hasBg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
      const bw = [cs.borderTopWidth, cs.borderBottomWidth, cs.borderLeftWidth, cs.borderRightWidth];
      const hasBorder = bw.some((w) => parseFloat(w) > 0);
      const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
      if (hasBg || hasBorder || hasShadow) {
        const r = c.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && Number.isFinite(r.x) && Number.isFinite(r.y)) {
          /**
           * ⚠️ 归一化边框：原型 CSS 无 border 时 computed 是 "0px none color"，
           *    RNW 是 "0px solid rgb(0,0,0)" —— 两者视觉完全相同（宽度为 0），
           *    但字符串不同 → 归一化成 "none"，避免误报。
           */
          const border = hasBorder
            ? cs.border
            : 'none';
          boxes.push({
            x: +(r.x - rootRect.x).toFixed(1),
            y: +(r.y - rootRect.y).toFixed(1),
            w: +r.width.toFixed(1),
            h: +r.height.toFixed(1),
            rad: cs.borderRadius,
            bg: cs.backgroundColor,
            border,
            shadow: cs.boxShadow,
          });
        }
      }

      /* --- 视觉盒：伪元素装饰 --- */
      for (const pb of pseudoBoxes(c)) boxes.push(pb);

      /* --- 文本单元：伪元素文字（原型 .faq .q2:after{content:"+"} 等） --- */
      for (const pt of pseudoText(c)) {
        const cs2 = pt.cs;
        const parentRect = c.getBoundingClientRect();
        const pcs = getComputedStyle(c);
        const pLeft = parseFloat(pcs.borderLeftWidth) || 0;
        const pRight = parseFloat(pcs.borderRightWidth) || 0;
        const pTop = parseFloat(pcs.borderTopWidth) || 0;
        const pBottom = parseFloat(pcs.borderBottomWidth) || 0;
        const pl = parseFloat(pcs.paddingLeft) || 0;
        const pr = parseFloat(pcs.paddingRight) || 0;
        const ptp = parseFloat(pcs.paddingTop) || 0;
        const pb2 = parseFloat(pcs.paddingBottom) || 0;
        /**
         * ⚠️ 伪元素矩形不可直接取（不在 DOM 树里）→ 只能**推算**：
         *   - position:absolute → 由 left/top + 父 padding box 推算
         *   - 参与正常流（display:block + 父为 flex 且 justify-content:space-between）
         *     → 落在父 content box 的最右侧（水平）/ 顶部（垂直）
         */
        let x;
        let y;
        const w = parseFloat(cs2.width);
        const h = parseFloat(cs2.height);
        if (cs2.position === 'absolute' || cs2.position === 'fixed') {
          let left = parseFloat(cs2.left);
          let top = parseFloat(cs2.top);
          if (!Number.isFinite(left)) left = 0;
          if (!Number.isFinite(top)) top = 0;
          x = parentRect.x + pLeft + left;
          y = parentRect.y + pTop + top;
        } else {
          /* 正常流：父 content box 右边界对齐（space-between） */
          const contentRight = parentRect.x + pLeft + (parentRect.width - pLeft - pr - pRight);
          const contentTop = parentRect.y + pTop + ptp;
          const contentLeft = parentRect.x + pLeft;
          const contentBottom = parentRect.y + parentRect.height - pb2 - pBottom;
          if (Number.isFinite(w)) {
            x = contentRight - w;
          } else {
            /* 宽度未知 → 用文字实际测量宽度（见下方 probe） */
            x = contentRight;
          }
          y = contentTop;
          /* 文字矩形高度用行盒高度近似 */
          const fs = parseFloat(cs2.fontSize) || parseFloat(pcs.fontSize) || 13.5;
          if (!Number.isFinite(h) || h <= 0) h = Math.round(fs * 1.5);
          if (y + h > contentBottom) y = contentBottom - h;
          void contentLeft;
        }
        texts.push({
          text: pt.text,
          raw: pt.text,
          x: +(x - rootRect.x).toFixed(1),
          y: +(y - rootRect.y).toFixed(1),
          w: +(Number.isFinite(w) ? w : 0).toFixed(1),
          h: +(Number.isFinite(h) ? h : 0).toFixed(1),
          fs: cs2.fontSize,
          fw: cs2.fontWeight,
          color: cs2.color,
          ls: cs2.letterSpacing,
          lh: cs2.lineHeight,
          ta: 'start',
          op: cs2.opacity,
          tt: 'none',
          pseudo: pt.pe,
        });
      }

      /* --- 文本单元：直接文本节点，用 Range 取真实渲染矩形 --- */
      const ownNodes = [...c.childNodes].filter(n => n.nodeType === 3);
      /**
       * ⚠️ 必须用 '' 拼接而非 ' '。
       *    RNW 的 Text 组件把 '{'+'}'、'{'4.89'}'、'%' 渲染成**多个** DOM 文本节点，
       *    但浏览器渲染时它们之间没有空格 —— 用 ' ' 拼接会凭空造出
       *    "+4.89 %" 这种假差异。
       *
       * ⚠️ 换行符（\n）要**删除**而不是换成空格 ——
       *    原型用 br 标签换行（不产生空白文本节点），
       *    RN 用 '\n' 换行 → 若把 \n 折叠成空格，两侧文本就不相等了。
       */
      const ownText = ownNodes
        .map(n => n.textContent)
        .join('')
        .split(String.fromCharCode(10))
        .join('')
        .split(String.fromCharCode(13))
        .join('')
        .replace(/\\s+/g, ' ')
        .trim();
      /**
       * ⚠️ **时间戳归一化** —— 原型与 RN 各自在页面加载时用 Date.now() 计算时间，
       *    两侧相差 1~2 秒 → 格式化到分钟后仍可能差 1 分钟（18:32 vs 18:33）。
       *    这是运行时刻差，不是实现差异，故统一归一化成 TIME 再比对。
       *
       *    两种形态都要覆盖：
       *    1. "10/28 16:32:04" —— 日期 + 时:分:秒（资金明细 / 费用明细的成交记录）
       *    2. "16:32:04"       —— 裸的时:分:秒（成交记录副标题里的时间部分）
       */
      const normText = ownText
        .replace(/\\d{1,2}\\/\\d{1,2}\\s+\\d{1,2}:\\d{2}:\\d{2}/g, 'TIME')
        .replace(/\\d{1,2}\\/\\d{1,2}\\s+\\d{1,2}:\\d{2}/g, 'TIME')
        .replace(/\\d{1,2}:\\d{2}:\\d{2}/g, 'TIME');
      if (ownText) {
        /**
         * ⚠️ 只对**纯文本节点**取矩形。
         * 若对整个元素 selectNodeContents()，会把子元素的文字也包进来
         * （如 .frow3 的 div > small「可认购」+ 文本「3」→ 矩形宽度是整格宽），
         * 导致与 RN 的 Text 组件无法对齐。
         *
         * ⚠️ 某些文本节点（如 display:none 容器里的）取不到矩形 → 必须容错。
         */
        let r = null;
        for (const n of ownNodes) {
          if (!n.textContent.trim()) continue;
          let rect = null;
          try {
            const range = document.createRange();
            /**
             * ⚠️ **必须裁掉首尾空白**。
             *
             * 原型的 b 元素文本节点是 "小米集团-W "（含**尾部空格**）
             * → Range 矩形宽度含空格（76.7px）。
             * RN 侧 {rec.name}{' '} 会渲染成**两个**文本节点，
             * 纯空格节点因 textContent.trim() 为空被跳过 → 宽度只有 73.5px。
             *
             * 两者视觉完全相同（空格不可见），但宽度差 3.2px → 误报为位置差异。
             * 故这里把 Range 收缩到「首尾非空白字符」再量。
             */
            const raw = n.textContent;
            const lead = raw.length - raw.replace(/^\\s+/, '').length;
            const tail = raw.length - raw.replace(/\\s+$/, '').length;
            range.setStart(n, lead);
            range.setEnd(n, Math.max(lead, raw.length - tail));
            const rects = [...range.getClientRects()].filter(
              (x) => x.width > 0 && x.height > 0 && Number.isFinite(x.x),
            );
            /**
             * ⚠️ **必须合并所有行矩形**，不能只取第一行 ——
             *    原型 br 标签换行 → 拆成**多个文本节点**（逐节点取并集 → 高度正确）；
             *    RN 的换行符 → **单个文本节点内多行**（只取 rects[0] → 高度少一半）。
             *    两侧都取「整段并集」才能 1:1 对齐。
             */
            if (rects.length) {
              const x0 = Math.min(...rects.map((x) => x.x));
              const y0 = Math.min(...rects.map((x) => x.y));
              const x1 = Math.max(...rects.map((x) => x.x + x.width));
              const y1 = Math.max(...rects.map((x) => x.y + x.height));
              rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
            }
          } catch (e) {
            /* 忽略 */
          }
          if (!rect) continue;
          const rx = rect.x;
          const ry = rect.y;
          const rw = rect.width;
          const rh = rect.height;
          if (![rx, ry, rw, rh].every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
          r = r
            ? {
                x: Math.min(r.x, rx),
                y: Math.min(r.y, ry),
                w: Math.max(r.x + r.w, rx + rw) - Math.min(r.x, rx),
                h: Math.max(r.y + r.h, ry + rh) - Math.min(r.y, ry),
              }
            : { x: rx, y: ry, w: rw, h: rh };
        }
        if (!r) {
          const bb = c.getBoundingClientRect();
          r = {
            x: Number.isFinite(bb.x) ? bb.x : 0,
            y: Number.isFinite(bb.y) ? bb.y : 0,
            w: Number.isFinite(bb.width) ? bb.width : 0,
            h: Number.isFinite(bb.height) ? bb.height : 0,
          };
        }
        texts.push({
          text: normText,
          raw: ownText,
          x: +(r.x - rootRect.x).toFixed(1),
          y: +(r.y - rootRect.y).toFixed(1),
          w: +r.w.toFixed(1),
          h: +r.h.toFixed(1),
          fs: cs.fontSize,
          fw: cs.fontWeight,
          color: cs.color,
          ls: cs.letterSpacing,
          lh: cs.lineHeight,
          ta: cs.textAlign,
          op: cs.opacity,
          tt: cs.textTransform,
        });
      }
      walk(c);
    }
  };
  walk(root);

  /* 视觉盒按几何位置排序（y 优先，同排按 x） */
  boxes.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
  texts.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));

  return JSON.stringify({ texts, boxes });
})()`;

/* ------------------------------------------------------------------ *
 * 1. 原型运行期
 * ------------------------------------------------------------------ */

/**
 * ⚠️ 冻结原型行情 —— 必须把价格**复位**到基准值。
 *
 * 原型 `index.html` 在脚本末尾就 `setInterval(tick,1500)`，
 * 而本脚本要等页面加载完（~2200ms）才注入 `REFRESH=false` ——
 * 此时价格已被 `Math.random()` 改写过 1~2 次。
 *
 * ⚠️ **基线源必须与 RN 侧完全一致**：
 *   RN 侧 `src/data/quotes.ts` 的 `p` 用的是**金标页快照价**
 *   （见 `scripts/quote-baseline.json` 的生成逻辑）。
 *   若这里用 `index.html` 源码里的 `q()` 基线价（例：300750 → 388.60）
 *   复位原型，两边就会差 0.01，导致所有含行情的页面文本比对全红。
 *   故优先读 `scripts/quote-baseline.json`，缺失才回退解析 `index.html`。
 */
const PROTO_BASE_PRICES = (() => {
  const map = {};
  /* 1. 权威基线表（金标快照价）—— 与 RN 侧 `src/data/quotes.ts` 同源 */
  try {
    const base = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'scripts/quote-baseline.json'), 'utf8'),
    );
    for (const [code, v] of Object.entries(base)) {
      if (typeof v.p === 'number') map[code] = v.p;
    }
  } catch {
    /* 缺基线表 → 回退 */
  }
  /* 2. 回退：解析 `index.html` 源码里的 `q(...)` 注册语句 */
  if (Object.keys(map).length === 0) {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const re = /q\('([^']+)','[^']*',([-\d.]+),[-\d.]+,'(?:CN|HK|US)'/g;
    let m;
    while ((m = re.exec(html))) map[m[1]] = Number(m[2]);
  }
  return map;
})();

const p = await launch(9350);
if (IS_PAGE) {
  /**
   * 独立金标页 —— 直接导航到 `组件/功能页/<file>.html`
   *
   * 该页面自带静态 DOM（无 `F.xxx` / `push()`），
   * 内容区 = `.g-phone .scroll.fbody`（顶部 `.nav` 标题栏与 RN 侧同样不含）。
   */
  await p.send('Page.navigate', {
    url: `file:///${ROOT.replace(/\\/g, '/')}/${encodeURI('组件/功能页/' + PAGE_FILE)}`,  });
  await new Promise((r) => setTimeout(r, 1500));
  await p.evaluate(`(() => {
    const app = document.getElementById('app');
    if (app) app.dataset.theme = ${JSON.stringify(THEME)};
    document.documentElement.style.setProperty('--z', '1');
    /**
     * ⚠️ **恢复真实原型的滚动容器语义**。
     *
     * 金标页「组件/功能页/*.html」内嵌了一段「组件库展示覆盖」样式：
     *   ".g-phone .scroll{ overflow:visible!important }"
     * 目的是让 showcase 页面一次性铺开全部内容（不出现滚动条）。
     *
     * 但这会**破坏 CSS margin 折叠**：
     *   - overflow:visible → 子元素的 margin-top 会与父容器折叠（跑到容器外）；
     *   - 真实原型 fpage() 的容器是 ".scroll.fbody{ overflow-y:auto }"
     *     → margin-top **不折叠**，留在容器内。
     *
     * 实测（67_活动中心.html）：
     *   showcase 覆盖下 → 首张卡相对内容区 y=0，标题文字 y=19.5
     *   恢复 overflow-y:auto 后 → 首张卡 y=**10**，标题文字 y=**29.5**（与 RN 一致）
     *
     * 故这里强制恢复 "overflow-y:auto; overflow-x:hidden"（与 components.css L44 一致），
     * 让金标页的几何与真实原型、与 RN 侧三方对齐。
     */
    const sc = document.querySelector('.g-phone .scroll.fbody');
    if (sc) {
      sc.style.setProperty('overflow-y', 'auto', 'important');
      sc.style.setProperty('overflow-x', 'hidden', 'important');
    }
    return 'ok';
   })()`);
  if (PROTO_JS) {
    await p.evaluate(`(() => { try { ${PROTO_JS} } catch (e) {} return 'ok'; })()`);
    await new Promise((r) => setTimeout(r, 500));
  }
} else {
  await p.send('Page.navigate', {
    url: `file:///${ROOT.replace(/\\/g, '/')}/index.html`,
  });
  await new Promise((r) => setTimeout(r, 2200));
const setupRes = await p.evaluate(`(() => {
  const app = document.getElementById('app');
  app.dataset.theme = ${JSON.stringify(THEME)};
  /**
   * ⚠️ 归一化缩放：原型用 :root{--z:.86} + #app{zoom:var(--z)} 做手机框缩放，
   *    导致 getBoundingClientRect 返回的是**缩放后**的尺寸（比 RN 大 1/.86 ≈ 1.163 倍），
   *    无法直接和 RN Web（zoom=1）比对。
   *    故把 --z 强制为 1，使两边在同一坐标系下渲染。
   */
  document.documentElement.style.setProperty('--z', '1');
  /**
   * ⚠️ 冻结行情跳动：原型 tick() 用 Math.random() 改价，
   *    RN 侧同样随机 → 两边价格必然不同，无法做文本比对。
   *    这里把原型侧的 REFRESH 关掉，并**复位**已被改动过的价格。
   */
  try {
    REFRESH = false;
    const BASE = ${JSON.stringify(PROTO_BASE_PRICES)};
    Object.keys(BASE).forEach(function (k) {
      if (Q[k]) { Q[k].p = BASE[k]; }
    });
    try { renderAll(); } catch (e2) {}
  } catch (e) {}
  /**
   * 登录 / 开户状态 —— 很多功能页走 needLogin() / needAcct()，
   * 未登录会被拦成登录弹层，导致审计比对的是错误的 DOM。
   */
  try {
    localStorage.setItem('hst_logged', '1');
    localStorage.setItem('hst_opened', '1');
    localStorage.setItem('hst_phone', '13800138000');
    S.logged = true;
    S.opened = true;
    S.phone = '13800138000';
  } catch (e) {}
  try {
    ${PROTO_PRE_JS ? `${PROTO_PRE_JS}\n` : ''}
    ${IS_TAB
      ? `switchTab('${TAB_KEY}');`
      : `F[${JSON.stringify(REAL_FN)}]();`}
    ${PROTO_JS ? `try { ${PROTO_JS} } catch (e3) {}` : ''}
  } catch(e) { return 'ERR:'+e.message; }
  return 'ok';
})()`);
/** push() 之后需等一帧，DOM 才稳定 */
await new Promise((r) => setTimeout(r, 600));
if (PROTO_JS) {
  const r1 = await p.evaluate(`(() => { try { ${PROTO_JS} } catch (e) { return 'ERR:' + e.message; } return 'ok'; })()`);
  if (process.env.AUDIT_DEBUG) console.error('--- protoJS:', r1);
  await new Promise((r) => setTimeout(r, 600));
}
if (process.env.AUDIT_DEBUG) {
  console.error('--- setupRes:', setupRes);
  const dbg = await p.evaluate(`(() => {
    const subs = document.querySelectorAll('#app .sub');
    return JSON.stringify({
      subs: subs.length,
      body: (document.body.textContent || '').replace(/\\s+/g,' ').slice(0, 200),
      F: typeof F, Fbk: typeof F !== 'undefined' ? typeof F['大宗交易'] : 'n/a',
      REFRESH: typeof REFRESH !== 'undefined' ? REFRESH : 'n/a',
      hasQ: typeof Q !== 'undefined' ? Object.keys(Q).length : -1,
    });
  })()`);
  console.error('--- proto debug:', dbg);
}
}
/**
 * 原型根节点：
 * - **功能页**（`F.xxx`）= push() 追加的 `<div class="sub">`（最后一个）里的 `.fbody`
 *   - ⚠️ 不能用 CSS `:last-of-type` —— `.sub` 是 div，与 `#app` 下其他 div 兄弟竞争。
 *   - ⚠️ 只取 `.fbody`（内容区）—— 不含 `.nav` 标题栏（RN 侧同样只取内容区）。
 * - **主 Tab 页** = `.page.on` 里的滚动内容区（`#marketBody` / `#watchBody` / …）
 */
const protoRaw = await p.evaluate(
  EXTRACT.replace(
    '__ROOTFN__',
    IS_TAB
      ? `const page = document.querySelector('.page.on');
         if (!page) return null;
         const sc = [...page.children].find((e) => getComputedStyle(e).overflowY === 'auto');
         return sc || page;`
      : IS_PAGE
        ? `const g = document.querySelector('.g-phone .scroll.fbody');
           return g || document.querySelector('.g-phone') || document.body;`
        : `const subs = document.querySelectorAll('#app .sub');
           if (!subs.length) return null;
           const last = subs[subs.length - 1];
           return last.querySelector('.fbody') || last.querySelector('.scroll') || last;`,
  ),
);
p.ws.close();
p.proc.kill();
/* ------------------------------------------------------------------ *
 * 2. RN Web
 * ------------------------------------------------------------------ */
const r = await launch(9351);
await r.send('Page.navigate', { url: `${RN_URL}/` });
await new Promise((res) => setTimeout(res, 3500));
/**
 * 登录 / 开户状态 —— 与原型侧对齐，
 * 否则两边 DOM 结构不同（原型弹登录层、RN 弹登录页）。
 */
await r.evaluate(`(() => {
  try {
    const cur = JSON.parse(localStorage.getItem('hst.app') || '{}');
    const state = cur.state || {};
    state.user = { ...(state.user || {}), logged: true, phone: '13800138000' };
    state.account = { ...(state.account || {}), opened: true };
    localStorage.setItem('hst.app', JSON.stringify({ state, version: cur.version || 0 }));
    localStorage.setItem('hst.theme', JSON.stringify({ name: ${JSON.stringify(THEME)}, riseFall: 'redUp', fontSizeLevel: 'normal' }));
  } catch(e) {}
  return 'ok';
})()`);
await r.send('Page.navigate', {
  url: `${RN_URL}/?audit=1&route=${encodeURIComponent(REAL_ROUTE)}${process.env.RN_EXTRA_QUERY ? `&${process.env.RN_EXTRA_QUERY}` : ''}`,
});
await new Promise((res) => setTimeout(res, 9000));

/**
 * ⚠️ **等待 RN 侧路由根节点出现** —— bundle 首次编译可能超过 9 秒，
 *    此时 `document.querySelector('[data-testid="route-X"]')` 为 null，
 *    抽取结果会是 `{"err":"no root"}` ⇒ 全部文本被误报为「缺失」。
 *
 *    故轮询等待根节点就绪（最多 60 秒），再进入抽取。
 */
const RN_ROOT_SEL = IS_TAB
  ? '[data-testid="route-Tabs"]'
  : `[data-testid="route-${REAL_ROUTE}"]`;
let rnReady = false;
for (let i = 0; i < 60; i++) {
  const ok = await r.evaluate(
    `!!document.querySelector(${JSON.stringify(RN_ROOT_SEL)})`,
  );
  if (ok) {
    rnReady = true;
    break;
  }
  await new Promise((res) => setTimeout(res, 1000));
}
if (!rnReady) {
  console.error(`⚠️ RN 侧根节点 ${RN_ROOT_SEL} 等待超时（60s）`);
}

/**
 * ⚠️ 冻结 RN 侧行情跳动 —— 与原型侧的 `REFRESH=false` 对齐。
 *    `?audit=1` 已在模块加载时被 `src/utils/audit.ts` 读取；
 *    这里再显式调一次以防 URL 被路由逻辑吞掉。
 */
await r.evaluate(`(() => {
  try { if (window.__hstSetAuditFreeze) window.__hstSetAuditFreeze(true); } catch(e) {}
  return 'ok';
})()`);

if (RN_JS) {
  const rnjsRes = await r.evaluate(`(() => {
    try { ${RN_JS} } catch (e) { return 'ERR:' + e.message; }
    return 'ok';
  })()`);
  if (process.env.AUDIT_DEBUG) console.error('--- rnJS:', rnjsRes);
  await new Promise((res) => setTimeout(res, 1200));
}

/**
 * 主 Tab 页：RN 侧默认停在 `market` Tab，需要切到目标 Tab。
 * 走 `RootNavigator` 里注册的 `hst:set-tab` 事件（仅 Web 生效）。
 */
if (IS_TAB) {
  await r.evaluate(`(() => {
    window.dispatchEvent(new CustomEvent('hst:set-tab', { detail: '${TAB_KEY}' }));
    return 'ok';
  })()`);
  await new Promise((res) => setTimeout(res, 1500));
}
/**
 * RN 侧根节点 = `route-X` 容器里的**滚动内容区**。
 *
 * RN Web 把 ScrollView 渲染成 `overflow-y:auto` 的 div，
 * 导航栏（NavBar）是它的兄弟节点 —— 故取「第一个 overflow:auto 的后代」。
 *
 * ⚠️ 主 Tab 页（`route-Tabs`）里同时挂着 5 个 Tab 的内容（只渲染当前 Tab），
 *    且**第一个** overflow:auto 的元素可能是 Tab 栏上方的 ticker 区，
 *    故需要更精确的选择：取**最后一个** overflow:auto 的元素（内容主体）。
 */
const rnRaw = await r.evaluate(
  EXTRACT.replace(
    '__ROOTFN__',
    IS_TAB
      ? `const root = document.querySelector('[data-testid="route-Tabs"]');
         if (!root) return null;
         const scs = [...root.querySelectorAll('*')].filter((e) => getComputedStyle(e).overflowY === 'auto');
         return scs[scs.length - 1] || root;`
      : `const root = document.querySelector('[data-testid="route-${REAL_ROUTE}"]');
         if (!root) return null;
         const sc = [...root.querySelectorAll('*')].find((e) => getComputedStyle(e).overflowY === 'auto');
         return sc || root;`,
  ),
);
r.ws.close();
r.proc.kill();

/* ------------------------------------------------------------------ *
 * 3. 比对
 * ------------------------------------------------------------------ */
const proto = protoRaw?.__err ? { texts: [], boxes: [] } : JSON.parse(protoRaw ?? '{}');
const rn = rnRaw?.__err ? { texts: [], boxes: [] } : JSON.parse(rnRaw ?? '{}');

if (process.env.AUDIT_DEBUG) {
  console.error('--- protoRaw ---');
  console.error(JSON.stringify(protoRaw).slice(0, 500));
  console.error('--- rnRaw ---');
  console.error(JSON.stringify(rnRaw).slice(0, 500));
}

const pTexts = proto.texts ?? [];
const rTexts = rn.texts ?? [];
const pBoxes = proto.boxes ?? [];
const rBoxes = rn.boxes ?? [];

/**
 * 文本对齐：先按「文本内容」分组，组内按几何位置配对。
 * 找不到同名文本 → 记为缺失 / 多余。
 */
function alignTexts(P, R) {
  const pGroups = new Map();
  for (const t of P) {
    const k = t.text;
    if (!pGroups.has(k)) pGroups.set(k, []);
    pGroups.get(k).push(t);
  }
  const rGroups = new Map();
  for (const t of R) {
    const k = t.text;
    if (!rGroups.has(k)) rGroups.set(k, []);
    rGroups.get(k).push(t);
  }

  const pairs = [];
  const missing = [];
  const extra = [];

  for (const [k, ps] of pGroups) {
    const rs = rGroups.get(k);
    if (!rs) {
      for (const t of ps) missing.push(t);
      continue;
    }
    const n = Math.min(ps.length, rs.length);
    for (let i = 0; i < n; i++) pairs.push([ps[i], rs[i]]);
    for (let i = n; i < ps.length; i++) missing.push(ps[i]);
    rGroups.delete(k);
  }
  for (const [, rs] of rGroups) for (const t of rs) extra.push(t);

  return { pairs, missing, extra };
}

/* --- 文本样式比对 --- */
const TEXT_CHECK = ['fs', 'fw', 'color', 'ls', 'ta', 'op'];
/**
 * ⚠️ `text-align` 归一化 —— `start` 与 `left` 在 LTR 下**完全等价**。
 *
 * 原型的 grid 单元用 CSS 默认 `start`，而 RNW 的 `textAlign:'left'` 计算值是 `left`
 * —— 视觉完全相同，但字符串不同 → 误报。
 * 同理 `end` ≡ `right`。
 */
function normTa(v) {
  if (v === 'start') return 'left';
  if (v === 'end') return 'right';
  return v;
}
const styleDiffs = [];
const posDiffs = [];
for (const [a, b] of alignTexts(pTexts, rTexts).pairs) {
  const diffs = [];
  for (const k of TEXT_CHECK) {
    const av = k === 'ta' ? normTa(a[k]) : a[k];
    const bv = k === 'ta' ? normTa(b[k]) : b[k];
    if (av !== bv) diffs.push({ k, p: av, r: bv });
  }
  /**
   * ⚠️ `line-height` 只在**两边都是显式 px** 时才可比。
   *
   * 原型的行盒高度由**父级 strut** 决定（inline 元素），
   * RN 的 `<Text>` 是独立块、由自身 font-size 决定 —— 机制不同但**视觉结果相同**。
   * 例如：原型 `.fhero>small`（12px inline 于 16px 块）行盒 24px；
   *       RN `<Text lineHeight={24}>` 行盒 24px → 完全一致。
   *
   * 所以 `normal` vs 显式 px 不算差异（实际几何由 posDiffs 校验）。
   */
  const aLh = a.lh;
  const bLh = b.lh;
  const aExplicit = /px$/.test(aLh);
  const bExplicit = /px$/.test(bLh);
  if (aExplicit && bExplicit && aLh !== bLh) {
    diffs.push({ k: 'lh', p: aLh, r: bLh });
  }
  if (diffs.length) styleDiffs.push({ text: a.text, diffs });

  /* 位置 / 尺寸：容忍 2px 舍入 */
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  const dw = Math.abs(a.w - b.w);
  const dh = Math.abs(a.h - b.h);
  if (dx > 3 || dy > 3 || dw > 3 || dh > 3) {
    posDiffs.push({ text: a.text, p: { x: a.x, y: a.y, w: a.w, h: a.h }, r: { x: b.x, y: b.y, w: b.w, h: b.h } });
  }
}

const { missing, extra } = alignTexts(pTexts, rTexts);

/* --- 视觉盒比对（按几何位置一一对应） --- */
const boxDiffs = [];
const boxMissing = [];
const boxExtra = [];
{
  const usedR = new Set();
  const n = Math.min(pBoxes.length, rBoxes.length);
  for (let i = 0; i < n; i++) {
    const a = pBoxes[i];
    const b = rBoxes[i];
    const d = [];
    if (a.bg !== b.bg) d.push({ k: 'bg', p: a.bg, r: b.bg });
    if (a.rad !== b.rad) d.push({ k: 'rad', p: a.rad, r: b.rad });
    if (a.border !== b.border) d.push({ k: 'border', p: a.border, r: b.border });
    if (a.shadow !== b.shadow) d.push({ k: 'shadow', p: a.shadow, r: b.shadow });
    const dw = Math.abs(a.w - b.w);
    const dh = Math.abs(a.h - b.h);
    if (dw > 3 || dh > 3) d.push({ k: 'size', p: `${a.w}×${a.h}`, r: `${b.w}×${b.h}` });
    if (d.length) {
      boxDiffs.push({ i, p: a, r: b, d });
    }
  }
  for (let i = n; i < pBoxes.length; i++) boxMissing.push(pBoxes[i]);
  for (let i = n; i < rBoxes.length; i++) boxExtra.push(rBoxes[i]);
}

/* ------------------------------------------------------------------ *
 * 4. 报告
 * ------------------------------------------------------------------ */
const report = {
  fn: FN,
  route: ROUTE,
  theme: THEME,
  protoTexts: pTexts.length,
  rnTexts: rTexts.length,
  protoBoxes: pBoxes.length,
  rnBoxes: rBoxes.length,
  protoBoxList: pBoxes,
  rnBoxList: rBoxes,
  missing,
  extra,
  styleDiffs,
  posDiffs,
  boxDiffs,
  boxMissing,
  boxExtra,
};

const OUT_DIR = path.join(ROOT, '.tmp');
fs.mkdirSync(OUT_DIR, { recursive: true });
const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_');
/**
 * ⚠️ 金标页模式（`--page`）的报告文件名必须**带上金标页文件名** ——
 *    否则多个金标页（活动中心 / 账户中心·USDT地址 …）会互相覆盖同名报告。
 */
const reportKey = IS_PAGE ? `--page_${PAGE_FILE}` : FN;
fs.writeFileSync(
  path.join(OUT_DIR, `audit-${safe(reportKey)}-${THEME}.json`),
  JSON.stringify(report, null, 1),
  'utf8',
);

console.log(`\n=== ${FN} ↔ ${ROUTE} [${THEME}] ===`);
console.log(
  `文本 原型 ${pTexts.length} / RN ${rTexts.length}   视觉盒 原型 ${pBoxes.length} / RN ${rBoxes.length}`,
);
console.log(
  `缺 ${missing.length} · 多 ${extra.length} · 文本样式 ${styleDiffs.length} · 文本位置 ${posDiffs.length} · 盒样式 ${boxDiffs.length} · 盒数差 ${boxMissing.length + boxExtra.length}`,
);

if (missing.length) {
  console.log(`\n【缺】原型有、RN 无（${missing.length}）：`);
  for (const m of missing.slice(0, 20)) console.log(`   "${m.text}"  (${m.x},${m.y})`);
}
if (extra.length) {
  console.log(`\n【多】RN 有、原型无（${extra.length}）：`);
  for (const e of extra.slice(0, 20)) console.log(`   "${e.text}"  (${e.x},${e.y})`);
}
if (styleDiffs.length) {
  console.log(`\n【文本样式差异】（${styleDiffs.length}）：`);
  for (const s of styleDiffs.slice(0, 25)) {
    console.log(`   "${s.text}"`);
    for (const d of s.diffs) console.log(`      ${d.k}: 原型=${d.p} | RN=${d.r}`);
  }
  if (styleDiffs.length > 25) console.log(`   ... 其余 ${styleDiffs.length - 25} 条见 JSON`);
}
if (posDiffs.length) {
  console.log(`\n【文本位置/尺寸差异】（${posDiffs.length}）：`);
  for (const s of posDiffs.slice(0, 25)) {
    console.log(
      `   "${s.text}" 原型(${s.p.x},${s.p.y}) ${s.p.w}×${s.p.h} | RN(${s.r.x},${s.r.y}) ${s.r.w}×${s.r.h}`,
    );
  }
  if (posDiffs.length > 25) console.log(`   ... 其余 ${posDiffs.length - 25} 条见 JSON`);
}
if (boxDiffs.length) {
  console.log(`\n【视觉盒样式差异】（${boxDiffs.length}）：`);
  for (const s of boxDiffs.slice(0, 20)) {
    console.log(`   #${s.i} 原型(${s.p.x},${s.p.y}) ${s.p.w}×${s.p.h} | RN(${s.r.x},${s.r.y}) ${s.r.w}×${s.r.h}`);
    for (const d of s.d) console.log(`      ${d.k}: 原型=${d.p} | RN=${d.r}`);
  }
  if (boxDiffs.length > 20) console.log(`   ... 其余 ${boxDiffs.length - 20} 条见 JSON`);
}
if (boxMissing.length) {
  console.log(`\n【盒：原型多出】（${boxMissing.length}）：`);
  for (const b of boxMissing.slice(0, 12)) {
    console.log(`   (${b.x},${b.y}) ${b.w}×${b.h} bg=${b.bg} rad=${b.rad}`);
  }
}
if (boxExtra.length) {
  console.log(`\n【盒：RN 多出】（${boxExtra.length}）：`);
  for (const b of boxExtra.slice(0, 12)) {
    console.log(`   (${b.x},${b.y}) ${b.w}×${b.h} bg=${b.bg} rad=${b.rad}`);
  }
}

const totalIssues =
  missing.length + extra.length + styleDiffs.length + posDiffs.length +
  boxDiffs.length + boxMissing.length + boxExtra.length;
if (!totalIssues) console.log('\n✅ 完全一致');
