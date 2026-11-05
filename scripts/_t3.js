(() => {
  const app = document.getElementById('app');
  const html = document.documentElement.outerHTML;
  const sw = app ? app.querySelectorAll('.sw i') : [];
  const out = [];
  for (const el of sw) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    out.push({
      rect: { x:+r.x.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1) },
      style: { borderRadius: cs.borderRadius, border: cs.border, boxShadow: cs.boxShadow, background: cs.backgroundColor, backgroundImage: cs.backgroundImage.slice(0,120) },
    });
  }
  return JSON.stringify({ n: sw.length, out, htmlLen: html.length, bodyLen: (document.body.innerText||'').length });
})()
