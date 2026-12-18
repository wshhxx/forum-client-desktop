'use strict';

// 验证候选 tab 的路径与翻页（分类 / 标签 / 热门 / 排行榜）。
const fs = require('fs');
const path = require('path');
const { app, net, session } = require('electron');
const adapter = require('../src/adapters/linuxdo');
const { parseList } = require('../src/services/discourse');

const OUT = path.join(__dirname, 'linuxdo-tabs.json');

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
  const pages = ['https://linux.do/hot', 'https://linux.do/top', 'https://linux.do/tag/原创', 'https://linux.do/tag/精华神帖'];
  const report = {};

  for (const page of pages) {
    const api = page.includes('.json') ? page : `${page}.json`;
    const target = /\.json$/.test(api) ? api : api;
    try {
      const res = await get(page.startsWith('https') ? toApi(page) : target, ses);
      const parsed = parseList(res.body, adapter, page);
      const second = parsed.nextUrl;
      const res2 = second ? await get(second, ses) : null;
      const parsed2 = res2 ? parseList(res2.body, adapter, second) : null;
      console.log(
        page,
        '\n  p1:', parsed.items.length, '条 |', (parsed.items[0] || {}).title,
        '\n  next:', second,
        '\n  p2:', parsed2 ? `${parsed2.items.length} 条 | ${(parsed2.items[0] || {}).title}` : '无'
      );
      report[page] = {
        count: parsed.items.length,
        next: second,
        count2: parsed2 ? parsed2.items.length : 0,
        first1: (parsed.items[0] || {}).title,
        first2: parsed2 ? (parsed2.items[0] || {}).title : ''
      };
    } catch (error) {
      console.log(page, 'ERR', error.message);
      report[page] = { error: error.message };
    }
  }
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  app.exit(0);
});

function toApi(page) {
  return `${page}.json`;
}
