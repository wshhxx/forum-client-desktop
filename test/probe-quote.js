(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.selectForum('linuxdo');
  await wait(380);
  const rows = [...document.querySelectorAll('.row')].filter((r) => !r.querySelector('.pin'));
  (rows[0] || document.querySelector('.row')).click();
  await wait(900);

  const quotes = [...document.querySelectorAll('.q')].map((q) => ({
    head: (q.querySelector('.q-h') || {}).textContent || '',
    folded: q.classList.contains('is-folded'),
    h: Math.round(q.getBoundingClientRect().height),
    more: Boolean(q.querySelector('.q-more')),
    moreText: (q.querySelector('.q-more') || {}).textContent || ''
  }));

  const btn = document.querySelector('.q.is-folded .q-more');
  let afterExpand = null;
  if (btn) {
    btn.click();
    await wait(200);
    const q = btn.closest('.q');
    afterExpand = {
      folded: q.classList.contains('is-folded'),
      moreText: btn.textContent,
      h: Math.round(q.getBoundingClientRect().height)
    };
    btn.click();
    await wait(200);
  }
  const afterCollapse = btn ? { folded: btn.closest('.q').classList.contains('is-folded'), moreText: btn.textContent } : null;

  // 「回复 #N」跳转
  const jump = document.querySelector('.reply-to');
  let jumpResult = null;
  if (jump) {
    const target = jump.dataset.floor;
    jump.click();
    await wait(700);
    jumpResult = {
      target,
      flashed: Boolean(document.querySelector('.flash')),
      scrolled: Math.round(document.getElementById('view').scrollTop)
    };
  }
  return { quotes, afterExpand, afterCollapse, jumpResult };
})();
