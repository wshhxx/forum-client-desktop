(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  localStorage.removeItem('forum-client:tabs:linuxdo');

  document.querySelector('.forum-card[data-forum-id="linuxdo"]').click();
  await sleep(1000);
  const tabs = document.getElementById('tabs');
  const labels = () => [].map.call(tabs.children, (b) => b.textContent.trim());

  const out = { before: labels() };
  const from = tabs.querySelector('[data-tab-id="original"]');
  const to = tabs.querySelector('[data-tab-id="latest"]');
  if (!from || !to) return Object.assign(out, { error: 'tab not found' });
  const fr = from.getBoundingClientRect();
  const tr = to.getBoundingClientRect();
  const pt = (x, y) => ({
    bubbles: true, cancelable: true, composed: true,
    pointerId: 7, pointerType: 'mouse', isPrimary: true,
    button: 0, buttons: 1, clientX: x, clientY: y
  });
  const cx = fr.left + fr.width / 2;
  const cy = fr.top + fr.height / 2;

  from.dispatchEvent(new PointerEvent('pointerdown', pt(cx, cy)));
  // 先挪一小步跨过 6px 阈值（这一下只让拖动开始，还没换位）
  from.dispatchEvent(new PointerEvent('pointermove', pt(cx - 24, cy)));
  out.startedClass = from.classList.contains('dragging');
  out.startedFlag = tabs.classList.contains('is-reordering');
  // 再移到「最新」左半边 → 应该插到它前面
  from.dispatchEvent(new PointerEvent('pointermove', pt(tr.left + 3, tr.top + tr.height / 2)));
  out.duringDrop = labels();
  from.dispatchEvent(new PointerEvent('pointerup', pt(tr.left + 3, tr.top + tr.height / 2)));
  await sleep(80);
  out.after = labels();
  out.stored = localStorage.getItem('forum-client:tabs:linuxdo');
  out.cleanup = { dragging: tabs.querySelectorAll('.tab.dragging').length, cls: tabs.classList.contains('is-reordering') };

  // 切大厅再回来：顺序要还在
  document.getElementById('hallBtn').click();
  await sleep(700);
  document.querySelector('.forum-card[data-forum-id="linuxdo"]').click();
  await sleep(900);
  out.reentered = labels();

  // 另一个论坛不受影响（V2EX 应保持原顺序）
  document.getElementById('hallBtn').click();
  await sleep(700);
  document.querySelector('.forum-card[data-forum-id="v2ex"]').click();
  await sleep(900);
  out.v2ex = labels();
  return out;
})()
