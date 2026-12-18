'use strict';

// 置顶识别：四个站点各用一种标记方式，另外确认普通标题不会被误判。
const assert = require('assert');
const { parseList } = require('../src/services/parser');

// 标题里出现“顶”字但并非置顶，必须判 false
const FALSE_POSITIVE_TITLES = ['你们觉得顶楼装修怎么样', '顶一下这个帖子', '求推荐一个顶配路由器'];

function check(adapter, html, expect, label) {
  const out = parseList(html, adapter, 'https://example.com/list');
  assert.strictEqual(out.items.length, expect.length, `${label}: 条数不对`);
  expect.forEach((pinned, index) => {
    assert.strictEqual(
      out.items[index].pinned,
      pinned,
      `${label}: 第 ${index + 1} 条被判成 ${out.items[index].pinned}，应为 ${pinned}`
    );
  });
  return out;
}

/* 1) Discuz（4D4Y）：置顶混在普通列表里，靠行首的 pin 图标区分。
      真实结构取自 https://www.4d4y.com/forum/forumdisplay.php?fid=7 */
{
  const d4 = require('../src/adapters/4d4y');
  const html = `
  <table id="threadlist">
    <tbody id="normalthread_9001">
      <tr>
        <td class="folder"><a href="viewthread.php?tid=9001"><img src="https://img02.4d4y.com/forum/images/default/pin_1.gif" alt="本版置顶" /></a></td>
        <td class="icon">&nbsp;</td>
        <th class="subject common"><span id="thread_9001"><a href="viewthread.php?tid=9001">版规与发帖须知</a></span></th>
        <td class="author"><cite><a href="#">admin</a></cite></td>
        <td class="nums"><strong>12</strong></td>
      </tr>
    </tbody>
    <tbody id="normalthread_9002">
      <tr>
        <td class="folder">&#160;</td>
        <td class="icon"><img src="https://img02.4d4y.com/forum/images/icons/icon6.gif" class="icon" /></td>
        <th class="subject common"><span id="thread_9002"><a href="viewthread.php?tid=9002">今天买了个新键盘</a></span></th>
        <td class="author"><cite><a href="#">who</a></cite></td>
        <td class="nums"><strong>3</strong></td>
      </tr>
    </tbody>
  </table>`;
  const out = check(d4, html, [true, false], '4D4Y');
  assert.strictEqual(out.items[0].title, '版规与发帖须知');
  assert.strictEqual(out.items[0].replies, 12);
}

/* 1b) 标准 Discuz 模板的置顶放在独立 tbody#stickthread_ 里，也要认 */
{
  const d4 = require('../src/adapters/4d4y');
  const html = `
  <table id="threadlist">
    <tbody id="stickthread_8001">
      <tr><th class="subject"><span id="thread_8001"><a href="viewthread.php?tid=8001">标准模板置顶</a></span></th>
          <td class="nums"><strong>1</strong></td></tr>
    </tbody>
    <tbody id="normalthread_8002">
      <tr><th class="subject"><span id="thread_8002"><a href="viewthread.php?tid=8002">普通帖</a></span></th>
          <td class="nums"><strong>2</strong></td></tr>
    </tbody>
  </table>`;
  check(d4, html, [true, false], 'Discuz stickthread');
}

