(async () => {
  const card = document.querySelector('.forum-card[data-forum-id="v2ex"]');
  if (card) card.click();
  await new Promise((r) => setTimeout(r, 1200));
  const t = document.getElementById('tabs');
  return {
    tabs: t.children.length,
    labels: [].map.call(t.children, (b) => b.textContent.trim()).join('/'),
    scrollWidth: t.scrollWidth,
    clientWidth: t.clientWidth,
    overflow: t.scrollWidth > t.clientWidth,
    wrap: getComputedStyle(t).flexWrap,
    height: Math.round(t.getBoundingClientRect().height)
  };
})()
