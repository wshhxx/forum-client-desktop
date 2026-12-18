'use strict';
// 探针：知乎列表/详情在预览页里的实际渲染情况
(() => {
  const out = {};
  const rows = [...document.querySelectorAll('#list .row')];
  out.rows = rows.length;
  out.firstRows = rows.slice(0, 4).map((row) => ({
    title: (row.querySelector('.row-title') || {}).innerText || '',
    meta: (row.querySelector('.row-meta') || {}).innerText || '',
    replies: (row.querySelector('.replies') || {}).innerText || '',
    heat: (row.querySelector('.replies') || {}).className || ''
  }));

  const title = document.querySelector('#detail h1');
  out.title = title ? title.innerText : '';
  const meta = document.querySelector('#detail .detail-meta');
  out.meta = meta ? meta.innerText.replace(/\s+/g, ' ') : '';
  const article = document.querySelector('#detail .article');
  out.articleLen = article ? article.innerText.length : 0;
  out.articleHead = article ? article.innerText.replace(/\s+/g, ' ').slice(0, 120) : '';

  const repliesTitle = document.querySelector('#detail .replies-title');
  out.repliesTitle = repliesTitle ? repliesTitle.innerText.replace(/\s+/g, ' ') : '';
  const cards = [...document.querySelectorAll('#detail .reply')];
  out.replies = cards.length;
  out.firstReply = cards.slice(0, 3).map((card) => ({
    meta: (card.querySelector('.reply-meta') || {}).innerText.replace(/\s+/g, ' ') || '',
    votes: (card.querySelector('.reply-votes') || {}).innerText || '',
    len: (card.querySelector('.reply-content') || {}).innerText.length || 0,
    img: card.querySelectorAll('.reply-content img').length
  }));

  const img = document.querySelector('#detail .article img');
  out.articleImg = img ? { w: Math.round(img.getBoundingClientRect().width), src: img.src.slice(0, 60) } : null;
  const card = document.querySelector('.forum-card[data-forum-id="zhihu"] .card-logo img');
  out.logo = card ? { ok: card.naturalWidth > 0, src: card.src.slice(-20) } : null;
  return out;
})();
