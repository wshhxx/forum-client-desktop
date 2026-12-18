"use strict";

// 排查：linux.do 那次被 RESET 之后，紧接着访问别的站点会不会被拖住
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const adapter = require('../src/adapters/linuxdo');
const secureDns = require('../src/services/secure-dns');

const OUT = path.join(__dirname, 'reset-trace.json');
const out = [];
app.disableHardwareAcceleration();

function trace(url, timeout = 20000) {
  const started = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      const rec = { url, ms: Date.now() - started, ...v };
      out.push(rec);
      fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
      resolve(rec);
    };
    const timer = setTimeout(() => done({ error: 'timeout' }), timeout);
    const request = net.request({ url });
    request.on('response', (res) => {
      let len = 0;
      res.on('data', (c) => { len += c.length; });
      res.on('end', () => { clearTimeout(timer); done({ status: res.statusCode, len }); });
    });
    request.on('error', (e) => { clearTimeout(timer); done({ error: e.message }); });
    request.end();
  });
}

const PAGE = 'https://www.4d4y.com/forum/forumdisplay.php?fid=2';

app.whenReady().then(async () => {
  secureDns.configure(adapter.doh.providers, { idleMs: 300 });

  for (let round = 1; round <= 2; round += 1) {
    out.push({ round, phase: 'DoH 关闭时访问 linux.do（预期被重置）' });
    await trace('https://linux.do/latest.json', 12000);
    secureDns.enter();
    await trace('https://linux.do/latest.json', 12000);
    secureDns.leave();
    out.push({ round, phase: '重置之后再访问 4D4Y' });
    await trace(PAGE);
  }

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  app.exit(0);
});
