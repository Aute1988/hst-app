const rows = [];
document.querySelectorAll('[data-testid="route-Me"]').length;
const root = document.querySelector('[data-testid="route-Me"]');
if (!root) return 'NO ROOT';
// 找到宫格：宽度 25% 的容器
const cands = [...root.querySelectorAll('div')].filter((e) => {
  const cs = getComputedStyle(e);
  return cs.display === 'flex' && cs.flexWrap === 'wrap' && e.children.length >= 8;
});
const grid = cands[cands.length - 1];
if (!grid) return 'NO GRID';
const items = [...grid.children].map((e) => {
  const r = e.getBoundingClientRect();
  const txt = e.innerText.trim();
  const svg = e.querySelector('svg');
  const sr = svg ? svg.getBoundingClientRect() : null;
  const cs = svg ? getComputedStyle(svg) : null;
  const path = svg ? svg.querySelector('path,rect,circle') : null;
  const pcs = path ? getComputedStyle(path) : null;
  return {
    label: txt,
    iconSize: sr ? [+sr.width.toFixed(1), +sr.height.toFixed(1)] : null,
    iconColor: cs ? cs.color : null,
    iconBg: cs ? cs.backgroundColor : null,
    fill: pcs ? pcs.fill : null,
    stroke: pcs ? pcs.stroke : null,
  };
});
return { gridStyle: getComputedStyle(grid).backgroundColor, items };
