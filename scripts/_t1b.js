(() => {
  const all = [...document.querySelectorAll('div')];
  // 找所有含「点击取消」的最深节点
  const deep = all.filter(e => (e.textContent || '').trim() === '已认购 · 点击取消');
  const out = deep.map(e => {
    let node = e; const chain = [];
    while (node && node !== document.body && chain.length < 6) {
      const cs = getComputedStyle(node); const r = node.getBoundingClientRect();
      chain.push({ tag: node.tagName, h: cs.height, w: cs.width, br: cs.borderRadius, border: cs.border, bg: cs.backgroundColor, color: cs.color, shadow: cs.boxShadow, ai: cs.alignItems, jc: cs.justifyContent, rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) } });
      node = node.parentElement;
    }
    return chain;
  });
  return JSON.stringify({ n: deep.length, out });
})()
