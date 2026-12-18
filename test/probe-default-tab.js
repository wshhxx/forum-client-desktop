(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const active = () => {
    const node = document.getElementById('tabs').querySelector('.tab.active');
    return node ? node.textContent.trim() : '';
  };
  const state = () => ({ url: current.url, active: active() });
  const card = (id) => document.querySelector(`.forum-card[data-forum-id="${id}"]`);
  const home = async () => { document.getElementById('hallBtn').click(); await sleep(600); };
  const out = {};
  const forum = adapters.find((a) => a.id === '4d4y');
  ['linuxdo', '4d4y'].forEach((id) => localStorage.removeItem('forum-client:tabs:' + id));

  // 1) 没有排序记录：仍是站点首页（4D4Y = 奇客怪谈 fid=7）
  card('4d4y').click();
  await sleep(800);
  out.noOrder = state();
  await home();

  // 2) 排序第一位是需登录的 Discovery，但未登录 → 顺延到下一个
  localStorage.setItem('forum-client:tabs:4d4y', JSON.stringify(['discovery', 'geek', 'phone']));
  forum.loggedIn = false;
  card('4d4y').click();
  await sleep(800);
  out.authFirstNotLoggedIn = state();
  await home();

  // 3) 登录后 → 就按排序走，打开 Discovery
  forum.loggedIn = true;
  card('4d4y').click();
  await sleep(800);
  out.authFirstLoggedIn = state();
  await home();
  localStorage.removeItem('forum-client:tabs:4d4y');

  // 4) 把「原创」拖到第一位，回大厅再进来 → 默认就是「原创」
  card('linuxdo').click();
  await sleep(900);
  const list = document.getElementById('tabs');
  const from = list.querySelector('[data-tab-id="original"]');
  const to = list.querySelector('[data-tab-id="latest"]');
  const fr = from.getBoundingClientRect();
  const tr = to.getBoundingClientRect();
  const pt = (x, y) => ({ bubbles: true, cancelable: true, composed: true, pointerId: 11, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y });
  from.dispatchEvent(new PointerEvent('pointerdown', pt(fr.left + fr.width / 2, fr.top + fr.height / 2)));
  from.dispatchEvent(new PointerEvent('pointermove', pt(fr.left + fr.width / 2 - 20, fr.top + fr.height / 2)));
  from.dispatchEvent(new PointerEvent('pointermove', pt(tr.left + 3, tr.top + tr.height / 2)));
  from.dispatchEvent(new PointerEvent('pointerup', pt(tr.left + 3, tr.top + tr.height / 2)));
  await sleep(150);
  out.afterDragStillHere = state();
  await home();
  card('linuxdo').click();
  await sleep(900);
  out.reentered = state();
  out.head = [].map.call(list.children, (b) => b.textContent.trim()).slice(0, 3);
  return out;
})()
