'use strict';

// 真实 Electron 主进程 + 真实渲染层：验证大厅移除内置论坛、恢复、设置弹窗开关。
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-manage-ui.js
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

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-manage-ui-'));
process.env.FC_USER_DATA = temp;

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
  await sleep(900);

  const initial = await run(
    win,
    `(() => {
      window.confirm = () => true;
      window.alert = () => {};
      return {
        cards: Array.from(document.querySelectorAll('.forum-card')).map((c) => c.dataset.forumId),
        deleteButtons: document.querySelectorAll('.card-del').length,
        hasSettingsBtn: Boolean(document.querySelector('.hall-settings')),
        hasRestoreChip: Boolean(document.querySelector('.hall-restore'))
      };
    })()`
  );

  // 移除内置 V2EX
  await run(win, `document.querySelector('.card-del[data-del-id="v2ex"]').click()`);
  await sleep(900);
  const afterRemove = await run(
    win,
    `(() => ({
      cards: Array.from(document.querySelectorAll('.forum-card')).map((c) => c.dataset.forumId),
      restoreText: (document.querySelector('.hall-restore') || {}).textContent || '',
      sub: (document.querySelector('.hall-sub') || {}).textContent || ''
    }))()`
  );
  const settingsAfterRemove = fs.existsSync(path.join(temp, 'settings.json'))
    ? JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8'))
    : null;

  // 点顶部「已移除 1 个内置论坛 · 恢复」
  await run(win, `document.querySelector('.hall-restore').click()`);
  await sleep(900);
  const afterRestore = await run(
    win,
    `(() => ({
      cards: Array.from(document.querySelectorAll('.forum-card')).map((c) => c.dataset.forumId),
      hasRestoreChip: Boolean(document.querySelector('.hall-restore'))
    }))()`
  );

  // 打开设置 → 读取开关 → 关闭 → 再打开
  await run(win, `document.querySelector('.hall-settings').click()`);
  await sleep(500);
  const settingsOpen = await run(
    win,
    `(() => ({
      open: !document.getElementById('settingsModal').classList.contains('hidden'),
      checked: document.getElementById('setLinuxdoProxy').getAttribute('aria-checked'),
      hint: document.getElementById('setBuiltinHint').textContent
    }))()`
  );
  await run(win, `document.getElementById('setLinuxdoProxy').click()`);
  await sleep(1200);
  const proxyOff = await run(
    win,
    `(() => ({
      checked: document.getElementById('setLinuxdoProxy').getAttribute('aria-checked'),
      on: document.getElementById('setLinuxdoProxy').classList.contains('on'),
      status: document.getElementById('setStatus').textContent
    }))()`
  );
  const diskAfterOff = fs.existsSync(path.join(temp, 'settings.json'))
    ? JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8'))
    : null;

  await run(win, `document.getElementById('setLinuxdoProxy').click()`);
  await sleep(1200);
  const proxyOn = await run(
    win,
    `(() => ({
      checked: document.getElementById('setLinuxdoProxy').getAttribute('aria-checked'),
      status: document.getElementById('setStatus').textContent
    }))()`
  );
  const diskAfterOn = fs.existsSync(path.join(temp, 'settings.json'))
    ? JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8'))
    : null;

  // Esc 关闭设置弹窗
  await run(win, `document.getElementById('settingsModal').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(300);
  const closedByEsc = await run(win, `document.getElementById('settingsModal').classList.contains('hidden')`);

  const checks = {
    '大厅 6 张卡片且每张都有移除按钮': initial.cards.length === 6 && initial.deleteButtons === 6,
    '有设置按钮、初始没有恢复提示': initial.hasSettingsBtn && !initial.hasRestoreChip,
    '移除内置论坛后卡片消失': !afterRemove.cards.includes('v2ex') && afterRemove.cards.length === 5,
    '出现恢复提示': /1 个内置论坛/.test(afterRemove.restoreText) && /5 个论坛/.test(afterRemove.sub),
    '隐藏状态落盘': settingsAfterRemove && Array.isArray(settingsAfterRemove.hiddenForums) && settingsAfterRemove.hiddenForums.includes('v2ex'),
    '点恢复后内置论坛回来': afterRestore.cards.includes('v2ex') && afterRestore.cards.length === 6 && !afterRestore.hasRestoreChip,
    '设置弹窗打开且开关默认开': settingsOpen.open && settingsOpen.checked === 'true',
    '关闭内置代理：界面与落盘一致': proxyOff.checked === 'false' && proxyOff.on === false && diskAfterOff && diskAfterOff.linuxdoBuiltinProxy === false && /关闭/.test(proxyOff.status),
    '重新开启内置代理': proxyOn.checked === 'true' && diskAfterOn && diskAfterOn.linuxdoBuiltinProxy === true && /开启/.test(proxyOn.status),
    'Esc 关闭设置弹窗': closedByEsc === true
  };
  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(JSON.stringify({ initial, afterRemove, afterRestore, settingsOpen, proxyOff, proxyOn }, null, 2));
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
