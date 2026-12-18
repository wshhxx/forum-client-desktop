(async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const btn = Array.from(document.querySelectorAll('.reply-comments')).find((b) => b.dataset.key === '85223');
  if (!btn) return 'no btn';
  btn.click();
  await new Promise((r) => setTimeout(r, 1200));
  // 重渲染后节点换了，重新取
  const card = document.querySelector('.reply[data-key="85223"]');
  card.scrollIntoView({ block: 'start' });
  await new Promise((r) => setTimeout(r, 600));
  return JSON.stringify({
    可见楼层: Array.from(document.querySelectorAll('.reply[data-floor]')).filter((n) => n.offsetParent).length,
    目标楼层: card.dataset.floor,
    展开的评论: card.querySelectorAll('.reply-comment-box .reply').length,
    按钮: card.querySelector('.reply-comments span').textContent,
    scrollTop: Math.round(document.getElementById('view').scrollTop)
  });
})();
