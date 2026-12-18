'use strict';

// 排查：Chromium 通道直连非 linux.do 站点是否正常（DoH 保持关闭）
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const OUT = path.join(__dirname, 'plain-trace.json');
app.disableHardwareAcceleration();
if (process.env.NO_QUIC === '1') app.commandLine.appendSwitch('disable-quic');

function trace(url, timeout = 20000) {
  const started = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      resolve({ url, ms: Date.now() - started, ...v });
    };
    const timer = setTimeout(() => done({ error: 'timeout' }), timeout);
    const request = net.request({ url });
    request.on('response', (res) => {
      let len = 0;
      res.on('data', (c) => { len += c.length; });
      res.on('end', () => { clearTimeout(timer); done({ status: res.statusCode, len, http: res.httpVersion }); });
    });
    request.on('error', (e) => { clearTimeout(timer); done({ error: e.message }); });
    request.end();
  });
}

app.whenReady().then(async () => {
  const urls = [
    'https://www.4d4y.com/forum/forumdisplay.php?fid=2',
    'https://global.v2ex.co/recent',
    'https://bbs.nga.cn/thread.php?fid=-7'
  ];
  const out = [];
  for (const url of urls) out.push(await trace(url));
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  app.exit(0);
});
