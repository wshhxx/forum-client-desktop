(async () => {
  await new Promise((r) => setTimeout(r, 1200));
  const view = document.getElementById('view');
  const fold = document.querySelector('.reply-fold');
  const cmt = document.querySelector('.reply-comments');
  const all = document.querySelector('.replies-fold-all');
  const style = (el) => {
    const s = getComputedStyle(el);
    return { 边框: `${s.borderStyle} ${s.borderWidth}`, 文字: s.color, 底: s.backgroundColor, 字号: s.fontSize };
  };
  const out = { 折叠按钮: document.querySelectorAll('.reply-fold').length };
  if (fold) {
    out.fold = style(fold);
  }
  if (cmt) out.comments = style(cmt);
  if (all) {
    out.all = style(all);
    out.allText = all.textContent.trim();
    all.click();
    await new Promise((r) => setTimeout(r, 300));
    out.点后文案 = all.textContent.trim();
    out.点后展开按钮 = document.querySelectorAll('.reply-fold.is-open').length;
    out.点后可见楼层 = [...document.querySelectorAll('.reply-list .reply')].filter((n) => n.offsetParent !== null).length;
    // 展开的层太多，页面很长，滚到第一个折叠按钮所在卡片
    const first = document.querySelector('.reply-fold');
    if (first) {
      first.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 300));
      const delta = first.getBoundingClientRect().top - view.getBoundingClientRect().top;
      view.scrollTop += delta - 300;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  return JSON.stringify(out);
})();
