'use strict';

// 自定义论坛：feed 解析、Discourse/Discuz 配置生成、适配器存取
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.FC_USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-custom-'));

const feed = require('../src/services/feed');
const discover = require('../src/services/discover');
const { parseList, parseTopic } = require('../src/services/parser');
const {
  getAdapters,
  getAdapter,
  saveUserAdapter,
  removeUserAdapter,
  reloadAdapters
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

/* ------------------------------- RSS / Atom ------------------------------- */
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>测试订阅</title>
  <link>https://feed.example.com/</link>
  <description><![CDATA[一个用于测试的订阅源]]></description>
  <item>
    <title>第一篇 &amp; 帖子</title>
    <link>https://feed.example.com/t/1</link>
    <dc:creator>alice</dc:creator>
    <pubDate>Thu, 17 Dec 2026 00:30:00 GMT</pubDate>
    <description><![CDATA[<p>正文 <b>加粗</b></p><img src="/a.png">]]></description>
  </item>
  <item>
    <title>第二篇</title>
    <link>/t/2</link>
    <description>纯文本摘要</description>
  </item>
</channel>
</rss>`;
const feedAdapter = { format: 'feed', baseUrl: 'https://feed.example.com', name: '测试订阅' };

ok('isFeedDocument 识别 RSS', feed.isFeedDocument(rss));
const feedList = feed.parseFeed(rss, feedAdapter, 'https://feed.example.com/feed.xml');
ok('RSS 列表 2 条', feedList.items.length === 2, feedList.items.length);
ok('RSS 标题还原实体', feedList.items[0].title === '第一篇 & 帖子', feedList.items[0].title);
ok('RSS 相对链接补全', feedList.items[1].url === 'https://feed.example.com/t/2', feedList.items[1].url);
ok('RSS 作者取 dc:creator', feedList.items[0].author === 'alice', feedList.items[0].author);
ok('RSS 时间格式化', /^2026-12-17 \d{2}:30$/.test(feedList.items[0].time), feedList.items[0].time);
ok('RSS 无回复数给 null', feedList.items[0].replies === null);
ok('RSS 无下一页', feedList.nextUrl === '');
ok('RSS 详情取 description 内容', /<b>加粗<\/b>/.test(feed.parseTopic(rss, feedAdapter, 'https://feed.example.com/t/1').content));
ok('RSS 详情图片相对地址绝对化', /https:\/\/feed\.example\.com\/a\.png/.test(feed.parseTopic(rss, feedAdapter, 'https://feed.example.com/t/1').content));
const feedTopic2 = feed.parseTopic(rss, feedAdapter, 'https://feed.example.com/t/2');
ok('RSS 纯文本摘要包成段落', /<p>纯文本摘要<\/p>/.test(feedTopic2.content), feedTopic2.content);
ok('RSS 详情匹配到对应条目', feedTopic2.title === '第二篇', feedTopic2.title);

const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom 测试源</title>
  <entry>
    <title>A1</title>
    <link rel="alternate" href="https://atom.example.com/p/1" />
    <published>2026-12-16T10:00:00Z</published>
    <author><name>bob</name></author>
    <content type="html"><![CDATA[<p>Atom 正文</p>]]></content>
  </entry>
</feed>`;
const atomList = feed.parseFeed(atom, { format: 'feed', baseUrl: 'https://atom.example.com' }, 'https://atom.example.com/atom.xml');
ok('Atom 列表 1 条', atomList.items.length === 1, atomList.items.length);
ok('Atom 取 alternate 链接', atomList.items[0].url === 'https://atom.example.com/p/1', atomList.items[0].url);
ok('Atom 作者取 author/name', atomList.items[0].author === 'bob', atomList.items[0].author);
ok('Atom 详情正文', /<p>Atom 正文<\/p>/.test(feed.parseTopic(atom, { format: 'feed', baseUrl: 'https://atom.example.com' }, 'https://atom.example.com/p/1').content));

/* --------------------------------- Discourse -------------------------------- */
const site = {
  title: '示例社区',
  description: '一个 Discourse 站点',
  categories: [
    { id: 1, name: '综合讨论', slug: 'general', color: '0088CC' },
    { id: 2, name: '开发', slug: 'dev', color: '25AAE2', parent_category_id: 1 },
    { id: 3, name: '公告', slug: 'notice', color: 'E45735' }
  ]
};
const dcHome = discover.buildDiscourseAdapter({ url: 'https://forum.example.org/', site });
ok('Discourse 类型识别', dcHome.kind === 'discourse' && dcHome.adapter.format === 'discourse');
ok('Discourse id 由域名生成', dcHome.adapter.id === 'custom-forum-example-org', dcHome.adapter.id);
ok('Discourse 默认首页 /latest', dcHome.adapter.homeUrl === 'https://forum.example.org/latest', dcHome.adapter.homeUrl);
ok('Discourse 包含 最新/热门/排行榜', ['latest', 'hot', 'top'].every((id) => dcHome.adapter.tabs.some((t) => t.id === id)));
ok('Discourse 分类变成板块', dcHome.adapter.tabs.some((t) => t.label === '综合讨论' && t.url === 'https://forum.example.org/c/general/1'));
ok('Discourse 二级分类也进 nodeNames', dcHome.adapter.nodeNames['2'] === '开发', JSON.stringify(dcHome.adapter.nodeNames));
ok('Discourse 登录地址 /login', dcHome.adapter.auth.loginUrl === 'https://forum.example.org/login');
ok('Discourse 用 _t 判断登录 Cookie', dcHome.adapter.auth.cookiePattern === '^_t$');
ok('Discourse 名字取 site.title', dcHome.adapter.name === '示例社区', dcHome.adapter.name);

const dcCat = discover.buildDiscourseAdapter({ url: 'https://forum.example.org/c/dev/2', site });
ok('Discourse 分类页作首页', dcCat.adapter.homeUrl === 'https://forum.example.org/c/dev/2', dcCat.adapter.homeUrl);
ok('Discourse 分类页置顶为第一个板块', dcCat.adapter.tabs[0].url === 'https://forum.example.org/c/dev/2' && dcCat.adapter.tabs[0].label === '开发', JSON.stringify(dcCat.adapter.tabs[0]));

/* --------------------------------- Discuz 7 --------------------------------- */
const dz7 = `<!DOCTYPE html><html><head>
<title>测试论坛 - Powered by Discuz!</title>
<meta name="generator" content="Discuz! 7.2" />
</head><body>
<div id="menu"><a href="logging.php?action=login">登录</a></div>
<div id="pt"><a href="index.php">首页</a><a href="forumdisplay.php?fid=2">版块A</a><a href="forumdisplay.php?fid=7">版块B</a></div>
<table id="threadlist">
  <tbody id="normalthread_1">
    <tr><th class="subject"><span id="thread_1"><a href="viewthread.php?tid=1">帖子一</a></span></th>
    <td class="author"><cite><a href="space.php?uid=1">alice</a></cite><em>2026-12-17</em></td>
    <td class="nums"><strong>5</strong></td></tr>
  </tbody>
  <tbody id="stickthread_2">
    <tr><th class="subject"><span id="thread_2"><a href="viewthread.php?tid=2">置顶帖</a></span></th>
    <td class="author"><cite><a href="space.php?uid=2">bob</a></cite><em>2026-12-16</em></td>
    <td class="nums"><strong>0</strong></td></tr>
  </tbody>
</table>
<div class="pages"><a href="forumdisplay.php?fid=7&page=2" class="next">下一页</a></div>
</body></html>`;
const dz7Url = 'https://bbs.example.com/forum/forumdisplay.php?fid=7';
ok('Discuz 7 识别', discover.looksLikeDiscuz(dz7));
ok('Discuz 7 不是 X 版', discover.isDiscuzX(dz7) === false);
const dz7Res = discover.buildDiscuzAdapter({ html: dz7, url: dz7Url });
const d7 = dz7Res.adapter;
ok('Discuz 7 根目录从地址反推', d7.baseUrl === 'https://bbs.example.com/forum', d7.baseUrl);
ok('Discuz 7 输入版块页作首页', d7.homeUrl === dz7Url, d7.homeUrl);
ok('Discuz 7 提取板块（首页跳过）', d7.tabs.some((t) => t.label === '版块A') && d7.tabs.some((t) => t.label === '版块B'), JSON.stringify(d7.tabs));
ok('Discuz 7 当前版块排第一', d7.tabs[0].id === 'f7' && d7.tabs[0].url === dz7Url, JSON.stringify(d7.tabs[0]));
ok('Discuz 7 登录地址取自页面', d7.auth.loginUrl === 'https://bbs.example.com/forum/logging.php?action=login', d7.auth.loginUrl);
ok('Discuz 7 cookiePattern 认得 cdb_auth', new RegExp(d7.auth.cookiePattern, 'i').test('cdb_auth'));
ok('Discuz 7 cookiePattern 认得 X 的 xxx_auth', new RegExp(d7.auth.cookiePattern, 'i').test('abc123_auth'));
ok('Discuz 7 topicPath 认详情页', d7.topicPath === 'viewthread');

const d7List = parseList(dz7, d7, dz7Url);
ok('Discuz 7 列表解析出 2 条', d7List.items.length === 2, d7List.items.length);
const d7First = d7List.items.find((item) => item.title === '帖子一') || {};
ok('Discuz 7 列表标题/链接', d7First.title === '帖子一' && d7First.url === 'https://bbs.example.com/forum/viewthread.php?tid=1', JSON.stringify(d7First));
ok('Discuz 7 列表作者/回复数', d7First.author === 'alice' && d7First.replies === 5, `${d7First.author}/${d7First.replies}`);
ok('Discuz 7 列表下一页', d7List.nextUrl === 'https://bbs.example.com/forum/forumdisplay.php?fid=7&page=2', d7List.nextUrl);

const dz7Topic = `<html><head><title>帖子一 - 测试论坛</title></head><body>
<div id="pt"><a href="forumdisplay.php?fid=7">版块B</a></div>
<h1>帖子一</h1>
<div id="postlist">
  <table id="pid100"><tr>
    <td class="postcontent"><div class="postinfo"><strong><a>1#</a></strong></div><div class="postmessage">主帖正文<strong>重点</strong></div></td>
  </tr></table>
  <table id="pid101"><tr>
    <td class="postcontent"><div class="postinfo"><a class="posterlink">bob</a><em id="authorposton101">2026-12-17</em><strong><a>2#</a></strong></div><div class="postmessage">回复一下</div></td>
  </tr></table>
</div></body></html>`;
const d7Topic = parseTopic(dz7Topic, d7, 'https://bbs.example.com/forum/viewthread.php?tid=1');
ok('Discuz 7 详情正文', d7Topic.title === '帖子一' && /主帖正文/.test(d7Topic.content), d7Topic.title);
ok('Discuz 7 详情跳过主帖只留回复', d7Topic.replies.length === 1 && d7Topic.replies[0].author === 'bob', JSON.stringify(d7Topic.replies));

/* --------------------------------- Discuz X --------------------------------- */
const dzx = `<!DOCTYPE html><html><head>
<title>X 社区 - Powered by Discuz! X3.4</title>
<meta name="generator" content="Discuz! X3.4" />
</head><body>
<a href="member.php?mod=logging&action=login">登录</a>
<a href="forum-2-1.html">技术交流</a>
<a href="forum-5-1.html">灌水区</a>
<a href="home.php?mod=space">家园</a>
<table id="threadlisttableid">
  <tbody id="normalthread_11">
    <tr><th class="new"><a href="thread-11-1-1.html" class="xst">X 帖子</a></th>
    <td class="by"><cite><a href="space-uid-1.html">carol</a></cite><em><span>2026-12-17</span></em></td>
    <td class="num"><a>9</a></td></tr>
  </tbody>
</table>
<div class="pg"><a href="forum-2-2.html" class="next">下一页</a></div>
</body></html>`;
ok('Discuz X 识别', discover.looksLikeDiscuz(dzx));
ok('Discuz X 版型判断', discover.isDiscuzX(dzx) === true);
const dxRes = discover.buildDiscuzAdapter({ html: dzx, url: 'https://x.example.com/' });
const dx = dxRes.adapter;
ok('Discuz X baseUrl 是站点根', dx.baseUrl === 'https://x.example.com', dx.baseUrl);
ok('Discuz X 提取板块', dx.tabs.length === 2 && dx.tabs[0].label === '技术交流' && dx.tabs[0].url === 'https://x.example.com/forum-2-1.html', JSON.stringify(dx.tabs));
ok('Discuz X 登录地址 member.php', dx.auth.loginUrl === 'https://x.example.com/member.php?mod=logging&action=login', dx.auth.loginUrl);
ok('Discuz X topicPath 认 thread-', dx.topicPath === 'thread-');
const dxList = parseList(dzx, dx, 'https://x.example.com/forum-2-1.html');
ok('Discuz X 列表解析', dxList.items.length === 1 && dxList.items[0].title === 'X 帖子' && dxList.items[0].url === 'https://x.example.com/thread-11-1-1.html', JSON.stringify(dxList.items[0]));
ok('Discuz X 下一页', dxList.nextUrl === 'https://x.example.com/forum-2-2.html', dxList.nextUrl);

/* ------------------------------ RSS 适配器构建 ------------------------------ */
const feedBuilt = discover.buildFeedAdapter({
  feedUrl: 'https://rss.example.com/feed.xml',
  feedXml: rss,
  pageTitle: '测试页'
});
ok('RSS 适配器 format=feed', feedBuilt.kind === 'feed' && feedBuilt.adapter.format === 'feed');
ok('RSS 适配器名称取频道标题', feedBuilt.adapter.name === '测试订阅', feedBuilt.adapter.name);
ok('RSS 适配器首页是订阅地址', feedBuilt.adapter.homeUrl === 'https://rss.example.com/feed.xml');
ok('RSS 适配器无需登录', feedBuilt.adapter.auth.enabled === false);
ok('findAlternateFeed 找到页面声明的 RSS', discover.findAlternateFeed('<link rel="alternate" type="application/rss+xml" href="/feed.xml">', 'https://site.example.com/blog') === 'https://site.example.com/feed.xml');

/* ------------------------------- 适配器存取 -------------------------------- */
const draft = {
  enabled: true,
  id: 'custom-t',
  name: '测试站',
  baseUrl: 'https://t.example.com',
  homeUrl: 'https://t.example.com/feed.xml',
  hosts: ['t.example.com'],
  format: 'feed',
  tabs: [{ id: 'all', label: '全部', url: 'https://t.example.com/feed.xml' }],
  auth: { enabled: false }
};
saveUserAdapter(draft);
ok('保存后在用户目录生成 json', fs.existsSync(path.join(process.env.FC_USER_DATA, 'adapters', 'custom-t.json')));
const loaded = getAdapter('custom-t');
ok('重新加载后能找到自定义站', Boolean(loaded) && loaded.custom === true, JSON.stringify(loaded && loaded.id));
ok('自定义站带 custom 标记，内置站没有', loaded.custom === true && getAdapter('v2ex').custom !== true);
reloadAdapters();
ok('reloadAdapters 后仍在', Boolean(getAdapter('custom-t')));
let blockedBuiltin = false;
try {
  saveUserAdapter(Object.assign({}, draft, { id: 'v2ex' }));
} catch (_) {
  blockedBuiltin = true;
}
ok('不能覆盖内置论坛', blockedBuiltin);
let blockedDelete = false;
try {
  removeUserAdapter('v2ex');
} catch (_) {
  blockedDelete = true;
}
ok('不能删除内置论坛', blockedDelete);
ok('删除自定义站', removeUserAdapter('custom-t') === true && getAdapter('custom-t') === null);
ok('重复删除返回 false', removeUserAdapter('custom-t') === false);

try {
  fs.rmSync(process.env.FC_USER_DATA, { recursive: true, force: true });
} catch (_) {
  // 清理失败不影响测试结果
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
