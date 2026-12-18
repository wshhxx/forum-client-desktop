'use strict';

// 端到端：在真实 Electron 主进程里走一遍「探测 → 添加 → 列表/详情加载 → 删除」。
// 用临时 userData 与本地假站点，不碰真实数据也不依赖外网。
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/e2e-custom.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-e2e-'));
process.env.FC_USER_DATA = temp;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const siteJson = JSON.stringify({
  title: '本地测试社区',
  description: 'end to end',
  archetypes: [],
  categories: [{ id: 1, name: '综合', slug: 'general', color: '0088CC' }]
});
const latestJson = JSON.stringify({
  topic_list: {
    topics: [
      {
        id: 11,
        title: 'E2E 测试主题',
        slug: 'e2e',
        category_id: 1,
        posts_count: 2,
        created_at: '2026-12-18T00:00:00Z',
        last_posted_at: '2026-12-18T00:30:00Z',
        pinned: false
      }
    ],
    more_topics_url: ''
  }
});
const topicJson = JSON.stringify({
  id: 11,
  title: 'E2E 测试主题',
  category: { name: '综合' },
  posts_count: 2,
  post_stream: {
    stream: [101, 102],
    posts: [
      { id: 101, post_number: 1, username: 'alice', created_at: '2026-12-18T00:00:00Z', cooked: '<p>主帖内容</p>' },
      { id: 102, post_number: 2, username: 'bob', created_at: '2026-12-18T00:10:00Z', cooked: '<p>回复内容</p>' }
    ]
  }
});
const pageHtml =
  '<!DOCTYPE html><html><head><meta name="generator" content="Discourse 3.2"><meta name="theme-color" content="#2b6cb0"><link rel="icon" href="/icon.png"><title>本地测试社区</title></head><body><div class="ember-view"></div></body></html>';

// 1×1 透明 PNG，用来验证图标下载与 data URL 落盘
const iconPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (status, type, body) => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(body);
  };
  if (url.pathname === '/') return send(200, 'text/html; charset=utf-8', pageHtml);
  if (url.pathname === '/site.json') return send(200, 'application/json; charset=utf-8', siteJson);
  if (url.pathname === '/latest.json') return send(200, 'application/json; charset=utf-8', latestJson);
  if (url.pathname === '/t/11.json') return send(200, 'application/json; charset=utf-8', topicJson);
  if (url.pathname === '/icon.png') return send(200, 'image/png', iconPng);
  return send(404, 'text/plain; charset=utf-8', 'not found');
});

