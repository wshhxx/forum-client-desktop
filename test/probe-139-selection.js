'use strict';

// 1.1.39 选区与点击回归（本地预览页，不连外网）：
//   正文里选中文字后仍能点「展开/收起回复」「展开引用」「展开楼中楼」，点置顶/打开别的帖子；
//   拖选松手补发的 click 仍不误触链接/行跳转。
//   node test/make-preview.js && env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS FC_SOFT_GL=1 npx electron test/probe-139-selection.js
const path = require('path');
const { app, BrowserWindow } = require('electron');

const root = path.resolve(__dirname, '..');

if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (win, script) => win.webContents.executeJavaScript(script, true);

const script = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 9000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  const press = (el) => {
    // 真实点击顺序：mousedown（捕获阶段记录按下前的选区）→ mouseup → click
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
    el.click();
  };
  const selectNode = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return String(sel).trim();
  };

  const out = {};

  // —— 进入 4D4Y 详情（预览夹具：6 楼挂 7/8/9 楼三条回复，4 楼有长引用）——
  const foldBtn = await waitFor(() => {
    const list = document.querySelector('.reply-list');
    if (!list) return null;
    const card = list.querySelector('.reply[data-floor="6"]');
    return card ? card.querySelector(':scope > .reply-body > .reply-fold') : null;
  });
  if (!foldBtn) return { error: '没有找到 6 楼的展开回复按钮' };
  const listEl = document.querySelector('.reply-list');
  const card6 = () => listEl.querySelector('.reply[data-floor="6"]');
  const fold6 = () => card6().querySelector(':scope > .reply-body > .reply-fold');
  const kids6 = () => card6().querySelector(':scope > .reply-body > .reply-kids');

  out.foldInitial = {
    label: fold6().textContent.replace(/\\s+/g, ' ').trim(),
    expanded: fold6().getAttribute('aria-expanded'),
    hidden: kids6().hidden,
    kids: kids6().querySelectorAll(':scope > .reply').length
  };

  // 1) 选中 6 楼正文后再点展开（旧逻辑会因为页面有选区直接把点击吞掉）
  const picked = selectNode(card6().querySelector(':scope > .reply-body > .reply-content'));
  out.selectedInReply = picked.slice(0, 16);
  press(fold6());
  await sleep(260);
  out.afterExpand = {
    expanded: fold6().getAttribute('aria-expanded'),
    hidden: kids6().hidden,
    label: fold6().textContent.replace(/\\s+/g, ' ').trim(),
    selectionKept: String(window.getSelection()).trim() === picked
  };

  // 2) 选区还在，再点同一颗按钮收起
  press(fold6());
  await sleep(260);
  out.afterCollapse = {
    expanded: fold6().getAttribute('aria-expanded'),
    hidden: kids6().hidden,
    label: fold6().textContent.replace(/\\s+/g, ' ').trim(),
    selectionStillThere: Boolean(String(window.getSelection()).trim())
  };

  // 3) 选中文字后点「展开楼中楼」（一次展开全部），再收起
  const allBtn = document.querySelector('.replies-fold-all');
  if (allBtn) {
    press(allBtn);
    await sleep(220);
    const openAll = {
      expanded: allBtn.getAttribute('aria-expanded'),
      label: allBtn.textContent.trim(),
      fold6Open: fold6().getAttribute('aria-expanded'),
      kidsVisible: !kids6().hidden
    };
    press(allBtn);
    await sleep(220);
    out.allFolds = {
      openAll,
      collapsed: {
        expanded: allBtn.getAttribute('aria-expanded'),
        label: allBtn.textContent.trim(),
        fold6Open: fold6().getAttribute('aria-expanded'),
        kidsHidden: kids6().hidden
      }
    };
  }

  // 4) 选中 4 楼正文/引用后点「展开引用」
  const card4 = listEl.querySelector('.reply[data-floor="4"]');
  const q = card4 && card4.querySelector('.q');
  const qMore = q && q.querySelector('.q-more');
  if (qMore) {
    const before = { folded: q.classList.contains('is-folded'), label: qMore.textContent.trim() };
    selectNode(q.querySelector('.q-b'));
    press(qMore);
    await sleep(180);
    const opened = { folded: q.classList.contains('is-folded'), label: qMore.textContent.trim() };
    press(qMore);
    await sleep(180);
    out.quote = { before, opened, foldedAgain: q.classList.contains('is-folded') };
  }

  // 5) 正文里加一颗测试链接：旧选区留着时点链接应照常外开；拖选松手落在链接上不误开
  const opened = [];
  window.forumApi.openExternal = async (u) => {
    opened.push(String(u));
  };
  const probeLink = document.createElement('a');
  probeLink.href = 'https://example.com/probe-link';
  probeLink.textContent = 'probe link';
  document.querySelector('.article').appendChild(probeLink);
  selectNode(card6().querySelector(':scope > .reply-body > .reply-content'));
  press(probeLink);
  await sleep(120);
  out.linkAfterOldSelection = opened.slice();
  probeLink.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  selectNode(probeLink);
  probeLink.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
  probeLink.click();
  await sleep(120);
  out.linkAfterDragSelect = opened.slice();

  // —— 列表：页面别处留有旧选区时，点帖子仍能正常打开 ——
  document.getElementById('hallBtn').click();
  await sleep(550);
  const card = await waitFor(() => document.querySelector('.forum-card[data-forum-id="4d4y"]'));
  card.click();
  await sleep(750);
  const rows = [...document.querySelectorAll('#list .row')].filter((r) => !r.querySelector('.pin'));
  out.listRows = rows.length;
  if (rows.length >= 1) {
    // 行本身是 <button>（文本不可选），选区放在页面另一处再点帖子
    const dummy = document.createElement('p');
    dummy.textContent = 'probe leftover selection';
    dummy.style.position = 'fixed';
    dummy.style.left = '-9999px';
    document.body.appendChild(dummy);
    selectNode(dummy);
    press(rows[0].querySelector('.row-title'));
    await sleep(700);
    out.openAfterOldSelection = {
      detailVisible: !document.getElementById('detail').classList.contains('hidden'),
      listHidden: document.getElementById('list').classList.contains('hidden'),
      title: (document.querySelector('.detail-head h1') || {}).textContent || ''
    };
  }

  return out;
})()`;

(async () => {
  await app.whenReady();
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    frame: false,
    backgroundColor: '#ffffff',
    webPreferences: { backgroundThrottling: false, webSecurity: true }
  });
  const file = path.join(root, 'test/preview-app.html').replace(/\\/g, '/');
  await win.loadURL('file:///' + file + '?view=topic&theme=apple');
  await sleep(1800);
  const data = await run(win, script);
  console.log(JSON.stringify(data, null, 2));

  const d = data || {};
  const checks = {
    '6 楼默认收起 3 条回复': d.foldInitial && d.foldInitial.hidden && d.foldInitial.kids === 3 && d.foldInitial.expanded === 'false',
    '选中正文后点「展开 N 条回复」仍能展开': d.afterExpand && d.afterExpand.expanded === 'true' && d.afterExpand.hidden === false && /收起 3 条回复/.test(d.afterExpand.label),
    '选区保留时再点同一按钮能收起': d.afterCollapse && d.afterCollapse.expanded === 'false' && d.afterCollapse.hidden === true && /展开 3 条回复/.test(d.afterCollapse.label),
    '选中文字后「展开/收起楼中楼」总开关可用': d.allFolds && d.allFolds.openAll.expanded === 'true' && d.allFolds.openAll.fold6Open === 'true' && d.allFolds.collapsed.expanded === 'false' && d.allFolds.collapsed.kidsHidden === true,
    '选中文字后「展开引用」仍能展开和收起': d.quote && d.quote.before.folded === true && d.quote.opened.folded === false && d.quote.foldedAgain === true,
    '旧选区留在正文时点链接照常打开': Array.isArray(d.linkAfterOldSelection) && d.linkAfterOldSelection.length === 1 && /example\.com\/probe-link/.test(d.linkAfterOldSelection[0]),
    '拖选文字松手落在链接上不误开': Array.isArray(d.linkAfterDragSelect) && d.linkAfterDragSelect.length === 1,
    '列表留有旧选区时点帖子能正常打开': d.openAfterOldSelection && d.openAfterOldSelection.detailVisible && d.openAfterOldSelection.listHidden
  };
  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(`PROBE ${Object.keys(checks).length - failed} pass, ${failed} fail`);
  app.exit(failed ? 1 : 0);
})().catch((error) => {
  console.log('PROBE ERROR:', error && error.message);
  app.exit(1);
});
