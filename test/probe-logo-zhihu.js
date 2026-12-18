(() => {
  const card = document.querySelector('.forum-card[data-forum-id="zhihu"] .card-logo');
  if (!card) return { err: 'no card' };
  const img = card.querySelector('img');
  const cs = getComputedStyle(card);
  const is = getComputedStyle(img);
  const box = card.getBoundingClientRect();
  const ibox = img.getBoundingClientRect();
  return {
    container: { w: Math.round(box.width), h: Math.round(box.height), padding: cs.padding, bg: cs.backgroundColor, radius: cs.borderRadius },
    img: { w: Math.round(ibox.width), h: Math.round(ibox.height), natural: img.naturalWidth, radius: is.borderRadius, maxW: is.maxWidth, maxH: is.maxHeight },
    offset: { top: Math.round(ibox.top - box.top), left: Math.round(ibox.left - box.left) }
  };
})();
