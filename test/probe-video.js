(async () => {
  await new Promise((r) => setTimeout(r, 2500));
  const v = document.querySelector('.article video');
  const fig = document.querySelector('.article .video');
  const link = document.querySelector('.video-link');
  const out = {
    标题: (document.querySelector('.detail-head h1') || {}).textContent,
    有视频: Boolean(v),
    有外链卡: Boolean(link),
    封面: v ? v.getAttribute('poster') : null,
    src: v ? String(v.currentSrc || v.src).slice(0, 80) : null,
    readyState: v ? v.readyState : null,
    时长: v ? v.duration : null,
    宽高: v ? `${v.videoWidth}x${v.videoHeight}` : null,
    出错: v && v.error ? v.error.code : null,
    高度: fig ? Math.round(fig.getBoundingClientRect().height) : null
  };
  if (v) {
    const cs = getComputedStyle(v);
    out.宽度 = Math.round(v.getBoundingClientRect().width);
    out.maxWidth = cs.maxWidth;
    out.maxHeight = cs.maxHeight;
    out.ar变量 = cs.getPropertyValue('--ar');
    out.figStyle = fig ? fig.getAttribute('style') : null;
  }
  if (v) v.scrollIntoView({ block: 'center' });
  if (link) {
    out.卡片宽高 = `${Math.round(link.getBoundingClientRect().width)}x${Math.round(link.getBoundingClientRect().height)}`;
    out.卡片文案 = link.textContent.trim();
    out.卡片链接 = link.querySelector('a') ? link.querySelector('a').href.slice(0, 60) : null;
    link.scrollIntoView({ block: 'center' });
  }
  await new Promise((r) => setTimeout(r, 600));
  return JSON.stringify(out);
})();
