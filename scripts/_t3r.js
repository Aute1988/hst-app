(() => {
  // 找 44x44 的元素（色板）
  const all = [...document.querySelectorAll('div,span')];
  const sw = all.filter(el => {
    const r = el.getBoundingClientRect();
    return Math.abs(r.width - 44) < 2 && Math.abs(r.height - 44) < 2 && r.height > 20;
  });
  const dump = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const kid = el.children[0];
    return {
      rect: { x:+r.x.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1) },
      style: { borderRadius: cs.borderRadius, border: cs.border, boxShadow: cs.boxShadow,
               bg: cs.backgroundColor, bgi: cs.backgroundImage.slice(0,110), overflow: cs.overflow },
      kid: kid ? (()=>{const c=getComputedStyle(kid);const rr=kid.getBoundingClientRect();return {w:+rr.width.toFixed(1),h:+rr.height.toFixed(1),rad:c.borderRadius,bg:c.backgroundColor,bgi:c.backgroundImage.slice(0,110)}})() : null,
    };
  };
  return JSON.stringify({ n: sw.length, sw: sw.map(dump) });
})()
