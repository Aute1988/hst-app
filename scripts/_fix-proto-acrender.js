/**
 * 原型 `index.html` 缺陷修复 —— 活动中心
 *
 * ⚠️ `index.html` 中 `acRender` 被**重复定义**两次：
 *    1. L1923 活动版   —— `ACTS.map(...)` 渲染 4 张活动卡
 *    2. L2030 资产账户版 —— 渲染银行卡列表 + 添加表单
 *    JS 函数声明后者覆盖前者 → `F.活动()` 实际渲染出**资产账户**内容。
 *
 * 本脚本在 `F.活动()` 调用前把活动版 `acRender` 重新赋值，还原设计意图。
 * 校验金标：`组件/功能页/67_活动中心.html`。
 */
/* eslint-disable no-unused-vars */
window.acRender = function () {
  const el = document.getElementById('acBody');
  if (!el) return;
  el.innerHTML = ACTS.map((a, i) => {
    const on = fsArr('act').includes(i);
    return (
      `<div class="fcard act">` +
      `<div class="bn" style="background:${a.c}">` +
      `<b>${a.n}</b><small>${a.d}</small>` +
      `</div>` +
      `<div class="ft">` +
      `<span>${a.end}</span>` +
      `<i class="mini ${on ? 'off' : ''}" onclick="acJoin(${i})">${on ? '已参与' : '立即参与'}</i>` +
      `</div></div>`
    );
  }).join('');
};
