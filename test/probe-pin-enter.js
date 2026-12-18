(async () => {
  await new Promise((r) => setTimeout(r, 1300));
  localStorage.setItem('forum-client:pins-open', '0');
  if (lastList) renderList(lastList);
  await new Promise((r) => setTimeout(r, 200));
  const out = { 收起: document.querySelector('.pin-fold').getAttribute('aria-expanded') };
  window.openSearch();
  const input = document.getElementById('searchInput');
  input.value = '的';
  input.dispatchEvent(new Event('input'));
  await new Promise((r) => setTimeout(r, 300));
  out.命中 = document.querySelectorAll('#list > .row').length;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  out.打开 = current && current.url;
  out.是置顶 = /t\/[01]$/.test(String(out.打开));
  return JSON.stringify(out);
})();
