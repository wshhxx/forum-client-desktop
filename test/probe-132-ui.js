'use strict';

// 1.1.32 真实 Electron 主进程 + 渲染层验证：
//   大厅更新横幅、板块管理弹窗（隐藏/添加/排序/恢复）、设置（关闭最小化/阅读比例）、关闭隐藏到托盘
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-132-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-132-ui-'));
process.env.FC_USER_DATA = temp;

// 跳过 GitHub，只验证本地更新目录 → 大厅横幅链路；放一个 99.9.9 的假安装包
fs.writeFileSync(path.join(temp, 'update.json'), JSON.stringify({ github: false }));
fs.mkdirSync(path.join(temp, 'updates'), { recursive: true });
fs.writeFileSync(path.join(temp, 'updates', 'ForumClient-99.9.9-x64.exe'), Buffer.alloc(20 * 1024 * 1024 + 128));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (win, script) => win.webContents.executeJavaScript(script, true);

(async () => {
  require('../src/main.js');
  await app.whenReady();
  let win = null;
  for (let i = 0; i < 120 && !win; i += 1) {
    win = BrowserWindow.getAllWindows()[0] || null;
    if (!win) await sleep(100);
  }
  if (!win) {
    console.log('PROBE FAIL: 窗口没有创建');
    app.exit(1);
    return;
  }
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => {
      win.webContents.once('did-finish-load', resolve);
      setTimeout(resolve, 8000);
    });
  }
  await sleep(1000);

  // 等更新检查把横幅推上来
  let banner = null;
  for (let i = 0; i < 40; i += 1) {
    banner = await run(
      win,
      `(() => {
        const el = document.querySelector('.update-banner');
        return el ? { text: el.textContent.replace(/\\s+/g, ' ').trim(), chip: !document.getElementById('updateChip').classList.contains('hidden') } : null;
      })()`
    );
    if (banner) break;
    await sleep(250);
  }
  const bannerShown = Boolean(banner);
  if (banner) {
    await run(win, `document.querySelector('.update-banner [data-update-act="dismiss"]').click()`);
    await sleep(300);
  }
  const afterDismiss = await run(
    win,
    `(() => ({
      banner: Boolean(document.querySelector('.update-banner')),
      dismissed: localStorage.getItem('forum-client:update-dismissed') || ''
    }))()`
  );

  // 进入 V2EX（切板块不依赖网络加载完），验证 12 个默认板块
  await run(win, `document.querySelector('.forum-card[data-forum-id="v2ex"]').click()`);
  await sleep(450);
  const initialTabs = await run(
    win,
    `(() => ({
      tabs: Array.from(document.querySelectorAll('#tabs .tab')).map((b) => b.textContent),
      hasManage: Boolean(document.getElementById('tabManageBtn')),
      tabbarVisible: getComputedStyle(document.querySelector('.tabbar')).display !== 'none'
    }))()`
  );

  // 打开板块管理 → 隐藏「技术」→ 添加自定义板块 → 上移 → 恢复默认 → Esc 关闭
  await run(win, `document.getElementById('tabManageBtn').click()`);
  await sleep(250);
  const modalOpen = await run(
    win,
    `(() => ({
      open: !document.getElementById('tabsModal').classList.contains('hidden'),
      rows: document.querySelectorAll('#tabsMgrList .tm-row').length
    }))()`
  );
  await run(
    win,
    `(() => {
      const row = Array.from(document.querySelectorAll('#tabsMgrList .tm-row')).find((r) => r.dataset.key === 'tech');
      if (row) row.querySelector('input[data-act="toggle"]').click();
    })()`
  );
  await sleep(250);
  const afterHide = await run(
    win,
    `(() => ({
      tabs: Array.from(document.querySelectorAll('#tabs .tab')).map((b) => b.textContent),
      prefs: localStorage.getItem('forum-client:tab-prefs:v2ex') || '',
      status: document.getElementById('tabsMgrStatus').textContent
    }))()`
  );
  await run(
    win,
    `(() => {
      document.getElementById('tabsAddName').value = '我的板块';
      document.getElementById('tabsAddUrl').value = 'https://global.v2ex.co/?tab=custom';
      document.getElementById('tabsAddForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`
  );
  await sleep(250);
  const afterAdd = await run(
    win,
    `(() => ({
      tabs: Array.from(document.querySelectorAll('#tabs .tab')).map((b) => b.textContent),
      rows: document.querySelectorAll('#tabsMgrList .tm-row').length,
      customRows: document.querySelectorAll('#tabsMgrList .tm-row.custom').length,
      prefs: localStorage.getItem('forum-client:tab-prefs:v2ex') || '',
      status: document.getElementById('tabsMgrStatus').textContent
    }))()`
  );
  await run(
    win,
    `(() => {
      const row = Array.from(document.querySelectorAll('#tabsMgrList .tm-row')).find((r) => r.classList.contains('custom'));
      if (row) row.querySelector('button[data-act="up"]').click();
    })()`
  );
  await sleep(200);
  const afterMove = await run(
    win,
    `(() => ({
      tabs: Array.from(document.querySelectorAll('#tabs .tab')).map((b) => b.textContent),
      order: JSON.parse(localStorage.getItem('forum-client:tabs:v2ex') || '[]')
    }))()`
  );
  await run(win, `document.getElementById('tabsReset').click()`);
  await sleep(200);
  const afterReset = await run(
    win,
    `(() => ({
      tabs: Array.from(document.querySelectorAll('#tabs .tab')).map((b) => b.textContent),
      prefs: localStorage.getItem('forum-client:tab-prefs:v2ex'),
      order: localStorage.getItem('forum-client:tabs:v2ex')
    }))()`
  );
  await run(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(200);
  const modalClosed = await run(win, `document.getElementById('tabsModal').classList.contains('hidden')`);

  // 回大厅 → 设置：关闭最小化开关 + 两个阅读比例滑块
  await run(win, `document.getElementById('hallBtn').click()`);
  await sleep(400);
  await run(win, `document.querySelector('.hall-settings').click()`);
  await sleep(350);
  const settingsInitial = await run(
    win,
    `(() => ({
      open: !document.getElementById('settingsModal').classList.contains('hidden'),
      tray: document.getElementById('setCloseToTray').getAttribute('aria-checked'),
      width: document.getElementById('setReadWidth').value,
      font: document.getElementById('setReadFont').value,
      widthVal: document.getElementById('setReadWidthVal').textContent,
      fontVal: document.getElementById('setReadFontVal').textContent
    }))()`
  );
  await run(win, `document.getElementById('setCloseToTray').click()`);
  await sleep(500);
  const trayOff = await run(win, `document.getElementById('setCloseToTray').getAttribute('aria-checked')`);
  const diskTrayOff = JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8')).closeToTray;
  await run(win, `document.getElementById('setCloseToTray').click()`);
  await sleep(500);
  const trayOn = await run(win, `document.getElementById('setCloseToTray').getAttribute('aria-checked')`);
  const diskTrayOn = JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8')).closeToTray;

  await run(
    win,
    `(() => {
      const w = document.getElementById('setReadWidth');
      w.value = '120';
      w.dispatchEvent(new Event('input', { bubbles: true }));
      w.dispatchEvent(new Event('change', { bubbles: true }));
      const f = document.getElementById('setReadFont');
      f.value = '115';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.dispatchEvent(new Event('change', { bubbles: true }));
    })()`
  );
  await sleep(800);
  const reading = await run(
    win,
    `(() => ({
      ratio: getComputedStyle(document.documentElement).getPropertyValue('--read-ratio').trim(),
      fontScale: getComputedStyle(document.documentElement).getPropertyValue('--read-font-scale').trim(),
      widthVal: document.getElementById('setReadWidthVal').textContent,
      fontVal: document.getElementById('setReadFontVal').textContent,
      status: document.getElementById('setStatus').textContent
    }))()`
  );
  const diskReading = JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8'));
  await run(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(200);

  // 关闭按钮：默认隐藏到托盘（窗口不销毁、不可见或最小化）；再重新显示出来
  win.close();
  await sleep(600);
  const afterClose = {
    destroyed: win.isDestroyed(),
    visible: win.isVisible(),
    minimized: win.isMinimized()
  };
  if (!win.isDestroyed()) {
    win.show();
    await sleep(400);
  }
  const afterShow = win.isDestroyed() ? { destroyed: true, visible: false } : { destroyed: false, visible: win.isVisible() };

  const checks = {
    '大厅出现新版本横幅并标明来源': bannerShown && /发现新版本/.test(banner.text) && /9\.9\.9/.test(banner.text) && /本地更新目录/.test(banner.text),
    '更新胶囊同步显示': bannerShown && banner.chip === true,
    '忽略此版本后横幅消失并记住': afterDismiss.banner === false && afterDismiss.dismissed === '99.9.9',
    '进入论坛显示默认 12 个板块且有管理入口': initialTabs.tabs.length === 12 && initialTabs.hasManage && initialTabs.tabbarVisible,
    '板块管理弹窗打开并列出全部板块': modalOpen.open === true && modalOpen.rows === 12,
    '取消勾选后顶栏隐藏该板块并落盘': !afterHide.tabs.includes('技术') && afterHide.tabs.length === 11 && /"hidden":\["tech"\]/.test(afterHide.prefs),
    '手动添加板块出现在顶栏与列表': afterAdd.tabs.includes('我的板块') && afterAdd.customRows === 1 && afterAdd.rows === 13 && /custom-/.test(afterAdd.prefs),
    '自定义板块可上移排序': afterMove.tabs.indexOf('我的板块') >= 0 && afterMove.order.indexOf('custom-') === 0 || afterMove.tabs.indexOf('我的板块') < afterMove.tabs.indexOf('技术') || afterMove.tabs.indexOf('我的板块') === 10,
    '恢复默认板块清除偏好': afterReset.tabs.length === 12 && afterReset.prefs === null && afterReset.order === null,
    'Esc 关闭板块管理弹窗': modalClosed === true,
    '设置弹窗含关闭最小化开关与两个比例滑块': settingsInitial.open && settingsInitial.tray === 'true' && settingsInitial.width === '100' && settingsInitial.font === '100' && settingsInitial.widthVal === '100%' && settingsInitial.fontVal === '100%',
    '关闭最小化开关可关闭并落盘': trayOff === 'false' && diskTrayOff === false && trayOn === 'true' && diskTrayOn === true,
    '阅读比例实时生效并落盘': reading.ratio === '1.2' && reading.fontScale === '1.15' && reading.widthVal === '120%' && reading.fontVal === '115%' && diskReading.readWidth === 120 && diskReading.readFont === 115,
    '点关闭后窗口不退出而是隐藏/最小化': afterClose.destroyed === false && (afterClose.visible === false || afterClose.minimized === true),
    '窗口可重新显示': afterShow.destroyed === false && afterShow.visible === true
  };
  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(JSON.stringify({ banner, afterHide, afterAdd, afterMove, afterReset, reading, afterClose }, null, 2));
  console.log(`PROBE ${Object.keys(checks).length - failed} pass, ${failed} fail`);

  try {
    fs.rmSync(temp, { recursive: true, force: true });
  } catch (_) {
    // 忽略
  }
  app.exit(failed ? 1 : 0);
})().catch((error) => {
  console.log('PROBE ERROR:', error && error.stack);
  app.exit(1);
});
