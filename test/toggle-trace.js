"use strict";

// 排查：来回切一次 DoH 之后，Chromium 访问其它站点是否会被拖住
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const adapter = require('../src/adapters/linuxdo');
const secureDns = require('../src/services/secure-dns');

const OUT = path.join(__dirname, 'toggle-trace.json');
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

  out.push({ phase: 'A 未碰过 DoH', enabled: secureDns.enabled() });
  await trace(PAGE);

  secureDns.enter();
  out.push({ phase: 'B 进入 linux.do', enabled: secureDns.enabled() });
  secureDns.leave();
  out.push({ phase: 'C 离开', enabled: secureDns.enabled() });
  await trace(PAGE);

  secureDns.enter();
  await trace(PAGE);
  secureDns.leave();
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  app.exit(0);
});
