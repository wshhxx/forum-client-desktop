'use strict';
// 抓 NGA / 4D4Y 的真实主题页，落成 HTML 供结构分析。
//   electron test/grab-topic.js nga
//   electron test/grab-topic.js 4d4y
const fs = require('fs');
const path = require('path');
const { app, net, session } = require('electron');

const which = process.argv.find((a) => a === 'nga' || a === '4d4y') || 'nga';
const adapter = require('../src/adapters/' + which);

function get(url, ses) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, session: ses, useSessionCookies: true });
    req.setHeader('User-Agent', adapter.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
    req.setHeader('Accept', 'text/html,application/xhtml+xml');
    const chunks = [];
    const timer = setTimeout(() => reject(new Error('timeout ' + url)), 30000);
    req.on('response', (res) => {
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        clearTimeout(timer);
        resolve({ status: res.statusCode, body: Buffer.concat(chunks) });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

// NGA 与 4D4Y 都可能返回 GBK，统一按 Content-Type 解码
function decode(buf, ct) {
  const m = /charset=([\w-]+)/i.exec(ct || '');
  const enc = (m && m[1]) || 'utf-8';
  try {
    return new TextDecoder(enc.toLowerCase()).decode(buf);
  } catch (_) {
    return buf.toString('utf8');
  }
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const ses = session.fromPartition(adapter.partition || 'persist:forum-' + which);
  try {
    const listUrl = which === 'nga' ? 'https://bbs.nga.cn/thread.php?fid=-7' : 'https://www.4d4y.com/forum/forumdisplay.php?fid=7';
    const list = await get(listUrl, ses);
    const html = decode(list.body, '');
    console.log('list', list.status, 'len', html.length);
    const pattern = which === 'nga' ? /read\.php\?tid=(\d+)/g : /viewthread\.php\?tid=(\d+)/g;
    const ids = [...new Set([...html.matchAll(pattern)].map((m) => m[1]))];
    console.log('tids', ids.length, ids.slice(0, 5));
    if (!ids.length) { console.error('no tid'); return app.exit(1); }
    const url = which === 'nga' ? `https://bbs.nga.cn/read.php?tid=${ids[0]}` : `https://www.4d4y.com/forum/viewthread.php?tid=${ids[0]}`;
    const res = await get(url, ses);
    const raw = res.body;
    // 头里带 charset 才能正确解码，这里先粗暴探测
    const enc = /charset=gbk|charset=gb2312|charset=gb18030/i.test(raw.slice(0, 2000).toString('latin1')) ? 'gb18030' : 'utf-8';
    const text = new TextDecoder(enc).decode(raw);
    const out = path.join(__dirname, which + '-topic.html');
    fs.writeFileSync(out, text, 'utf8');
    console.log('topic', url, res.status, 'len', text.length, 'enc', enc);
    console.log('saved', out);
  } catch (e) {
    console.error('ERR', e.message);
  }
  app.exit(0);
});