/* 1c) 没有 alt 的置顶图标、以及只靠 class / tbody 标记的变体 */
{
  const d4 = require('../src/adapters/4d4y');
  const html = `
  <table id="threadlist">
    <tbody id="normalthread_7001" class="stick">
      <tr>
        <td class="folder"><a href="viewthread.php?tid=7001"><img src="images/default/pin_3.gif" alt="" /></a></td>
        <th class="subject"><span id="thread_7001"><a href="viewthread.php?tid=7001">全局置顶（无 alt）</a></span></th>
        <td class="nums"><strong>5</strong></td>
      </tr>
    </tbody>
    <tbody id="normalthread_7002">
      <tr>
        <td class="folder"><a href="viewthread.php?tid=7002"><img src="images/default/announcement.gif" alt="公告" /></a></td>
        <th class="subject"><span id="thread_7002"><a href="viewthread.php?tid=7002">板块公告</a></span></th>
        <td class="nums"><strong>7</strong></td>
      </tr>
    </tbody>
    <tbody id="normalthread_7003">
      <tr>
        <td class="folder"><a href="viewthread.php?tid=7003"><img src="images/default/folder_new.gif" alt="" /></a></td>
        <th class="subject"><span id="thread_7003"><a href="viewthread.php?tid=7003">普通新帖</a></span></th>
        <td class="nums"><strong>1</strong></td>
      </tr>
    </tbody>
  </table>`;
  check(d4, html, [true, true, false], 'Discuz 变体');
}

/* 1d) 真实线上结构：置顶帖不带任何标记，只排在「版块主题」分隔行前面。
      下面这四条 tbodies 摘自 https://www.4d4y.com/forum/forumdisplay.php?fid=2
      登录态下的原始 HTML（trim 过空白），置顶条数 = 分隔行之前的条数。 */
{
  const d4 = require('../src/adapters/4d4y');
  const row = (tid, cls, title, folder) => `
    <tbody id="normalthread_${tid}">
      <tr>
        <td class="folder"><a href="viewthread.php?tid=${tid}" target="_blank"><img src="https://img02.4d4y.com/forum/images/default/${folder}.gif"></a></td>
        <td class="icon">&nbsp;</td>
        <th class="subject ${cls}"><label>&nbsp;</label><span id="thread_${tid}"><a href="viewthread.php?tid=${tid}">${title}</a></span></th>
        <td class="author"><cite><a href="space.php?uid=1">u</a></cite><em>2026-11-26</em></td>
        <td class="nums"><strong>3</strong>/<em>42</em></td>
      </tr>
    </tbody>`;
  const divider = `
    <tbody>
      <tr>
        <td class="folder"></td><td>&nbsp;</td>
        <th class="subject">版块主题</th>
        <td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>
      </tr>
    </tbody>`;
  const html = `<table id="threadlist">
    ${row(3057651, 'lock', 'hipda已迁移到新域名4d4y', 'folder_lock')}
    ${row(2602293, 'lock', '发帖原则，禁泛政治化贴', 'folder_lock')}
    ${divider}
    ${row(3478139, 'new', '我有一位研究日本电影的朋友想问', 'folder_new')}
    ${row(3478144, 'new', '华为鸿蒙积分，大家都用来买什么了？', 'folder_new')}
  </table>`;
  const out = check(d4, html, [true, true, false, false], '4D4Y 分隔行');
  assert.strictEqual(out.items.length, 4, '分隔行本身不能变成一条帖子');
}

/* 1e) 版块里一条置顶都没有时，分隔行在第一位，不能把普通帖误判成置顶 */
{
  const d4 = require('../src/adapters/4d4y');
  const html = `<table id="threadlist">
    <tbody><tr><th class="subject">版块主题</th><td>&nbsp;</td></tr></tbody>
    <tbody id="normalthread_9001"><tr><th class="subject"><span id="thread_9001"><a href="viewthread.php?tid=9001">普通帖一</a></span></th></tr></tbody>
    <tbody id="normalthread_9002"><tr><th class="subject"><span id="thread_9002"><a href="viewthread.php?tid=9002">普通帖二</a></span></th></tr></tbody>
  </table>`;
  check(d4, html, [false, false], '4D4Y 无置顶');
}

/* 2) 虎扑：列表页没有置顶标记，版块标签不能被当成置顶 */
{
  const hupu = require('../src/adapters/hupu');
  const html = `
  <div class="list-item">
    <div class="t-info"><a href="/1.html"></a></div>
    <div class="t-title">新赛季观赛指南</div>
    <div class="t-label">篮球资讯</div>
    <div class="t-replies">88回复</div>
  </div>
  <div class="list-item">
    <div class="t-info"><a href="/2.html"></a></div>
    <div class="t-title">这场谁看了</div>
    <div class="t-label">NBA</div>
    <div class="t-replies">9回复</div>
  </div>`;
  check(hupu, html, [false, false], '虎扑');
}

