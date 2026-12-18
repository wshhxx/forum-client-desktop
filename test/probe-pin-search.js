(async () => {
  await new Promise((r) => setTimeout(r, 1300));
  const out = {};
  const fold = () => document.querySelector('.pin-fold');
  // 搜索命中置顶标题：应自动展开，别把结果藏起来
  window.openSearch();
  const input = document.getElementById('searchInput');
  input.value = '版规';
  input.dispatchEvent(new Event('input'));
  await new Promise((r) => setTimeout(r, 300));
  out.搜索时展开 = fold() ? fold().getAttribute('aria-expanded') : '无折叠条';
  out.可见置顶 = fold() ? [...fold().nextElementSibling.querySelectorAll('.row')].filter((n) => n.offsetParent).length : 0;
  // 清空搜索：回到用户自己的选择（收起）
  window.closeSearch(true);
  await new Promise((r) => setTimeout(r, 300));
  out.清理后展开 = fold() ? fold().getAttribute('aria-expanded') : '无';
  // 键盘：方向键能选中折叠条，回车能开合
  document.getElementById('searchInput').blur();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  await new Promise((r) => setTimeout(r, 100));
  const focused = document.querySelector('#list .focused');
  out.键盘选中 = focused && focused.className;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  out.回车后展开 = fold() ? fold().getAttribute('aria-expanded') : '无';
  return JSON.stringify(out);
})();
