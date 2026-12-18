'use strict';

// 探针：抓虎扑「查看评论」背后的接口。
// 做法：用隐藏窗口打开帖子，挂 CDP 的 Network 域，等页面稳定后点「查看评论」，
// 把所有新出现的 XHR 请求连响应体一起打出来。
const path = require('path');
const { app, BrowserWindow } = require('electron');

const URL = process.argv[2] || 'https://bbs.hupu.com/644135998.html';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: {
      partition: 'persist:forum-hupu',
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.webContents.setUserAgent(UA);
  const dbg = win.webContents.debugger;
  const seen = new Map();

  try {
    dbg.attach('1.3');
    await dbg.sendCommand('Network.enable');

    dbg.on('message', async (_e, method, params) => {
      if (method !== 'Network.responseReceived') return;
      const url = params.response.url;
      if (/\.(png|jpg|jpeg|gif|webp|woff2?|css|svg)(\?|$)/i.test(url)) return;
      if (!/hupu/.test(url)) return;
      seen.set(params.requestId, { url, status: params.response.status, type: params.type, mime: params.response.mimeType });
    });

    await Promise.race([
      win.loadURL(URL, { userAgent: UA }).catch((e) => console.log('load err', e.message)),
      wait(20000)
    ]);
    for (let i = 0; i < 12; i++) {
      const ok = await win.webContents.executeJavaScript(
        `Boolean(document.querySelector('.post-reply-list-container, h1'))`
      ).catch(() => false);
      if (ok) break;
      await wait(1000);
    }
    await wait(3000);
    console.log('--- 首屏已加载，开始点击「查看评论」 ---');
    const before = new Set(seen.keys());

    const clicked = await win.webContents.executeJavaScript(`(() => {
      const nodes = Array.prototype.slice.call(document.querySelectorAll('div,span'));
      const btn = nodes.filter(function (n) { return /^查看评论\\(\\d+\\)$/.test((n.textContent||'').trim()); })[0];
      if (!btn) return 'not-found';
      btn.scrollIntoView();
      btn.click();
      return 'clicked:' + btn.textContent.trim();
    })()`);
    console.log('click ->', clicked);

    await wait(5000);

    // 取所有新请求的响应体
    for (const [id, info] of seen) {
      if (before.has(id)) continue;
      let body = '';
      try {
        const r = await dbg.sendCommand('Network.getResponseBody', { requestId: id });
        body = r.body || '';
        if (r.base64Encoded) body = Buffer.from(body, 'base64').toString('utf8');
      } catch (err) {
        body = `<无响应体: ${err.message}>`;
      }
      console.log('\n=== ' + info.type + ' ' + info.status + ' ' + info.url);
      console.log(body.slice(0, 4000));
    }

    // 顺便看看点开后的 DOM 里评论长什么样
    const dom = await win.webContents.executeJavaScript(`(() => {
      const hits = Array.prototype.slice.call(document.querySelectorAll('[class*="comment"],[class*="reply-sub"],[class*="sub-reply"]'));
      return hits.slice(0, 5).map(function (n) { return n.className + ' :: ' + (n.textContent||'').slice(0,120); });
    })()`);
    console.log('\n--- 评论 DOM 抽样 ---');
    console.log(JSON.stringify(dom, null, 2));
  } catch (err) {
    console.error('ERROR', err);
  } finally {
    try { dbg.detach(); } catch (_) {}
    win.destroy();
    app.quit();
  }
});
