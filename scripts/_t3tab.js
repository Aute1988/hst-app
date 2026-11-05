(() => {
  window.dispatchEvent(new CustomEvent('hst:set-tab', { detail: 'me' }));
  return 'dispatched';
})()
