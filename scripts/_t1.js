(() => {
  const all = [...document.querySelectorAll('div')];
  const hits = all.filter(el => (el.textContent || '').trim() === '认购');
  const dump = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      style: { display: cs.display, height: cs.height, width: cs.width, borderRadius: cs.borderRadius, border: cs.border, background: cs.backgroundColor, color: cs.color, boxShadow: cs.boxShadow, alignItems: cs.alignItems, justifyContent: cs.justifyContent, fontSize: cs.fontSize },
    };
  };
  return JSON.stringify({ n: hits.length, hits: hits.map(dump) });
})()
