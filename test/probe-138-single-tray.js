'use strict';

// 1.1.38 单实例 + 托盘图标验证（真实 Electron 主进程 + 渲染层）：
//   1) 主窗口隐藏到托盘后再次启动第二个实例：第二个进程退出、不新开窗口，原窗口被叫回前台
//   2) 托盘图标：16~64px 十一档 PNG + 13 档 tray.ico（小图 32 位 BMP 条目），Windows 走 ICO 路径图按像素取图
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

  // --- 托盘图标资源：各缩放档位尺寸齐全且像素尺寸准确 ---
  const sizes = [16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64];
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
  checks['托盘 PNG 十一档尺寸齐全（16~64px）'] = iconInfo.every((i) => i.exists && i.w === i.size && i.h === i.size);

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
  checks['多倍率托盘图（1x~3x 六个表示，非 Windows 兜底）'] = !trayImage.isEmpty() && trayImage.getSize().width === 16 &&
    [1, 1.25, 1.5, 2, 2.5, 3].every((s) => scales.includes(s));

  // --- 1.1.40：Windows 托盘改为 .ico 路径图，按通知区物理像素原样取图 ---
  // Electron 的 Tray 在 Windows 上走 NativeImage::GetHICON(SM_CXSMICON)：只有 .ico 路径图
  // 才会 ReadICOFromPath(size) → LoadImage 取对应条目；multirep 会落到 16px 的 1x 位图，
  // 被系统拉伸到 32px 发虚。这里核对 tray.ico 各档位齐全、小图是未压缩 BMP 条目、像素正确。
  const parseIco = (buf) => {
    const map = {};
    const n = buf.readUInt16LE(4);
    for (let i = 0; i < n; i += 1) {
      const o = 6 + i * 16;
      const size = buf[o] === 0 ? 256 : buf[o];
      const len = buf.readUInt32LE(o + 8);
      const off = buf.readUInt32LE(o + 12);
      map[size] = buf.slice(off, off + len);
    }
    return map;
  };
  const trayPngSizes = [16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64];
  const trayIco = parseIco(fs.readFileSync(path.join(root, 'build', 'tray.ico')));
  const expectIcoSizes = trayPngSizes.concat([128, 256]);
  const icoOk = expectIcoSizes.every((size) => {
    const entry = trayIco[size];
    if (!entry) return false;
    if (size <= 64) {
      return entry.readUInt32LE(0) === 40 && entry.readInt32LE(4) === size &&
        entry.readInt32LE(8) === size * 2 && entry.readUInt16LE(14) === 32;
    }
    return entry.slice(0, 8).toString('hex') === '89504e470d0a1a0a';
  });
  checks['托盘 ICO 覆盖 16~256 十三档（≤64px 为未压缩 BMP 条目）'] = icoOk;

  // Windows 实际加载路径：ico 路径创建 NativeImage（hicon_path_）应成功且非空
  const icoNative = nativeImage.createFromPath(path.join(root, 'build', 'tray.ico'));
  checks['托盘 ICO 可直接作为 NativeImage 路径图加载'] = !icoNative.isEmpty() && icoNative.getSize().width >= 16;

  // 200% 缩放下通知区取 32px 条目：从 BMP 条目解出像素，应为蓝色主体 + 白色气泡
  const entry32 = trayIco[32];
  const px32 = Buffer.alloc(32 * 32 * 4);
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      const s = 40 + ((31 - y) * 32 + x) * 4;
      const d = (y * 32 + x) * 4;
      px32[d] = entry32[s + 2];
      px32[d + 1] = entry32[s + 1];
      px32[d + 2] = entry32[s];
      px32[d + 3] = entry32[s + 3];
    }
  }
  let blue32 = 0, white32 = 0, opaque32 = 0;
  for (let i = 0; i < px32.length; i += 4) {
    const r = px32[i], g = px32[i + 1], b = px32[i + 2], a = px32[i + 3];
    if (a < 200) continue;
    opaque32 += 1;
    if (b > 150 && b - r > 60) blue32 += 1;
    if (r > 200 && g > 200 && b > 200) white32 += 1;
  }
  checks['32px 托盘条目蓝色主体与白色气泡清晰可辨'] = opaque32 >= 900 && blue32 >= 600 && white32 >= 80;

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
