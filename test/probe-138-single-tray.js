'use strict';

// 1.1.38 单实例 + 托盘图标验证（真实 Electron 主进程 + 渲染层）：
//   1) 主窗口隐藏到托盘后再次启动第二个实例：第二个进程退出、不新开窗口，原窗口被叫回前台
//   2) 托盘图标按 Windows 缩放档位提供 16/20/24/32/40/48 六张清晰 PNG，多倍率合一
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-138-single-tray.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow, nativeImage } = require('electron');

if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-138-single-'));
process.env.FC_USER_DATA = temp;
fs.writeFileSync(path.join(temp, 'update.json'), JSON.stringify({ github: false }));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = {};

function launchSecond() {
  const env = Object.assign({}, process.env, { FC_USER_DATA: temp });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  return spawn(process.execPath, [root, '--no-sandbox'], { cwd: root, env, stdio: 'ignore' });
}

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
  await sleep(800);

  // --- 单实例：先关到托盘，再启动第二个实例 ---
  checks['启动时主窗口可见'] = win.isVisible() === true;
  const shown = [];
  win.on('show', () => shown.push(Date.now()));
  win.close();
  await sleep(600);
  checks['点关闭后隐藏到托盘（托盘创建成功）'] = win.isDestroyed() === false && win.isVisible() === false;

  const winIdBefore = win.id;
  let maxWindows = 0;
  const poll = setInterval(() => {
    maxWindows = Math.max(maxWindows, BrowserWindow.getAllWindows().length);
  }, 80);
  const before = shown.length;
  const child = launchSecond();
  const childExit = await new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { child.kill(); } catch (_) {}
        resolve('timeout');
      }
    }, 20000);
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(code);
    });
    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve('error');
    });
  });
  await sleep(900);
  clearInterval(poll);

  const all = BrowserWindow.getAllWindows();
  checks['第二个实例启动后自行退出（不常驻）'] = childExit === 0;
  checks['期间没有开出第二个窗口'] = maxWindows <= 1 && all.length === 1 && all[0].id === winIdBefore;
  checks['原窗口被叫回前台（托盘里重新显示）'] = win.isVisible() === true && win.isDestroyed() === false && shown.length > before;
  checks['原窗口未最小化'] = win.isMinimized() === false;

  // --- 托盘图标资源：六档尺寸齐全且像素尺寸准确 ---
  const sizes = [16, 20, 24, 32, 40, 48];
  const iconInfo = [];
  for (const size of sizes) {
    const file = path.join(root, 'build', `tray-${size}.png`);
    const exists = fs.existsSync(file);
    let w = 0, h = 0;
    if (exists) {
      const buf = fs.readFileSync(file);
      w = buf.readUInt32BE(16);
      h = buf.readUInt32BE(20);
    }
    iconInfo.push({ size, exists, w, h });
  }
  checks['托盘六档 PNG 齐全且尺寸正确'] = iconInfo.every((i) => i.exists && i.w === i.size && i.h === i.size);

  // 16px 图标应当是蓝色主调并带白色气泡（不是空白或褪色图）
  const png16 = fs.readFileSync(path.join(root, 'build', 'tray-16.png'));
  const img16 = nativeImage.createFromBuffer(png16);
  const bmp16 = img16.toBitmap();
  let blue = 0, white = 0, opaque = 0;
  for (let i = 0; i < bmp16.length; i += 4) {
    const b = bmp16[i], g = bmp16[i + 1], r = bmp16[i + 2], a = bmp16[i + 3];
    if (a < 200) continue;
    opaque += 1;
    if (b > 150 && b - r > 60) blue += 1;
    if (r > 200 && g > 200 && b > 200) white += 1;
  }
  checks['16px 图标蓝色主体与白色气泡清晰可辨'] = opaque >= 180 && blue >= 80 && white >= 16;

  // 多倍率合一：按 Windows 100%~300% 缩放给同一张图六个表示
  const trayImage = nativeImage.createEmpty();
  for (const [scaleFactor, size] of [[1, 16], [1.25, 20], [1.5, 24], [2, 32], [2.5, 40], [3, 48]]) {
    trayImage.addRepresentation({
      scaleFactor,
      width: size,
      height: size,
      buffer: fs.readFileSync(path.join(root, 'build', `tray-${size}.png`))
    });
  }
  const scales = trayImage.getScaleFactors();
  checks['多倍率托盘图（1x~3x 六个表示）'] = !trayImage.isEmpty() && trayImage.getSize().width === 16 &&
    [1, 1.25, 1.5, 2, 2.5, 3].every((s) => scales.includes(s));

  // ICO 仍保留全部尺寸，应用图标/快捷方式不回退
  const ico = fs.readFileSync(path.join(root, 'build', 'icon.ico'));
  const icoSizes = [];
  for (let i = 0; i < ico.readUInt16LE(4); i += 1) {
    const o = 6 + i * 16;
    icoSizes.push(ico[o] === 0 ? 256 : ico[o]);
  }
  checks['应用/快捷方式 ICO 含 16~256 多尺寸'] = [16, 32, 48, 256].every((s) => icoSizes.includes(s));

  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    console.log(pass ? 'OK  ' : 'FAIL', name);
    if (!pass) failed += 1;
  }
  console.log(`PROBE ${Object.keys(checks).length - failed} pass, ${failed} fail`);
  app.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log('PROBE FAIL:', e && e.message ? e.message : e);
  app.exit(1);
});
