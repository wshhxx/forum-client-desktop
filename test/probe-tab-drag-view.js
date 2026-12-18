(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  localStorage.removeItem('forum-client:tabs:linuxdo');
  document.querySelector('.forum-card[data-forum-id="linuxdo"]').click();
  await sleep(1000);
  const tabs = document.getElementById('tabs');
  const from = tabs.querySelector('[data-tab-id="digest"]');
  const to = tabs.querySelector('[data-tab-id="resource"]');
  const fr = from.getBoundingClientRect();
  const tr = to.getBoundingClientRect();
  const pt = (x, y) => ({ bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y });
  const cx = fr.left + fr.width / 2;
  const cy = fr.top + fr.height / 2;
  from.dispatchEvent(new PointerEvent('pointerdown', pt(cx, cy)));
  from.dispatchEvent(new PointerEvent('pointermove', pt(cx - 20, cy)));
  from.dispatchEvent(new PointerEvent('pointermove', pt(tr.left + tr.width - 4, tr.top + tr.height / 2)));
  await sleep(120);
  return { order: [].map.call(tabs.children, (b) => b.textContent.trim()).join('/') };
})()
