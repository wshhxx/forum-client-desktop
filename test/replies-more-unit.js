'use strict';

// 回复分页：非虎扑站以前只拿第一页，后面的回复看不到。
// 这里钉死三件事：
//   1) 详情页能算出「下一页」地址（4D4Y / V2EX / NGA / Discourse）
//   2) 第 2 页没有主帖时，不能把该页第一楼当主帖跳掉
//   3) Discourse 按 post_stream.stream 判断是否还有下一页
const assert = require('assert');
const { parseTopic } = require('../src/services/parser');
const discourse = require('../src/services/discourse');

const discuz = require('../src/adapters/4d4y');
const v2ex = require('../src/adapters/v2ex');
const nga = require('../src/adapters/nga');

let passed = 0;
function ok(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('OK  ', name);
  } catch (err) {
    console.log('FAIL', name, '→', err.message);
    process.exitCode = 1;
  }
}

function floorHtml(id, author, floor, body) {
  return `<table id="pid${id}"><tr><td class="postcontent">
    <div class="postinfo"><strong><a href="#pid${id}">${floor}#</a></strong></div>
    <em id="authorposton${id}">发表于 2026-12-14 10:00</em>
    <a class="posterlink">${author}</a>
    <div class="postmessage">${body}</div>
  </td></tr></table>`;
}

const pager = (next) =>
  `<div class="pages"><a class="prev">上一页</a>${next ? `<a class="next" href="${next}">下一页</a>` : ''}</div>`;

// ---------- 4D4Y ----------
const d4yUrl = 'https://www.4d4y.com/forum/viewthread.php?tid=448060';

ok('4D4Y：第 1 页跳过主帖，能算出下一页', () => {
  const html = `<div id="postlist">
    ${floorHtml(100, 'alice', 1, '主楼')}
    ${floorHtml(101, 'bob', 2, '一楼')}
    ${floorHtml(102, 'carol', 3, '二楼')}
  </div>${pager('viewthread.php?tid=448060&page=2')}`;
  const t = parseTopic(html, discuz, d4yUrl);
  assert.strictEqual(t.replies.length, 2, '主帖不应进回复');
  assert.strictEqual(t.replies[0].floor, '2');
  assert.strictEqual(t.nextUrl, 'https://www.4d4y.com/forum/viewthread.php?tid=448060&page=2');
});

ok('4D4Y：最后一页没有 next，nextUrl 为空', () => {
  const html = `<div id="postlist">${floorHtml(150, 'bob', 16, '最后一页')}</div>${pager('')}`;
  const t = parseTopic(html, discuz, d4yUrl + '&page=8');
  assert.strictEqual(t.nextUrl, '');
});

ok('4D4Y：第 2 页没有主帖，第一楼不能被吞', () => {
  const html = `<div id="postlist">
    ${floorHtml(105, 'dave', 6, '这一页的第一楼')}
    ${floorHtml(106, 'erin', 7, '第二楼')}
  </div>${pager('viewthread.php?tid=448060&page=3')}`;
  const t = parseTopic(html, discuz, d4yUrl + '&page=2');
  assert.strictEqual(t.replies.length, 2);
  assert.strictEqual(t.replies[0].floor, '6');
  assert.strictEqual(t.replies[0].author, 'dave');
  assert.strictEqual(t.nextUrl, 'https://www.4d4y.com/forum/viewthread.php?tid=448060&page=3');
});

ok('4D4Y：页面整个没有分页控件但回复满页 → 按条数推算 page=2', () => {
  const rows = [floorHtml(100, 'op', 1, '主楼')];
  for (let i = 1; i <= 49; i += 1) rows.push(floorHtml(100 + i, 'u' + i, i + 1, '回复' + i));
  const html = `<div id="postlist">${rows.join('')}</div>`;
  const t = parseTopic(html, discuz, d4yUrl);
  assert.strictEqual(t.replies.length, 49);
  assert.strictEqual(t.nextUrl, 'https://www.4d4y.com/forum/viewthread.php?tid=448060&page=2');
});