/* 3) NGA：.topic_sep 里写着“置顶” */
{
  const nga = require('../src/adapters/nga');
  const html = `
  <table>
    <tr class="topicrow">
      <td><span class="topic_sep">置顶</span><a class="topic" href="read.php?tid=1">版块规则</a>
          <a class="author">板主</a><a class="replies">30</a></td>
    </tr>
    <tr class="topicrow">
      <td><a class="topic" href="read.php?tid=2">随便聊聊</a>
          <a class="author">某人</a><a class="replies">2</a></td>
    </tr>
  </table>`;
  check(nga, html, [true, false], 'NGA');
}

/* 4) 无结构标记的站点（V2EX）：靠标题前缀兜底 */
{
  const v2 = require('../src/adapters/v2ex');
  const html = `
  <div class="cell item">
    <span class="item_title"><a href="/t/1">[置顶] 社区使用说明</a></span>
    <a class="node" href="/go/announce">公告</a>
    <span class="topic_info"><strong><a href="/member/a">a</a></strong></span>
  </div>
  <div class="cell item">
    <span class="item_title"><a href="/t/2">你们觉得顶楼装修怎么样</a></span>
    <a class="node" href="/go/qna">问与答</a>
    <span class="topic_info"><strong><a href="/member/b">b</a></strong></span>
  </div>`;
  const out = check(v2, html, [true, false], 'V2EX');
  assert.strictEqual(out.items[1].title, FALSE_POSITIVE_TITLES[0]);
}

/* 5) 误判防护：只有标题里出现“顶”字不能算置顶 */
{
  const plain = {
    list: {
      itemSelector: '.item',
      fields: { title: { selector: 'a', pick: 'text' }, url: { selector: 'a', pick: 'href', resolve: true } }
    }
  };
  const html = FALSE_POSITIVE_TITLES.map(
    (title, index) => `<div class="item"><a href="/t/${index}">${title}</a></div>`
  ).join('');
  check(plain, html, [false, false, false], '误判防护');
}

/* 6) 置顶混排在中部时，也要被提到最前 */
{
  const plain = {
    list: {
      itemSelector: '.item',
      fields: { title: { selector: 'a', pick: 'text' }, url: { selector: 'a', pick: 'href', resolve: true } },
      pinned: { selector: '.flag', match: '置顶' }
    }
  };
  const html = `
  <div class="item"><a href="/t/1">第一条</a></div>
  <div class="item"><span class="flag">置顶</span><a href="/t/2">第二条</a></div>
  <div class="item"><a href="/t/3">第三条</a></div>`;
  const out = parseList(html, plain, 'https://example.com/list');
  assert.deepStrictEqual(
    out.items.map((item) => item.title),
    ['第二条', '第一条', '第三条'],
    '置顶应排到最前，其余保持原序'
  );
  out.items.forEach((item) => assert.ok(typeof item.pinned === 'boolean', 'pinned 必须是布尔值'));
}

/* 7) 一条置顶都没有时，不产生额外的排序副作用 */
{
  const plain = {
    list: {
      itemSelector: '.item',
      fields: { title: { selector: 'a', pick: 'text' }, url: { selector: 'a', pick: 'href', resolve: true } }
    }
  };
  const html = [1, 2, 3].map((n) => `<div class="item"><a href="/t/${n}">第${n}条</a></div>`).join('');
  const out = parseList(html, plain, 'https://example.com/list');
  assert.deepStrictEqual(out.items.map((item) => item.title), ['第1条', '第2条', '第3条']);
  assert.ok(out.items.every((item) => item.pinned === false));
}

console.log('pinned-mock: 全部通过');
