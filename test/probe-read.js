// 复现「看完帖子回来、列表刷新后又变成未读」
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = fn();
      if (v) return v;
      await sleep(80);
    }
    return null;
  };
  const rows = () => Array.from(document.querySelectorAll('#list .row'));
  const cls = () => rows().map((r) => (r.classList.contains('is-read') ? 'R' : 'u')).join('');
  const out = {};

  await selectForum('v2ex');
  await until(() => rows().length > 0);
  const first = rows()[0];
  out.listUrl = current && current.url;
  out.rowUrl = first && first.dataset.url;
  out.before = cls();

  await go(first.dataset.url, 'topic');
  await until(() => !document.getElementById('detail').classList.contains('hidden'));
  out.afterOpen = cls();
  const raw = JSON.parse(localStorage.getItem('forum-client:read') || '{}');
  const bucket = raw[adapter.id] || {};
  out.storedKeys = Object.keys(bucket).length;
  out.storedSample = Object.keys(bucket).slice(0, 3);
  out.rowUrlInBucket = Boolean(bucket[first.dataset.url]);
  out.topicUrl = current && current.url;

  // 1) 返回列表（走历史）
  goBack();
  await until(() => !document.getElementById('list').classList.contains('hidden'));
  out.backCls = cls();

  // 2) 手动刷新列表（相当于点刷新按钮）
  await go(current.url, 'list', { push: false, fresh: true });
  await sleep(200);
  out.refreshCls = cls();

  // 3) 再直接进一次详情、再回来（模拟「重开一次」）
  await go(rows()[0].dataset.url, 'topic');
  await sleep(150);
  goBack();
  await until(() => !document.getElementById('list').classList.contains('hidden'));
  out.againCls = cls();

  return out;
})();
