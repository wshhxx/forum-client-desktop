'use strict';

// linux.do 端到端验证：走真实的 Chromium 通道（ECH）抓列表与详情，再跑 Discourse 解析。
// 运行方式（必须用 electron 启动，Node 的 TLS 栈没有 ECH）：
//   electron test/linuxdo-e2e.js
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');

const adapter = require('../src/adapters/linuxdo');
const { fetchPage } = require('../src/services/fetcher');
const discourse = require('../src/services/discourse');

const OUT = path.join(__dirname, 'linuxdo-e2e.json');
const result = { steps: [] };
const log = (name, value) => {
  result.steps.push({ name, value });
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
};

app.disableHardwareAcceleration();
// H3/UDP 443 在这类网络里经常被限速或丢包，Chromium 要等探测失败才回退 TCP
if (process.env.NO_QUIC === '1') app.commandLine.appendSwitch('disable-quic');

const t0 = Date.now();

function step(name, fn) {
  const started = Date.now();
  return Promise.resolve()
    .then(fn)
    .then((value) => {
      log(name, { ms: Date.now() - started, ...value });
      return value;
    })
    .catch((error) => {
      log(name, { ms: Date.now() - started, error: error.message, status: error.status || 0 });
      return null;
    });
}

app.whenReady().then(async () => {
  app.configureHostResolver({
    secureDnsMode: 'secure',
    secureDnsServers: adapter.doh.providers
  });
  log('boot', { readyMs: Date.now() - t0 });

  // 0) 预热：DoH 端点响应慢且不稳（实测 0.4s～8s 甚至超时），
  //    先打一次轻量请求把 DNS/ECH/连接建立好，正式请求就快了。
  await step('warmup', async () => {
    const attempts = [];
    for (let i = 0; i < 3; i++) {
      const started = Date.now();
      try {
        await new Promise((resolve, reject) => {
          const request = net.request({ url: 'https://linux.do/cdn-cgi/trace' });
          const timer = setTimeout(() => reject(new Error('timeout')), 30000);
          let body = '';
          request.on('response', (res) => {
            res.on('data', (c) => { body += c.toString('utf8'); });
            res.on('end', () => {
              clearTimeout(timer);
              resolve({ status: res.statusCode, body });
            });
          });
          request.on('error', (e) => { clearTimeout(timer); reject(e); });
          request.end();
        }).then((res) => {
          attempts.push({
            try: i + 1,
            ms: Date.now() - started,
            status: res.status,
            trace: res.body.split('\n').filter((l) => /^(sni|http|ip)=/.test(l)).join(' ')
          });
          return res;
        });
        break;
      } catch (error) {
        attempts.push({ try: i + 1, ms: Date.now() - started, error: error.message });
      }
    }
    return { attempts };
  });

  // 1) 最新列表（走分区 session，和登录窗口一致）
  const list = await step('list', async () => {
    const url = 'https://linux.do/latest';
    const raw = await fetchPage(adapter, discourse.toApiUrl(url, 'list'));
    const parsed = discourse.parseList(raw, adapter, url);
    return {
      count: parsed.items.length,
      nextUrl: parsed.nextUrl,
      pinned: parsed.items.filter((i) => i.pinned).length,
      sample: parsed.items.slice(0, 3).map((i) => ({
        title: i.title.slice(0, 36),
        node: i.node,
        author: i.author,
        replies: i.replies,
        pinned: i.pinned
      })),
      items: parsed.items
    };
  });

  // 2) 分类列表
  await step('category', async () => {
    const url = 'https://linux.do/c/develop/4';
    const raw = await fetchPage(adapter, discourse.toApiUrl(url, 'list'));
    const parsed = discourse.parseList(raw, adapter, url);
    return { count: parsed.items.length, first: parsed.items[0] && parsed.items[0].title.slice(0, 30) };
  });

  // 3) 翻页
  if (list && list.nextUrl) {
    await step('page2', async () => {
      const raw = await fetchPage(adapter, discourse.toApiUrl(list.nextUrl, 'list'));
      const parsed = discourse.parseList(raw, adapter, list.nextUrl);
      return { count: parsed.items.length, nextUrl: parsed.nextUrl };
    });
  }

  // 4) 详情 + 回复
  const target = list && (list.items.find((i) => !i.pinned) || list.items[0]);
  if (target) {
    await step('topic', async () => {
      const raw = await fetchPage(adapter, discourse.toApiUrl(target.url, 'topic'));
      const topic = discourse.parseTopic(raw, adapter, target.url);
      return {
        title: topic.title.slice(0, 40),
        author: topic.author,
        contentLen: topic.content.length,
        replies: topic.replies.length,
        firstReply: topic.replies[0] && topic.replies[0].author,
        hasHtml: /<(p|div|img|a)[\s>]/i.test(topic.content)
      };
    });
  }

  // 5) 登录态接口（未登录应返回空对象或 401，不能崩）
  await step('session', async () => {
    const raw = await fetchPage(adapter, 'https://linux.do/session/current.json');
    return { length: raw.length, guest: !/"username"/.test(raw) };
  });

  app.exit(0);
});
