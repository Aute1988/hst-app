// 在对比页里量测原型 / RN 两侧 DOM 的几何信息
// 用法：node scripts/measure.mjs '<js表达式>'
// 表达式里可用 P (原型 iframe document) 与 R (RN iframe document)
export function build(expr) {
  return `(() => {
    const P = document.getElementById('a').contentDocument;
    const R = document.getElementById('b').contentDocument;
    const out = (() => { ${expr} })();
    return JSON.stringify(out);
  })()`;
}
