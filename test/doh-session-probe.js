'use strict';

// 验证：app.configureHostResolver 是否对分区 session 生效。
const fs = require('fs');
const path = require('path');
const { app, net, session } = require('electron');

const OUT = path.join(__dirname, 'doh-session.json');
const DOH = ['https://test.ddd.oaifree.com/query-dns', 'https://a.ddd.oaifree.com/query-dns'];

app.disableHardwareAcceleration();

function hit(label, ses) {
  const started = Date.now();
  return new Promise((resolve) => {
    const request = net.request({
      url: 'https://linux.do/cdn-cgi/trace',
      ...(ses ? { session: ses } : {})
    });
    request.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36');
    const timer = setTimeout(() => resolve({ label, ms: Date.now() - started, error: 'timeout' }), 20000);
    let body = '';
    request.on('response', (res) => {
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        clearTimeout(timer);
        resolve({
          label,
          ms: Date.now() - started,
          status: res.statusCode,
          trace: body.split('\n').filter((l) => /^(sni|http)=/.test(l)).join(' ')
        });
      });
    });
    request.on('error', (e) => { clearTimeout(timer); resolve({ label, ms: Date.now() - started, error: e.message }); });
    request.end();
  });
}

app.whenReady().then(async () => {
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: DOH });

  const results = [];
  results.push(await hit('default', null));
  results.push(await hit('default-2', null));

  const persist = session.fromPartition('persist:forum-linuxdo');
  results.push(await hit('persist:forum-linuxdo', persist));

  const temp = session.fromPartition('forum-probe-temp');
  results.push(await hit('temp-partition', temp));

  fs.writeFileSync(OUT, JSON.stringify({ results }, null, 2));
  app.exit(0);
});