ok('4D4Y：没有分页控件且回复不满一页 → 不硬推下一页', () => {
  const html = `<div id="postlist">${floorHtml(100, 'op', 1, '主楼')}${floorHtml(101, 'bob', 2, '一楼')}</div>`;
  const t = parseTopic(html, discuz, d4yUrl);
  assert.strictEqual(t.nextUrl, '');
});

ok('4D4Y：分页控件在但没有 next（末页）且满 50 楼 → 不能按条数多翻一页', () => {
  const rows = [];
  for (let i = 0; i < 50; i += 1) rows.push(floorHtml(200 + i, 'u' + i, 50 + i, '回复' + i));
  const html = `<div id="postlist">${rows.join('')}</div>${pager('')}`;
  const t = parseTopic(html, discuz, d4yUrl + '&page=3');
  assert.strictEqual(t.replies.length, 50);
  assert.strictEqual(t.nextUrl, '');
});

// ---------- V2EX ----------
const v2Url = 'https://global.v2ex.co/t/123456';
const v2Cell = (no, author, body) => `
  <div class="cell" data-reply-id="${no}">
    <strong><a href="/member/${author}">${author}</a></strong>
    <span class="ago" title="2026-12-14 10:00:00">1 天前</span>
    <span class="no">#${no}</span>
    <div class="reply_content">${body}</div>
  </div>`;
const v2Pager = (current, max) =>
  `<div class="box"><input type="number" class="page_input" value="${current}" min="1" max="${max}" name="p"></div>`;

ok('V2EX：详情页按 p 翻页，能算出下一页', () => {
  const html = `<div id="topic-replies">${v2Cell(1, 'a', '一楼')}${v2Cell(2, 'b', '二楼')}</div>${v2Pager(1, 3)}`;
  const t = parseTopic(html, v2ex, v2Url);
  assert.strictEqual(t.replies.length, 2);
  assert.strictEqual(t.nextUrl, 'https://global.v2ex.co/t/123456?p=2');
});

ok('V2EX：只有一页时不给下一页', () => {
  const html = `<div id="topic-replies">${v2Cell(1, 'a', '一楼')}</div>${v2Pager(1, 1)}`;
  const t = parseTopic(html, v2ex, v2Url);
  assert.strictEqual(t.nextUrl, '');
});

ok('V2EX：第 3 页 → 第 4 页', () => {
  const html = `<div id="topic-replies">${v2Cell(41, 'a', '四十一楼')}</div>${v2Pager(3, 5)}`;
  const t = parseTopic(html, v2ex, v2Url + '?p=3');
  assert.strictEqual(t.nextUrl, 'https://global.v2ex.co/t/123456?p=4');
});

ok('V2EX：页面没给 max 且回复不足 10 条 → 视为末页', () => {
  const html = `<div id="topic-replies">${v2Cell(1, 'a', '一楼')}${v2Cell(2, 'b', '二楼')}</div>`;
  const t = parseTopic(html, v2ex, v2Url);
  assert.strictEqual(t.nextUrl, '');
});

// ---------- NGA ----------
const ngaRow = (id, floor, body) => `
  <tr id="post1strow${id}"><td>
    <div class="posterInfoLine"><a class="author">u${id}</a></div>
    <span class="postdatec">2026-12-14 10:00</span>
    <span class="vertmod">#${floor}</span>
    <div class="postcontent">${body}</div>
  </td></tr>`;

ok('NGA：第 1 页跳主帖（post1strow0），下一页 a.nxt', () => {
  const html = `<table id="postlist">
    <tr id="post1strow0"><td><div id="postcontent0">主楼</div></td></tr>
    ${ngaRow(1, 1, '一楼')}${ngaRow(2, 2, '二楼')}
  </table><a class="nxt" href="read.php?tid=99&page=2">下一页</a>`;
  const t = parseTopic(html, nga, 'https://bbs.nga.cn/read.php?tid=99');
  assert.strictEqual(t.replies.length, 2);
  assert.strictEqual(t.nextUrl, 'https://bbs.nga.cn/read.php?tid=99&page=2');
});

