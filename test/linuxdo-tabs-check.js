'use strict';

// linux.do 的每个 tab 逐个跑一遍：能不能取到列表、翻页地址对不对、
// 列表行的分类归属是否落到声明里（尤其二级分类「网盘资源」）。
//   electron test/linuxdo-tabs-check.js
const { app, net, session } = require('electron');
const adapter = require('../src/adapters/linuxdo');
const { toApiUrl, parseList } = require('../src/services/discourse');

function get(url, ses) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, session: ses, useSessionCookies: true });
    req.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36');
    req.setHeader('Accept', 'application/json');
    let body = '';
    const timer = setTimeout(() => reject(new Error('timeout')), 30000);
    req.on('response', (res) => {
      res.on('data', (c) => (body += c.toString('utf8')));
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, body }); });
    });
    req.on('error', reject);
    req.end();
  });
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: adapter.doh.providers });
  const ses = session.fromPartition(adapter.partition || 'persist:forum-linuxdo');
  let bad = 0;

  for (const tab of adapter.tabs) {
    const api = toApiUrl(tab.url, 'list');
    try {
      const res = await get(api, ses);
      if (res.status !== 200) {
        console.log('FAIL', tab.label, api, res.status);
        bad += 1;
        continue;
      }
      const parsed = parseList(res.body, adapter, tab.url);
      const withNode = parsed.items.filter((item) => item.node).length;
      const ok = parsed.items.length > 0 && parsed.nextUrl;
      if (!ok) bad += 1;
      console.log(
        ok ? 'OK  ' : 'FAIL',
        tab.label.padEnd(6, '　'),
        `${parsed.items.length} 条`,
        `归属 ${withNode}/${parsed.items.length}`,
        `翻页 ${parsed.nextUrl ? '有' : '无'}`,
        '|',
        (parsed.items[0] || {}).title || ''
      );
    } catch (error) {
      bad += 1;
      console.log('FAIL', tab.label, 'ERR', error.message);
    }
  }

  console.log(bad === 0 ? 'LINUXDO_TABS_OK' : `LINUXDO_TABS_BAD(${bad})`);
  app.exit(bad === 0 ? 0 : 1);
});
