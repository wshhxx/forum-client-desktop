'use strict';

// 1.1.34 Apple 视觉验证（真实 Electron 主进程 + 渲染层）：
//   默认浅色主题 / 系统色与字体栈 / 一体式标题栏与拖动区 / 主题切换同步窗口按钮区 /
//   设置分组、iOS 开关、滑块填充 / 分段控件标签 / 卡片圆角
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-apple-ui.js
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

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-apple-ui-'));
process.env.FC_USER_DATA = temp;
fs.writeFileSync(path.join(temp, 'update.json'), JSON.stringify({ github: false }));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (win, script) => win.webContents.executeJavaScript(script, true);

// Electron 只提供 setTitleBarOverlay 没有读取接口：在原型上记录调用参数，
// 验证主题切换时是否正确同步了窗口按钮区的配色。
const overlayCalls = [];
const origSetOverlay = BrowserWindow.prototype.setTitleBarOverlay;
if (typeof origSetOverlay === 'function') {
  BrowserWindow.prototype.setTitleBarOverlay = function patched(opts) {
    overlayCalls.push(opts);
    return origSetOverlay.call(this, opts);
  };
}
const overlayOf = () => overlayCalls[overlayCalls.length - 1] || null;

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
  await sleep(500);

  const base = await run(
    win,
    `(() => {
      const cs = getComputedStyle(document.body);
      const row = document.querySelector('.toolbar-row');
      const rowCs = getComputedStyle(row);
      const card = document.querySelector('.forum-card');
      const cardCs = card ? getComputedStyle(card) : null;
      const title = document.querySelector('.hall-title');
      return {
        theme: document.documentElement.dataset.theme,
        nativeChrome: document.documentElement.classList.contains('native-chrome'),
        integrated: Boolean(window.forumApi && window.forumApi.integratedChrome),
        bg: cs.backgroundColor,
        font: cs.fontFamily,
        accent: cs.getPropertyValue('--accent').trim(),
        surface: cs.getPropertyValue('--surface').trim(),
        rowRegion: rowCs.webkitAppRegion || rowCs.getPropertyValue('-webkit-app-region'),
        rowPaddingRight: rowCs.paddingRight,
        rowHeight: row.offsetHeight,
        cardRadius: cardCs ? cardCs.borderRadius : '',
        cardBg: cardCs ? cardCs.backgroundColor : '',
        titleSize: title ? getComputedStyle(title).fontSize : '',
        titleWeight: title ? getComputedStyle(title).fontWeight : '',
        themeCards: Array.from(document.querySelectorAll('#themeGrid .theme-card')).map((b) => b.dataset.theme)
      };
    })()`
  );

  // 打开主题面板 → 切到深色
  await run(win, `document.getElementById('themeBtn').click()`);
  await sleep(250);
  await run(win, `document.querySelector('#themeGrid .theme-card[data-theme="night"]').click()`);
  await sleep(500);
  const nightOverlay = overlayOf();
  const dark = await run(
    win,
    `(() => {
      const cs = getComputedStyle(document.body);
      const add = document.querySelector('.hall-add');
      return {
        theme: document.documentElement.dataset.theme,
        bg: cs.backgroundColor,
        accent: cs.getPropertyValue('--accent').trim(),
        addBg: add ? getComputedStyle(add).backgroundColor : '',
        saved: localStorage.getItem('forum-client:theme')
      };
    })()`
  );

  // 切回浅色（面板点击后会自动收起，重新打开再点）
  await run(win, `document.getElementById('themeBtn').click()`);
  await sleep(200);
  await run(win, `document.querySelector('#themeGrid .theme-card[data-theme="apple"]').click()`);
  await sleep(450);
  const backOverlay = overlayOf();

  // 打开设置：分组卡片、iOS 开关绿色、滑块填充比例
  await run(win, `document.querySelector('.hall-settings').click()`);
  await sleep(300);
  const settings = await run(
    win,
    `(() => {
      const sw = document.getElementById('setCloseToTray');
      const swCs = getComputedStyle(sw);
      const knob = getComputedStyle(sw.querySelector('.switch-knob'));
      const range = document.getElementById('setReadWidth');
      const before = range.style.getPropertyValue('--range-pct');
      range.value = '120';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      const after = range.style.getPropertyValue('--range-pct');
      const ratio = document.documentElement.style.getPropertyValue('--read-ratio');
      range.value = '100';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      const group = document.querySelector('.set-group');
      const groupCs = group ? getComputedStyle(group) : null;
      const nameCs = getComputedStyle(document.querySelector('.set-name'));
      return {
        switchOn: sw.classList.contains('on'),
        switchBg: swCs.backgroundColor,
        switchRadius: swCs.borderRadius,
        knobRadius: knob.borderRadius,
        rangeBefore: before,
        rangeAfter: after,
        ratio,
        groupRadius: groupCs ? groupCs.borderRadius : '',
        groupCount: document.querySelectorAll('.set-group').length,
        nameWeight: nameCs.fontWeight
      };
    })()`
  );
  await sleep(500);
  await run(win, `document.getElementById('settingsClose').click()`);
  await sleep(300);

  // 进入论坛：分段控件式标签
  // 真实网络下板块数据返回有快有慢：先等当前板块高亮出来（最多 8 秒）再量样式，
  // 否则偶尔会在标签刚建好、active 还没落上的瞬间读到透明底。
  await run(win, `document.querySelector('.forum-card[data-forum-id="v2ex"]').click()`);
  for (let i = 0; i < 54; i += 1) {
    const ready = await run(
      win,
      `(() => {
        const a = document.querySelector('.tab.active');
        return Boolean(a) && getComputedStyle(a).backgroundColor === 'rgb(255, 255, 255)';
      })()`
    );
    if (ready) break;
    await sleep(150);
  }
  const tabs = await run(
    win,
    `(() => {
      const wrap = document.getElementById('tabs');
      const active = document.querySelector('.tab.active');
      if (!wrap || !active) return null;
      const w = getComputedStyle(wrap);
      const a = getComputedStyle(active);
      const before = getComputedStyle(active, '::before');
      return {
        bg: w.backgroundColor,
        radius: w.borderRadius,
        gap: w.gap,
        activeBg: a.backgroundColor,
        activeRadius: a.borderRadius,
        activeShadow: a.boxShadow,
        beforeDisplay: before.display,
        count: wrap.querySelectorAll('.tab').length
      };
    })()`
  );

  const checks = {
    '默认主题为 Apple 浅色': base.theme === 'apple' && base.saved !== 'night' && base.themeCards.join(',') === 'apple,night,mint,sepia',
    '浅色窗口底与表面使用 Apple 灰白': /245, 245, 247/.test(base.bg) && base.surface === '#ffffff' && base.accent === '#0071e3',
    '字体栈优先 SF Pro / 苹方': /SF Pro Text/.test(base.font) && /PingFang SC/.test(base.font),
    '大厅标题为 30px 粗体': base.titleSize === '30px' && Number(base.titleWeight) >= 700,
    '卡片使用大圆角白底': base.cardRadius === '20px' && base.cardBg === 'rgb(255, 255, 255)',
    'Windows 启用一体式标题栏与拖动区': base.integrated === true && base.nativeChrome === true && base.rowRegion === 'drag' && parseFloat(base.rowPaddingRight) >= 120 && base.rowHeight >= 44,
    '切到深色后窗口底与强调色变为 Apple 深色': dark.theme === 'night' && /22, 22, 24/.test(dark.bg) && dark.accent === '#0a84ff' && dark.saved === 'night',
    '主进程已调用一体式标题栏同步接口': overlayCalls.length >= 2,
    '切到深色后标题栏按钮区同步深色': Boolean(nightOverlay) && /161618/i.test(nightOverlay.color || '') && /f5f5f7/i.test(nightOverlay.symbolColor || '') && nightOverlay.height === 48,
    '切回浅色后标题栏按钮区恢复浅色': Boolean(backOverlay) && /f5f5f7/i.test(backOverlay.color || '') && /1d1d1f/i.test(backOverlay.symbolColor || ''),
    '设置分组为圆角卡片且标题加粗': settings.groupCount >= 5 && settings.groupRadius === '14px' && Number(settings.nameWeight) >= 600,
    'iOS 风格开关：系统绿药丸 + 圆形滑块': settings.switchOn === true && settings.switchBg === 'rgb(52, 199, 89)' && settings.switchRadius === '999px' && settings.knobRadius === '50%',
    '滑块按比例用强调色填充': settings.rangeBefore === '50%' && settings.rangeAfter === '75%' && settings.ratio === '1.2',
    '板块导航为分段控件（白底药丸激活）': Boolean(tabs) && /118, 118, 128/.test(tabs.bg) && tabs.radius === '11px' && tabs.activeBg === 'rgb(255, 255, 255)' && tabs.activeRadius === '9px' && tabs.beforeDisplay === 'none' && tabs.count >= 10
  };
  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(JSON.stringify({ base, dark, settings, tabs, overlayCalls, nightOverlay, backOverlay }, null, 2));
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
