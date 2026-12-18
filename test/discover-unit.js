'use strict';

// 自动识别端到端测试：本地起一个假站点，覆盖 Discourse / Discuz / RSS / 无法识别 四条路
const http = require('http');
const discover = require('../src/services/discover');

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

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>本地订阅</title><description>本地测试源</description>
<item><title>订阅条目</title><link>/post/1</link><description>摘要</description></item>
</channel></rss>`;

const siteJson = JSON.stringify({
  title: '本地 Discourse',
  description: '测试用社区',
  categories: [
    { id: 4, name: '开发', slug: 'dev' },
    { id: 5, name: '闲聊', slug: 'chat' }
  ]
});

const dz7 = `<!DOCTYPE html><html><head><title>本地论坛 - Powered by Discuz!</title>
<meta name="generator" content="Discuz! 7.2" /></head><body>
<a href="logging.php?action=login">登录</a>
<a href="forumdisplay.php?fid=1">综合</a><a href="forumdisplay.php?fid=2">技术</a>
<table id="threadlist"><tbody id="normalthread_1"><tr>
<th class="subject"><span id="thread_1"><a href="viewthread.php?tid=1">列表帖子</a></span></th>
<td class="author"><cite><a>tom</a></cite><em>2026-12-17</em></td><td class="nums"><strong>3</strong></td>
</tr></tbody></table></body></html>`;

const discoursePage = `<!DOCTYPE html><html><head><meta name="generator" content="Discourse 3.2"><title>本地 Discourse</title></head><body>
<div class="ember-view">loading</div></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (status, type, body) => {
    res.writeHead(status, { 'Content-Type': type });
    res.end(body);
  };
  if (url.pathname === '/feed.xml') return send(200, 'application/rss+xml; charset=utf-8', rss);
  if (url.pathname === '/blog') {
    return send(
      200,
      'text/html; charset=utf-8',
      `<!DOCTYPE html><html><head><title>博客</title><link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml"></head><body>hi</body></html>`
    );
  }
  if (url.pathname === '/site.json') return send(200, 'application/json; charset=utf-8', siteJson);
  if (url.pathname === '/latest.json') {
    return send(200, 'application/json; charset=utf-8', JSON.stringify({ topic_list: { topics: [] } }));
  }
  if (url.pathname === '/') return send(200, 'text/html; charset=utf-8', discoursePage);
  if (url.pathname === '/forum/forumdisplay.php') return send(200, 'text/html; charset=utf-8', dz7);
  if (url.pathname === '/plain') return send(200, 'text/html; charset=utf-8', '<html><body><h1>hello</h1></body></html>');
  return send(404, 'text/plain; charset=utf-8', 'not found');
});

function listen() {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

(async () => {
  ok('无协议补 https', discover.normalizeInput('example.com/forum') === 'https://example.com/forum');
  ok('本地地址补 http', discover.normalizeInput('localhost:8080') === 'http://localhost:8080/');

  // GBK 编码探测：XML 声明 encoding="gbk"，中文按 GBK 字节给
  const gbk = Buffer.concat([
    Buffer.from('<?xml version="1.0" encoding="gbk"?><rss><channel><title>'),
    Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
    Buffer.from('</title></channel></rss>')
  ]);
  ok('decodeBody 按 XML 声明解 GBK', discover.decodeBody(gbk, 'application/xml').includes('中文'), discover.decodeBody(gbk, 'application/xml'));

  const port = await listen();
  const base = `http://127.0.0.1:${port}`;
  try {
    const feedRes = await discover.discover(`${base}/feed.xml`);
    ok('识别 RSS 源', feedRes.kind === 'feed' && feedRes.adapter.format === 'feed', feedRes.kind);
    ok('RSS 名称取频道标题', feedRes.adapter.name === '本地订阅', feedRes.adapter.name);
    ok('RSS 首页归一化到实际地址', feedRes.adapter.homeUrl === `${base}/feed.xml`, feedRes.adapter.homeUrl);

    const blogRes = await discover.discover(`${base}/blog`);
    ok('从页面 alternate 发现 RSS', blogRes.kind === 'feed' && blogRes.adapter.homeUrl === `${base}/feed.xml`, JSON.stringify(blogRes.adapter.homeUrl));

    const dcRes = await discover.discover(`${base}/`);
    ok('识别 Discourse 站点', dcRes.kind === 'discourse', dcRes.kind);
    ok('Discourse 板块来自 site.json', dcRes.adapter.tabs.some((t) => t.label === '开发') && dcRes.adapter.tabs.some((t) => t.label === '闲聊'), JSON.stringify(dcRes.adapter.tabs.map((t) => t.label)));
    ok('Discourse 名称取 site.title', dcRes.adapter.name === '本地 Discourse', dcRes.adapter.name);

    const dzRes = await discover.discover(`${base}/forum/forumdisplay.php?fid=2`);
    ok('识别 Discuz 站点', dzRes.kind === 'discuz', dzRes.kind);
    ok('Discuz 根目录带 /forum', dzRes.adapter.baseUrl === `${base}/forum`, dzRes.adapter.baseUrl);
    ok('Discuz 板块解析', dzRes.adapter.tabs.some((t) => t.label === '技术'), JSON.stringify(dzRes.adapter.tabs));
    ok('Discuz 登录地址补全', dzRes.adapter.auth.loginUrl === `${base}/forum/logging.php?action=login`, dzRes.adapter.auth.loginUrl);

    let unsupported = null;
    try {
      await discover.discover(`${base}/plain`);
    } catch (error) {
      unsupported = error;
    }
    ok('普通网页提示无法识别', Boolean(unsupported) && unsupported.code === 'UNSUPPORTED', unsupported && unsupported.message);

    let notFound = null;
    try {
      await discover.discover(`${base}/missing`);
    } catch (error) {
      notFound = error;
    }
    ok('404 给出 HTTP 状态', Boolean(notFound) && notFound.status === 404, notFound && notFound.message);
  } catch (error) {
    fail += 1;
    console.log('FAIL 测试过程抛错 →', error && error.message);
  } finally {
    server.close();
  }

  console.log(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
