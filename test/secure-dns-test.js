'use strict';

// 验证「安全 DNS 按需开关」真的可控：
//   · 进 linux.do 时能切到 secure 并真的用 ECH 拿到内容；
//   · 离开后能切回 off（Electron 必须接受 secureDnsMode:'off'，否则等于全局常开）；
//   · 关闭状态下其它论坛仍按系统 DNS 正常访问。
// 运行：electron test/secure-dns-test.js
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const adapter = require('../src/adapters/linuxdo');
const secureDns = require('../src/services/secure-dns');

const OUT = path.join(__dirname, 'secure-dns-test.json');
const steps = [];
const log = (name, value) => {
  steps.push({ name, value });
  fs.writeFileSync(OUT, JSON.stringify({ steps }, null, 2));
};

function trace(url, timeout = 25000) {
  const started = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve({ ms: Date.now() - started, ...value });
    };
    const timer = setTimeout(() => done({ error: 'timeout' }), timeout);
    try {
      const request = net.request({ url });
      let body = '';
      request.on('response', (res) => {
        res.on('data', (c) => { body += c.toString('utf8'); });
        res.on('end', () => {
          clearTimeout(timer);
          const sni = (body.match(/^sni=(\S+)/m) || [])[1] || '';
          const http = (body.match(/^http=(\S+)/m) || [])[1] || '';
          done({ status: res.statusCode, sni, http });
        });
      });
      request.on('error', (err) => {
        clearTimeout(timer);
        done({ error: err.message });
      });
      request.end();
    } catch (err) {
      clearTimeout(timer);
      done({ error: err.message });
    }
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  secureDns.configure(adapter.doh.providers, { idleMs: 500 });
  log('configured', { available: secureDns.available(), enabled: secureDns.enabled() });

  // 1) 进 linux.do：切 secure，且真的能用 ECH 拿到内容
  secureDns.enter();
  log('enter', { enabled: secureDns.enabled() });
  const inside = await trace('https://linux.do/cdn-cgi/trace');
  log('linux.do under secure', inside);

  // 2) 离开（切到别的论坛）：必须立刻回到系统 DNS
  secureDns.leave();
  log('leave', { enabled: secureDns.enabled() });

  // 3) 关闭状态下访问另一个论坛：走系统 DNS，仍应正常 200
  const other = await trace('https://www.4d4y.com/forum/forumdisplay.php?fid=2');
  log('4d4y under off', { ms: other.ms, status: other.status, error: other.error });

  // 4) hold/drop：抓取期间不能被关掉
  secureDns.hold();
  secureDns.drop();
  log('hold+drop immediate', { enabled: secureDns.enabled() });
  await wait(900);
  log('after idle', { enabled: secureDns.enabled() });

  // 5) 再进一次，确认来回切换都稳
  secureDns.enter();
  const again = await trace('https://linux.do/latest.json?page=1', 25000);
  log('linux.do again', { ms: again.ms, status: again.status, error: again.error });
  secureDns.leave();
  log('final', { enabled: secureDns.enabled() });

  app.exit(0);
});
