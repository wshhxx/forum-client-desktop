'use strict';

// 1.1.33 真实 Electron 主进程 + 渲染层验证：
//   启动即自动检查更新、设置 → 更新 分组（当前版本 / 自动检查开关 / 手动检查 / 已是最新）
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-133-ui.js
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

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-133-ui-'));
process.env.FC_USER_DATA = temp;

// 跳过 GitHub，只验证本地更新目录；放一个 99.9.9 的假安装包
fs.writeFileSync(path.join(temp, 'update.json'), JSON.stringify({ github: false }));
fs.mkdirSync(path.join(temp, 'updates'), { recursive: true });
const fakeExe = path.join(temp, 'updates', 'ForumClient-99.9.9-x64.exe');
fs.writeFileSync(fakeExe, Buffer.alloc(20 * 1024 * 1024 + 128));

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
  await sleep(600);

  // 不点任何按钮，等启动后的自动检查把横幅推上来
  let banner = null;
  for (let i = 0; i < 32; i += 1) {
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

  // 打开设置，查看「更新」分组
  await run(win, `document.querySelector('.hall-settings').click()`);
  await sleep(400);
  const settingsInitial = await run(
    win,
    `(() => ({
      groups: Array.from(document.querySelectorAll('#settingsModal .set-group-title')).map((el) => el.textContent),
      auto: document.getElementById('setAutoUpdate').getAttribute('aria-checked'),
      hasCheckBtn: Boolean(document.getElementById('setCheckUpdate')),
      ver: document.getElementById('setAppVer').textContent,
      hint: document.getElementById('setUpdateHint').textContent
    }))()`
  );

  // 关闭 / 重新开启自动检查
  await run(win, `document.getElementById('setAutoUpdate').click()`);
  await sleep(500);
  const autoOff = await run(
    win,
    `(() => ({
      aria: document.getElementById('setAutoUpdate').getAttribute('aria-checked'),
      status: document.getElementById('setStatus').textContent
    }))()`
  );
  const diskOff = JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8')).autoCheckUpdate;
  await run(win, `document.getElementById('setAutoUpdate').click()`);
  await sleep(700);
  const autoOn = await run(win, `document.getElementById('setAutoUpdate').getAttribute('aria-checked')`);
  const diskOn = JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8')).autoCheckUpdate;

  // 手动检查：有新版
  await run(win, `document.getElementById('setCheckUpdate').click()`);
  await sleep(900);
  const manualFound = await run(
    win,
    `(() => ({
      btn: document.getElementById('setCheckUpdate').textContent,
      hint: document.getElementById('setUpdateHint').textContent,
      chip: !document.getElementById('updateChip').classList.contains('hidden')
    }))()`
  );

  // 删掉假安装包，再手动检查一次：应提示已是最新
  try {
    fs.rmSync(fakeExe, { force: true });
  } catch (_) {
    // 忽略
  }
  await sleep(1500);
  await run(win, `document.getElementById('setCheckUpdate').click()`);
  await sleep(900);
  const manualLatest = await run(
    win,
    `(() => ({
      btn: document.getElementById('setCheckUpdate').textContent,
      hint: document.getElementById('setUpdateHint').textContent
    }))()`
  );

  const checks = {
    '启动后无需点击就自动发现新版本（横幅 + 胶囊）': Boolean(banner) && /发现新版本/.test(banner.text) && /9\.9\.9/.test(banner.text) && banner.chip === true,
    '设置弹窗新增「更新」分组': settingsInitial.groups.includes('更新'),
    '默认开启启动自动检查并显示当前版本': settingsInitial.auto === 'true' && settingsInitial.hasCheckBtn && settingsInitial.ver.startsWith('v') && /当前版本/.test(settingsInitial.hint),
    '自动检查开关可关闭并落盘': autoOff.aria === 'false' && diskOff === false && /已关闭自动检查/.test(autoOff.status),
    '自动检查开关可重新开启并落盘': autoOn === 'true' && diskOn === true,
    '手动检查发现新版本并更新提示': /发现/.test(manualFound.btn) && /发现新版本 v99\.9\.9/.test(manualFound.hint) && manualFound.chip === true,
    '没有新版时提示已是最新': manualLatest.btn === '已是最新' && /当前已是最新版本/.test(manualLatest.hint)
  };
  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(JSON.stringify({ banner, settingsInitial, autoOff, manualFound, manualLatest }, null, 2));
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