function runInPage(win, script) {
  return win.webContents.executeJavaScript(script, true);
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  require('../src/main.js');

  await app.whenReady();
  let win = null;
  for (let i = 0; i < 120 && !win; i += 1) {
    win = BrowserWindow.getAllWindows()[0] || null;
    if (!win) await sleep(100);
  }
  if (!win) {
    console.log('E2E FAIL: 主窗口没有创建');
    app.exit(1);
    return;
  }
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => {
      win.webContents.once('did-finish-load', resolve);
      setTimeout(resolve, 8000);
    });
  }
  await sleep(600);

  // 1) 探测 + 添加 + 列表/详情加载
  const first = await runInPage(
    win,
    `(async () => {
      const res = await window.forumApi.discoverForum(${JSON.stringify(`${base}/`)});
      const added = await window.forumApi.addForum({ adapter: res.adapter, name: '本地测试社区', iconUrls: res.iconUrls || [] });
      const list = await window.forumApi.list();
      const entry = list.find((item) => item.id === added.entry.id);
      const page = await window.forumApi.page({ id: added.entry.id, url: entry.homeUrl, kind: 'list' });
      const row = page.items && page.items[0];
      const topic = row ? await window.forumApi.page({ id: added.entry.id, url: row.url, kind: 'topic' }) : null;
      return {
        kind: res.kind,
        iconUrls: res.iconUrls || [],
        color: res.adapter.color,
        adapterId: added.entry.id,
        name: added.entry.name,
        custom: added.entry.custom,
        authEnabled: added.entry.authEnabled,
        logo: added.entry.logo,
        tabs: (entry.tabs || []).map((tab) => tab.label),
        listCount: page.items ? page.items.length : 0,
        firstTitle: row && row.title,
        topicTitle: topic && topic.title,
        topicAuthor: topic && topic.author,
        topicContent: topic && topic.content,
        replies: topic ? topic.replies.length : 0
      };
    })()`
  );
  const savedFile = path.join(temp, 'adapters', `${first.adapterId}.json`);
  const fileAfterAdd = fs.existsSync(savedFile);
  let savedAdapter = null;
  try {
    savedAdapter = JSON.parse(fs.readFileSync(savedFile, 'utf8'));
  } catch (_) {
    savedAdapter = null;
  }

  // 2) 删除自定义论坛；再移除一个内置论坛、确认落盘、恢复；最后切换 linux.do 内置代理
  const second = await runInPage(
    win,
    `(async () => {
      const removed = await window.forumApi.removeForum(${JSON.stringify(first.adapterId)});
      const afterRemove = await window.forumApi.list();

      await window.forumApi.removeForum('v2ex');
      const afterHideBuiltin = await window.forumApi.list();
      const hiddenSettings = await window.forumApi.getSettings();

      await window.forumApi.restoreForums();
      const afterRestore = await window.forumApi.list();
      const restoredSettings = await window.forumApi.getSettings();

      await window.forumApi.setSetting('linuxdoBuiltinProxy', false);
      const proxyOff = await window.forumApi.getSettings();
      const listAfterProxyOff = await window.forumApi.list();

      return {
        removed: Boolean(removed && removed.ok),
        stillThere: afterRemove.some((item) => item.id === ${JSON.stringify(first.adapterId)}),
        hiddenNames: (hiddenSettings.hidden || []).map((item) => item.id),
        v2exAfterHide: afterHideBuiltin.some((item) => item.id === 'v2ex'),
        v2exAfterRestore: afterRestore.some((item) => item.id === 'v2ex'),
        hiddenAfterRestore: (restoredSettings.hidden || []).length,
        proxyOff: proxyOff.linuxdoBuiltinProxy,
        linuxdoStillListed: listAfterProxyOff.some((item) => item.id === 'linuxdo')
      };
    })()`
  );
  const fileAfterRemove = fs.existsSync(savedFile);
  let settingsOnDisk = null;
  try {
    settingsOnDisk = JSON.parse(fs.readFileSync(path.join(temp, 'settings.json'), 'utf8'));
  } catch (_) {
    settingsOnDisk = null;
  }

  const checks = {
    '识别为 Discourse': first.kind === 'discourse',
    '添加后进入列表且为自定义': first.custom === true && first.name === '本地测试社区',
    '登录能力已生成': first.authEnabled === true,
    '板块标签生成': first.tabs.length >= 4,
    '配置文件落盘': fileAfterAdd === true,
    '列表加载到 1 条': first.listCount === 1 && first.firstTitle === 'E2E 测试主题',
    '详情标题与作者': first.topicTitle === 'E2E 测试主题' && first.topicAuthor === 'alice',
    '详情正文与回复': /主帖内容/.test(first.topicContent) && first.replies === 1,
    '探测到站点图标与主题色': first.iconUrls.some((u) => u.endsWith('/icon.png')) && first.color === '#2b6cb0',
    '图标下载为 data URL 并入库': /^data:image\/png;base64,/.test(first.logo) && savedAdapter && /^data:image\/png;base64,/.test(savedAdapter.logo),
    '删除自定义成功': second.removed === true && second.stillThere === false,
    '删除自定义后配置文件清掉': fileAfterRemove === false,
    '内置论坛可移除': second.v2exAfterHide === false && second.hiddenNames.includes('v2ex'),
    '内置论坛可恢复': second.v2exAfterRestore === true && second.hiddenAfterRestore === 0,
    'linux.do 内置代理可关闭并落盘': second.proxyOff === false && settingsOnDisk && settingsOnDisk.linuxdoBuiltinProxy === false,
    '关闭内置代理后 linux.do 仍在大厅': second.linuxdoStillListed === true
  };
  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(JSON.stringify(first, null, 2));
  console.log(`E2E ${Object.keys(checks).length - failed} pass, ${failed} fail`);

  try {
    fs.rmSync(temp, { recursive: true, force: true });
  } catch (_) {
    // 忽略
  }
  server.close();
  app.exit(failed ? 1 : 0);
})().catch((error) => {
  console.log('E2E ERROR:', error && error.stack);
  server.close();
  app.exit(1);
});
