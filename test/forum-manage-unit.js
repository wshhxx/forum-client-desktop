'use strict';

// 论坛管理（1.1.31）：设置存储、内置论坛隐藏/恢复、linux.do 内置代理开关、站点图标识别与下载
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

process.env.FC_USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-manage-'));

const settings = require('../src/services/settings');
const discover = require('../src/services/discover');
const {
  getAdapters,
  getAdapter,
  reloadAdapters,
  hideBuiltinAdapter,
  restoreBuiltinAdapters,
  hiddenAdapters,
  builtinAdapters
} = require('../src/adapters');

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) {
    pass += 1;
    console.log('OK  ', name);
  } else {
    fail += 1;
    console.log('FAIL', name, extra === undefined ? '' : `→ ${extra}`);
  }
}

(async () => {
  /* ------------------------------- 设置存储 ------------------------------- */
  const initial = settings.getAll();
  ok('默认开启 linux.do 内置代理', initial.linuxdoBuiltinProxy === true);
  ok('默认没有被隐藏的论坛', Array.isArray(initial.hiddenForums) && initial.hiddenForums.length === 0);
  ok('默认关闭窗口最小化到托盘', initial.closeToTray === true);
  ok('默认阅读宽度与字号比例都是 100', initial.readWidth === 100 && initial.readFont === 100);
  ok('默认开启启动时自动检查更新', initial.autoCheckUpdate === true);

  settings.set('readWidth', 999);
  ok('阅读宽度上限夹到 140', settings.getAll().readWidth === 140);
  settings.set('readWidth', 10);
  ok('阅读宽度下限夹到 60', settings.getAll().readWidth === 60);
  settings.set('readFont', 999);
  ok('正文字号上限夹到 130', settings.getAll().readFont === 130);
  settings.set('readFont', 1);
  ok('正文字号下限夹到 85', settings.getAll().readFont === 85);
  settings.set('readWidth', 100);
  settings.set('readFont', 100);
  settings.set('closeToTray', false);
  ok('关闭最小化到托盘开关可保存', settings.getAll().closeToTray === false);
  settings.set('closeToTray', true);
  settings.set('autoCheckUpdate', false);
  ok('关闭自动检查更新开关可保存', settings.getAll().autoCheckUpdate === false);
  settings.set('autoCheckUpdate', true);
  ok('重新开启自动检查更新', settings.getAll().autoCheckUpdate === true);

  settings.set('linuxdoBuiltinProxy', false);
  ok('关闭开关后读回 false', settings.getAll().linuxdoBuiltinProxy === false);
  reloadAdapters();
  const off = getAdapter('linuxdo');
  ok('关闭后 linux.do 不再带 doh 配置', Boolean(off) && off.doh === null, JSON.stringify(off && off.doh));
  ok('关闭后仍保留 Chromium 网络栈', Boolean(off) && off.network === 'chromium');
  ok('其它论坛不受影响', Boolean(getAdapter('v2ex')) && getAdapter('v2ex').id === 'v2ex');

  settings.set('linuxdoBuiltinProxy', true);
  reloadAdapters();
  const on = getAdapter('linuxdo');
  ok('重新开启后恢复 doh 配置', Boolean(on) && on.doh && on.doh.enabled === true);
  ok('设置写入 settings.json', fs.existsSync(path.join(process.env.FC_USER_DATA, 'settings.json')));

  /* --------------------------- 内置论坛隐藏 / 恢复 --------------------------- */
  ok('内置论坛共 6 个', builtinAdapters().length === 6);
  ok('初始大厅有 6 个内置论坛', getAdapters().filter((item) => !item.custom).length === 6);

  ok('隐藏 v2ex 返回 true', hideBuiltinAdapter('v2ex') === true);
  ok('隐藏后列表里没有 v2ex', !getAdapters().some((item) => item.id === 'v2ex'));
  ok('getAdapter 也取不到被隐藏的论坛', getAdapter('v2ex') === null);
  ok('hiddenAdapters 列出 v2ex', hiddenAdapters().map((item) => item.id).join(',') === 'v2ex');
  ok('重复隐藏返回 false', hideBuiltinAdapter('v2ex') === false);
  ok('其余内置论坛还在', getAdapters().filter((item) => !item.custom).length === 5);

  let rejected = false;
  try {
    hideBuiltinAdapter('not-builtin');
  } catch (_) {
    rejected = true;
  }
  ok('非内置 id 不能走隐藏接口', rejected);

  const restored = restoreBuiltinAdapters();
  ok('恢复返回被恢复的 id', restored.join(',') === 'v2ex');
  ok('恢复后 v2ex 回到列表', getAdapters().some((item) => item.id === 'v2ex'));
  ok('恢复后 hiddenAdapters 为空', hiddenAdapters().length === 0);
  ok('没有可恢复项时返回空数组', restoreBuiltinAdapters().length === 0);

  hideBuiltinAdapter('zhihu');
  ok('多个隐藏只恢复指定的一个', restoreBuiltinAdapters(['zhihu']).join(',') === 'zhihu' && hiddenAdapters().length === 0);

  hideBuiltinAdapter('hupu');
  ok('重新加载后隐藏状态仍生效', (reloadAdapters(), !getAdapters().some((item) => item.id === 'hupu')));
  restoreBuiltinAdapters();
  ok('全部恢复后 6 个内置都在', getAdapters().filter((item) => !item.custom).length === 6);

  /* ------------------------------ 页面图标解析 ------------------------------ */
  const html = `<!DOCTYPE html><html><head>
    <meta name="theme-color" content="#3a7ca5">
    <link rel="shortcut icon" href="/favicon.ico">
    <link rel="icon" type="image/png" sizes="32x32" href="/fav-32.png">
    <link rel="apple-touch-icon" sizes="180x180" href="touch.png">
  </head><body></body></html>`;
  const meta = discover.extractPageMeta(html, 'https://bbs.example.com/forum/index.php');
  ok('优先取 apple-touch-icon 并解析为绝对地址', meta.iconUrl === 'https://bbs.example.com/forum/touch.png', meta.iconUrl);
  ok('提取 theme-color', meta.color === '#3a7ca5');

  const onlySizes = discover.extractPageMeta(
    '<link rel="icon" sizes="16x16" href="/s.png"><link rel="icon" sizes="192x192" href="/b.png">',
    'https://x.example.com/'
  );
  ok('同类图标优先 sizes 大的', onlySizes.iconUrl === 'https://x.example.com/b.png', onlySizes.iconUrl);

  const badColor = discover.extractPageMeta('<meta name="theme-color" content="red"><link rel="icon" href="data:image/png;base64,AA">', 'https://x.example.com/');
  ok('非法 theme-color 不采用', badColor.color === '');
  ok('近白色 theme-color 不采用', discover.extractPageMeta('<meta name="theme-color" content="#fff">', 'https://x.example.com/').color === '');
  ok('纯黑 theme-color 不采用', discover.extractPageMeta('<meta name="theme-color" content="#000000">', 'https://x.example.com/').color === '');
  ok('data: 图标不当作候选地址', badColor.iconUrl === '');

  const cands = discover.iconCandidates('/touch.png', 'https://bbs.example.com/forum/', ['https://cdn.example.com/logo.png']);
  ok(
    '候选顺序：声明图标 → 额外图标 → 根目录 favicon',
    cands.join(' ') === 'https://bbs.example.com/touch.png https://cdn.example.com/logo.png https://bbs.example.com/favicon.ico',
    cands.join(' ')
  );

  /* ------------------------------ 图片类型嗅探 ------------------------------ */
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  ok('识别 PNG', discover.sniffImageMime(png) === 'image/png');
  ok('识别 ICO', discover.sniffImageMime(Buffer.from([0, 0, 1, 0, 1, 0])) === 'image/x-icon');
  ok('识别 SVG', discover.sniffImageMime(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>')) === 'image/svg+xml');
  ok('识别 JPEG', discover.sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0])) === 'image/jpeg');
  ok('HTML 页面不算图片', discover.sniffImageMime(Buffer.from('<!DOCTYPE html><html></html>')) === '');
  ok('空内容不算图片', discover.sniffImageMime(Buffer.alloc(0)) === '');

  /* ------------------------------- 订阅源图标 ------------------------------- */
  const rssXml = `<?xml version="1.0"?><rss version="2.0"><channel>
    <title>带图订阅</title><link>https://feed.example.com/</link>
    <image><url>https://feed.example.com/logo.png</url><title>带图订阅</title><link>https://feed.example.com/</link></image>
  </channel></rss>`;
  const feedResult = discover.buildFeedAdapter({ feedUrl: 'https://feed.example.com/rss.xml', feedXml: rssXml, pageTitle: '' });
  ok('RSS 的 channel/image 作为首选图标', feedResult.iconUrl === 'https://feed.example.com/logo.png', feedResult.iconUrl);
  ok('订阅源同时带 favicon 兜底', feedResult.iconUrls.includes('https://feed.example.com/favicon.ico'));
  ok('订阅源解析出站点首页地址', feedResult.siteLink === 'https://feed.example.com/', feedResult.siteLink);
  ok('自带图标的订阅源标记 explicitIcon', feedResult.explicitIcon === true);

  const atomXml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom 站</title><logo>https://atom.example.com/logo.svg</logo></feed>`;
  const atomResult = discover.buildFeedAdapter({ feedUrl: 'https://atom.example.com/atom.xml', feedXml: atomXml, pageTitle: '' });
  ok('Atom 的 feed/logo 作为图标', atomResult.iconUrl === 'https://atom.example.com/logo.svg', atomResult.iconUrl);

  /* ------------------------------ 图标下载 ------------------------------ */
  const server = http.createServer((req, res) => {
    if (req.url === '/favicon.ico') {
      // 有些站点把图标放在 favicon.ico 却声明成 octet-stream：靠魔数识别，不信任 content-type
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.end(png);
    } else if (req.url === '/html.ico') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>not an icon</html>');
    } else if (req.url === '/big.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(Buffer.concat([png, Buffer.alloc(130 * 1024)]));
    } else if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/favicon.ico' });
      res.end();
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  ok('页面不是图片时跳过，改用下一个候选', (await discover.fetchIconDataUrl([`${base}/html.ico`, `${base}/favicon.ico`])).startsWith('data:image/png;base64,'), '');
  ok('跟随重定向拿到图标', (await discover.fetchIconDataUrl([`${base}/redirect`])).startsWith('data:image/png;base64,'));
  ok('超过大小上限的图标跳过', (await discover.fetchIconDataUrl([`${base}/big.png`])) === '');
  ok('全部失败返回空串', (await discover.fetchIconDataUrl([`${base}/missing.ico`, 'not-a-url', '']) === ''));
  ok('已是 data URL 直接沿用', (await discover.fetchIconDataUrl(['data:image/png;base64,AAAA'])) === 'data:image/png;base64,AAAA');
  ok('空候选返回空串', (await discover.fetchIconDataUrl([])) === '');

  server.close();
  try {
    fs.rmSync(process.env.FC_USER_DATA, { recursive: true, force: true });
  } catch (_) {
    // 忽略清理失败
  }

  console.log(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
