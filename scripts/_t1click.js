(() => {
  const btns = [...document.querySelectorAll('div')].filter(el => (el.textContent || '').trim() === '认购');
  const target = btns[0];
  if (!target) return JSON.stringify({ err: 'not found' });
  target.click();
  return 'clicked';
})()
