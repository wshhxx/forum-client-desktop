'use strict';

// 通用版式截图工具。
//   electron test/shot.js query="view=linuxdo" out=test/ui-linuxdo.png w=1440 h=900
// 可选 probe=<js 文件路径>：加载后再执行一段 JS，其返回值写到 <out>.log（排查用）。
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const root = path.resolve(__dirname, '..');
const opts = {};
for (const arg of process.argv.slice(2)) {
  const i = arg.indexOf('=');
  if (i > 0) opts[arg.slice(0, i)] = arg.slice(i + 1);
}

const query = opts.query || 'view=hall';
const out = path.resolve(root, opts.out || 'test/ui-shot.png');
const width = Number(opts.w || 1440);
const height = Number(opts.h || 900);

app.disableHardwareAcceleration();
// 机器内存吃紧时 GPU 进程会一起退出（exit_code=5 → gpu_data_manager FATAL），
// 截图前用 FC_SOFT_GL=1 把它关掉，走纯软件合成。
if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}
// 系统是 200% 缩放时 capturePage 会按 2 倍像素出图（2358 宽），
// 看图工具会显示成裁切后的局部、看起来像被放大了。截图统一按 1 倍出。
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    backgroundColor: '#1b1b1d',
    webPreferences: { offscreen: false, webSecurity: true }
  });
  const file = path.join(root, 'test/preview-app.html').replace(/\\/g, '/');
  await win.loadURL('file:///' + file + '?' + query);
  if (opts.show) {
    // 隐藏窗口的截图拿到的是最后一帧合成结果，浮层这类后画上去的东西可能不在里面。
    // 需要看浮层时用 show=1，让窗口真正显示出来（不抢焦点）。
    win.showInactive();
  }
  await new Promise((r) => setTimeout(r, 1600));
  // 缩放比例会被 Chromium 按 host 记进 profile，上一次 zoom=2.6 会污染下一次截图。
  // 所以每次都显式设一次（不传 zoom 就归 1）。
  win.webContents.setZoomFactor(Number(opts.zoom || 1));
  await new Promise((r) => setTimeout(r, 900));

  if (opts.probe) {
    const code = fs.readFileSync(path.resolve(root, opts.probe), 'utf8');
    let text;
    try {
      text = JSON.stringify(await win.webContents.executeJavaScript(code, true));
    } catch (err) {
      text = 'ERROR ' + err.message;
    }
    fs.writeFileSync(out + '.log', text + '\n');
    await new Promise((r) => setTimeout(r, 1800));
  }

  const image = await win.capturePage();
  fs.writeFileSync(out, image.toPNG());
  app.quit();
});
