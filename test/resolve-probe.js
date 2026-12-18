'use strict';

// 直接看解析结果，证明「DoH 只对 linux.do 生效」：
//   · 进 linux.do 时：linux.do 解析出 Cloudflare 的真实 IP（DoH + ECH 的来源）
//   · 离开之后：linux.do 回到系统 DNS 的污染答案，其它论坛的解析全程不变
// 运行：electron test/resolve-probe.js
const fs = require('fs');
const path = require('path');
const { app, session } = require('electron');

const adapter = require('../src/adapters/linuxdo');
const secureDns = require('../src/services/secure-dns');

const OUT = path.join(__dirname, 'resolve-probe.json');
const rows = [];

function save() {
  fs.writeFileSync(OUT, JSON.stringify(rows, null, 2));
}

async function resolveHost(host) {
  try {
    const result = await session.defaultSession.resolveHost(host);
    return (result.endpoints || []).map((e) => e.address).join(',') || '(空)';
  } catch (err) {
    return 'ERR ' + err.message;
  }
}

async function record(label, host) {
  const addresses = await resolveHost(host);
  rows.push({ label, host, addresses });
  save();
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  secureDns.configure(adapter.doh.providers, { idleMs: 300 });

  await record('DoH 关闭：linux.do', 'linux.do');
  await record('DoH 关闭：www.4d4y.com', 'www.4d4y.com');

  secureDns.enter();
  rows.push({ label: '进入 linux.do', enabled: secureDns.enabled() });
  save();
  await record('DoH 开启：linux.do', 'linux.do');
  await record('DoH 开启：www.4d4y.com', 'www.4d4y.com');

  secureDns.leave();
  rows.push({ label: '离开 linux.do', enabled: secureDns.enabled() });
  save();
  await record('离开后：linux.do', 'linux.do');
  await record('离开后：www.4d4y.com', 'www.4d4y.com');

  app.exit(0);
});
