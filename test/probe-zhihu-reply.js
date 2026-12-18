'use strict';
// 探针：持续隐藏问题头与正文，让回答区顶到最上面（截图前会被重绘复位，所以反复执行）
(() => {
  const view = document.getElementById('view');
  const apply = () => {
    for (const sel of ['#detail .detail-head', '#detail .article']) {
      const el = document.querySelector(sel);
      if (el) el.style.display = 'none';
    }
    if (view) view.scrollTop = 0;
  };
  apply();
  let n = 0;
  const timer = setInterval(() => {
    apply();
    if (++n > 40) clearInterval(timer);
  }, 40);
  const cards = [...document.querySelectorAll('#detail .reply')];
  return {
    repliesTitle: (document.querySelector('#detail .replies-title') || {}).innerText || '',
    cards: cards.length,
    first: cards[0] ? cards[0].querySelector('.reply-meta').innerText.replace(/\s+/g, ' ') : ''
  };
})();
