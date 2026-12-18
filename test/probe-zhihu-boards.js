'use strict';
// 探针：标签栏、列表行数、右侧数字列是否有内容
(() => {
  const tabs = [].slice.call(document.querySelectorAll('.tab')).map((b) => b.textContent.trim());
  const rows = [].slice.call(document.querySelectorAll('#list .row'));
  return {
    tabs,
    active: (document.querySelector('.tab.active') || {}).textContent || '',
    rows: rows.length,
    first: rows[0] ? rows[0].querySelector('.row-title').textContent.trim() : '',
    firstMeta: rows[0] ? rows[0].querySelector('.row-meta').textContent.trim() : '',
    repliesCells: rows.map((r) => (r.querySelector('.replies') || {}).textContent || '')
  };
})();
