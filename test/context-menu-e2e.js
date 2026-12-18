'use strict';

// 右键菜单的端到端检查：真的派发右键，看 Electron 给的 params、落点判断和最终菜单项。
//   env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe test/context-menu-e2e.js
const path = require('path');
const { app, BrowserWindow, Menu } = require('electron');
const { buildContextMenu } = require('../src/services/context-menu');

const root = path.resolve(__dirname, '..');
const results = [];
const log = (name, ok, detail) => {
  results.push(ok);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' → ' + detail : ''}`);
};

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: true,
    webPreferences: { offscreen: false, sandbox: true }
  });

  // 与 src/main.js 的 readArticleForMenu 同构：落点必须在正文区里
  const readArticle = (x, y) =>
    win.webContents.executeJavaScript(
      `(() => {
        const detail = document.getElementById('detail');
        if (!detail || detail.classList.contains('hidden')) return null;
        const hit = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0});
        if (!hit || !detail.contains(hit)) return null;
        const body = detail.querySelector('.article');
        if (!body) return null;
        const text = body.innerText.trim();
        if (!text) return null;
        const titleNode = detail.querySelector('.detail-head h1') || detail.querySelector('h1');
        const replyNode = hit.closest('.reply-content');
        let url = '';
        try { url = (typeof current !== 'undefined' && current && current.url) || ''; } catch (_) {}
        return {
          title: titleNode ? titleNode.textContent.trim() : '',
          text,
          url,
          reply: replyNode ? replyNode.innerText.trim() : ''
        };
      })()`,
      true
    );

  let captured = null;
  let template = null;
  Menu.buildFromTemplate = (items) => {
    template = items;
    captured = items.filter((i) => i.type !== 'separator').map((i) => i.label || i.role);
    return { popup() {} };
  };

  win.webContents.on('context-menu', async (_event, params) => {
    const selected = String(params.selectionText || '').trim();
    const article = params.isEditable || selected ? null : await readArticle(params.x, params.y);
    template = buildContextMenu(params, {
      article,
      copy: (text) => (win.__copied = text),
      openExternal: (url) => (win.__opened = url)
    });
    captured = template.filter((i) => i.type !== 'separator').map((i) => i.label || i.role);
    win.__params = {
      editable: params.isEditable,
      selected: selected.slice(0, 12),
      link: params.linkURL,
      media: params.mediaType,
      article: Boolean(article)
    };
  });

  await win.loadURL(
    'file:///' + path.join(root, 'test/preview-app.html').replace(/\\/g, '/') + '?view=realtopic&theme=paper'
  );
  await new Promise((r) => setTimeout(r, 2400));

  const point = (selector, dx = 24, dy = 12) =>
    win.webContents.executeJavaScript(
      `(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n) return null;
        const r = n.getBoundingClientRect(); return { x: Math.round(r.left + ${dx}), y: Math.round(r.top + ${dy}) }; })()`,
      true
    );

  const rightClick = async (x, y) => {
    captured = null;
    win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'right', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'right', clickCount: 1 });
    await new Promise((r) => setTimeout(r, 300));
  };

  const hasArticle = await win.webContents.executeJavaScript(
    "Boolean(document.querySelector('#detail:not(.hidden) .article'))",
    true
  );
  log('详情页已渲染', hasArticle);

  // 1) 正文上右键（无选中）：整篇正文 + 全选
  let p = await point('.article p', 30, 10);
  await rightClick(p.x, p.y);
  log('正文右键：整篇正文 + 全选', JSON.stringify(captured) === JSON.stringify(['复制整篇正文', '全选']), JSON.stringify(captured));
  log('落点判定为正文', win.__params && win.__params.article === true && win.__params.selected === '', JSON.stringify(win.__params));

  // 2) 点「复制整篇正文」，剪贴板里应是 标题 + 链接 + 空行 + 正文
  const title = await win.webContents.executeJavaScript(
    "(document.querySelector('.detail-head h1') || {}).textContent.trim()",
    true
  );
  const item = (template || []).find((i) => i.label === '复制整篇正文');
  if (item) item.click();
  const copied = String(win.__copied || '');
  log(
    '整篇复制包含标题、链接与正文',
    copied.startsWith(title) && copied.includes('https://linux.do/t/') && copied.includes('占位正文'),
    JSON.stringify(copied.slice(0, 60))
  );

  // 3) 选中一段后右键：复制 + 全选
  await win.webContents.executeJavaScript(
    `(() => { const p = document.querySelector('.article p'); const r = document.createRange();
      r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`,
    true
  );
  await new Promise((r) => setTimeout(r, 100));
  p = await point('.article p', 30, 10);
  await rightClick(p.x, p.y);
  log('选中后右键：复制 + 全选', JSON.stringify(captured) === JSON.stringify(['复制', '全选']), JSON.stringify(captured));

  // 4) 图片上右键：图片两条，不塞整篇
  await win.webContents.executeJavaScript('getSelection().removeAllRanges()', true);
  p = await point('.article img', 30, 30);
  await rightClick(p.x, p.y);
  log(
    '图片右键：图片地址两条',
    JSON.stringify(captured) === JSON.stringify(['复制图片地址', '在浏览器中打开图片', '全选']),
    JSON.stringify(captured)
  );

  // 5) 某层回复里右键：复制这条回复 + 整篇
  p = await point('.reply-content p', 24, 8);
  await rightClick(p.x, p.y);
  log(
    '回复右键：复制这条回复 + 整篇',
    JSON.stringify(captured) === JSON.stringify(['复制这条回复', '复制整篇正文', '全选']),
    JSON.stringify(captured)
  );
  const replyItem = (template || []).find((i) => i.label === '复制这条回复');
  if (replyItem) replyItem.click();
  log('复制这条回复只含该楼文字', typeof win.__copied === 'string' && win.__copied.length > 0 && !win.__copied.includes('https://'), JSON.stringify(String(win.__copied).slice(0, 24)));

  // 6) 顶栏右键：不弹菜单
  p = await point('#forumBtn', 20, 8);
  await rightClick(p.x, p.y);
  log('顶栏右键不弹菜单', Array.isArray(captured) && captured.length === 0, JSON.stringify(captured));

  console.log('\n---');
  const ok = results.every(Boolean);
  console.log(ok ? '全部通过' : '有失败项');
  app.exit(ok ? 0 : 1);
});