ok('NGA：第 2 页没有主帖，第一楼保留', () => {
  const html = `<table id="postlist">${ngaRow(21, 21, '二十一')}${ngaRow(22, 22, '二十二')}</table>`;
  const t = parseTopic(html, nga, 'https://bbs.nga.cn/read.php?tid=99&page=2');
  assert.strictEqual(t.replies.length, 2);
  assert.strictEqual(t.replies[0].author, 'u21');
  assert.strictEqual(t.nextUrl, '');
});

// ---------- Discourse ----------
const ldoAdapter = require('../src/adapters/linuxdo');
const ldoUrl = 'https://linux.do/t/demo/700';

function post(num, id = 1000 + num) {
  return {
    id,
    post_number: num,
    username: `u${num}`,
    created_at: '2026-12-14T02:00:00.000Z',
    cooked: `<p>第 ${num} 楼</p>`
  };
}
function topicJson(nums, streamLen, extra = {}) {
  return JSON.stringify({
    id: 700,
    title: '长帖',
    posts_count: streamLen,
    post_stream: {
      posts: nums.map((n) => post(n)),
      stream: Array.from({ length: streamLen }, (_, i) => 1000 + i + 1)
    },
    ...extra
  });
}

ok('Discourse：首页只带 20 楼，能算出第 2 页并给出总回复数', () => {
  const nums = Array.from({ length: 20 }, (_, i) => i + 1);
  const t = discourse.parseTopic(topicJson(nums, 45), ldoAdapter, ldoUrl);
  assert.strictEqual(t.replies.length, 19, '主帖不进回复');
  assert.strictEqual(t.replyTotal, 44);
  assert.strictEqual(t.nextUrl, 'https://linux.do/t/700.json?page=2');
});

ok('Discourse：末页（stream 走到最后一个 id）不再给下一页', () => {
  const nums = Array.from({ length: 25 }, (_, i) => i + 21).slice(0, 25); // 21..45
  const posts = nums.map((n) => post(n, 1000 + n));
  const stream = Array.from({ length: 45 }, (_, i) => 1001 + i);
  const raw = JSON.stringify({ id: 700, posts_count: 45, post_stream: { posts, stream } });
  const more = discourse.parseMore(raw, ldoAdapter, 'https://linux.do/t/700.json?page=2');
  assert.strictEqual(more.replies.length, 25);
  assert.strictEqual(more.replies[0].floor, '21');
  assert.strictEqual(more.nextUrl, '');
});

ok('Discourse：中间页还有下一页', () => {
  const posts = Array.from({ length: 60 }, (_, i) => post(i + 2, 1000 + i + 2)); // 2..61
  const stream = Array.from({ length: 100 }, (_, i) => 1001 + i);
  const raw = JSON.stringify({ id: 700, posts_count: 61, post_stream: { posts, stream } });
  const more = discourse.parseMore(raw, ldoAdapter, 'https://linux.do/t/700.json?page=1');
  assert.strictEqual(more.nextUrl, 'https://linux.do/t/700.json?page=2');
});

ok('Discourse：toApiUrl 保留 page 参数', () => {
  assert.strictEqual(
    discourse.toApiUrl('https://linux.do/t/demo/700?page=2', 'topic'),
    'https://linux.do/t/700.json?page=2'
  );
  assert.strictEqual(
    discourse.toApiUrl('https://linux.do/t/700.json?page=3', 'topic'),
    'https://linux.do/t/700.json?page=3'
  );
});

console.log(`\n${passed} 通过, ${process.exitCode ? '有失败' : 0} 失败`);
