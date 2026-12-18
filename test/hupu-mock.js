'use strict';

// 虎扑适配器回归：两套列表模板、帖子正文/回复、回复翻页、我的关注（HTML + 接口）。
const assert = require('assert');
const { parseList, parseTopic } = require('../src/services/parser');
const hupu = require('../src/adapters/hupu');
const service = require('../src/services/hupu');

const BOARD_URL = 'https://bbs.hupu.com/all-nba';
const ZONE_URL = 'https://bbs.hupu.com/cavaliers';
const TOPIC_URL = 'https://bbs.hupu.com/644193879.html';

// 「版」页面：只有亮数/回复数
const boardHtml = `
<html><body>
  <div class="list-item"></div>
  <div class="list-wrap"><div class="list-item">
    <div class="t-info"><a href="/644193879.html" class="hot"><span class="t-title">詹姆斯：有些人平时对我说三道四</span></a>
      <span class="t-lights">50亮</span><span class="t-replies">1671回复</span></div>
    <div class="t-label"><a href="/502">篮球资讯</a></div>
  </div></div>
</body></html>`;

// 「专区」页面：带作者与时间，回复数是“4 / 2752”，并带一个没有 href 的下一页按钮
const zoneHtml = `
<html><body>
  <div><div class="bbs-sl-web-post-layout">
    <div>标题</div><div>回复/浏览</div><div>作者</div><div>时间</div>
  </div></div>
  <div class="bbs-sl-web-post-body"><div class="bbs-sl-web-post-layout">
    <div class="post-title"><a href="/644196039.html" class="p-title">哈登昨天比赛集锦。</a></div>
    <div class="post-datum">4 / 2752</div>
    <div class="post-auth"><a href="https://my.hupu.com/1">东北巴蒂尔</a></div>
    <div class="post-time">11-25 15:13</div>
  </div></div>
  <ul class="hupu-rc-pagination">
    <li class="hupu-rc-pagination-item hupu-rc-pagination-item-1 hupu-rc-pagination-item-active"><a>1</a></li>
    <li class="hupu-rc-pagination-next" aria-disabled="false"><div>下一页</div></li>
  </ul>
</body></html>`;

// 最后一页：下一页按钮带 disabled 状态
const zoneLastHtml = zoneHtml.replace('aria-disabled="false"', 'aria-disabled="true"');

const topicHtml = `
<html><body>
  <h1 class="index_name__M5qqs">[流言板]詹姆斯：有些人平时对我说三道四</h1>
  <div class="post-user_post-user-comp-info-top__GqgwV">
    <a class="post-user_post-user-comp-info-top-name__N3D4w">虎扑篮球资讯</a>
    <span class="post-user_post-user-comp-info-top-time__k9K2U">2026-11-25 10:21:18</span>
  </div>
  <div class="post-user_post-user-comp-info-bottom__CqR2O">
    <a href="/502" class="post-user_post-user-comp-info-bottom-link__BMF8U">篮球资讯</a>
    <a class="post-user_post-user-comp-info-bottom-link__BMF8U seo-dom" href="/502"> https://bbs.hupu.com/502</a>
  </div>
  <div class="thread-content-detail"><p>正文第一段</p></div>
  <div class="seo-dom"><div class="thread-content-detail"><p>正文第一段</p></div></div>
  <div class="post-reply-list-container">
    <div class="post-reply-list-user-info-top"><a class="post-reply-list-user-info-top-name">花开富贵1968</a>
      <span class="post-reply-list-user-info-top-time">2026-11-25 10:24:37</span></div>
    <div class="post-reply-list-content"><div class="reply-list-wrapper">
      <div class="quote-thread"><div class="index_quote-text__HggrH">引用 @某人 发表的:</div></div>
      <div class="m-c"><div class="thread-content-detail"><p>线上詹弟，线下詹哥</p></div></div>
    </div></div>
  </div>
  <div class="post-reply-list-container">
    <div class="post-reply-list-user-info-top"><a class="post-reply-list-user-info-top-name">我不吃饭她逼我也不吃</a>
      <span class="post-reply-list-user-info-top-time">2026-11-25 10:21:51</span></div>
    <div class="post-reply-list-content"><div class="m-c"><div class="thread-content-detail"><p>说的不就是我吗</p></div></div></div>
  </div>
  <ul class="hupu-rc-pagination">
    <li class="hupu-rc-pagination-next" aria-disabled="false"><a class="block-c" href="644193879-2.html">下一页</a></li>
  </ul>
</body></html>`;

// 真实结构：列表 <ul> 是标题 div 的兄弟节点，不在 div 内部（旧实现踩过这个坑）
const followsHtml = `
<html><body>
  <div class="hu-pc-navigation-wrap bbs-index-web-nav">
    <div class="hu-pc-navigation-type ">
      <div class="extra"><span class="isUnfold">收起</span></div>我的关注
    </div>
    <ul style="height:43px;visibility:visible;opacity:1">
      <li class="hu-pc-navigation-my-focus-item"><a href="/cavaliers">
        <span class="topic-icon"></span><div class="title">骑士专区</div><div class="hot">3.8w</div></a></li>
      <li class="hu-pc-navigation-my-focus-item"><a href="/topic-daily">
        <span class="topic-icon"></span><div class="title">步行街主干道</div><div class="hot">190.1w</div></a></li>
    </ul>
    <div class="hu-pc-navigation-type ">
      <div class="extra"><span class="isUnfold">收起</span></div>话题广场
    </div>
    <ul><li class="hu-pc-navigation-topic-type-item"><a href="/all-sports">综合体育</a></li></ul>
  </div>
</body></html>`;

const guestFollowsHtml = `
<html><body><div class="hu-pc-navigation-type ">
  <div class="extra">收起</div>我的关注
</div>
<ul><li class="hu-pc-navigation-my-focus-item login"><div>登录后的世界更精彩</div><a>登录</a></li></ul>
</body></html>`;

// --- 列表：两套模板 ---
const board = parseList(boardHtml, hupu, BOARD_URL);
assert.strictEqual(board.items.length, 1, '版列表应跳过空占位项');
assert.strictEqual(board.items[0].title, '詹姆斯：有些人平时对我说三道四');
assert.strictEqual(board.items[0].url, 'https://bbs.hupu.com/644193879.html');
assert.strictEqual(board.items[0].node, '篮球资讯');
assert.strictEqual(board.items[0].replies, 1671);
assert.strictEqual(board.items[0].lights, '50亮');
assert.strictEqual(board.nextUrl, '', '版页面没有分页控件，不应给下一页');

const zone = parseList(zoneHtml, hupu, ZONE_URL);
assert.strictEqual(zone.items.length, 1, '专区列表应跳过表头');
assert.strictEqual(zone.items[0].title, '哈登昨天比赛集锦。');
assert.strictEqual(zone.items[0].author, '东北巴蒂尔');
assert.strictEqual(zone.items[0].time, '11-25 15:13');
assert.strictEqual(zone.items[0].replies, 4, '“4 / 2752”应只取回复数');
assert.strictEqual(zone.nextUrl, 'https://bbs.hupu.com/cavaliers-2', '专区按路径页码推算下一页');

const zonePage2 = parseList(zoneHtml, hupu, 'https://bbs.hupu.com/cavaliers-2');
assert.strictEqual(zonePage2.nextUrl, 'https://bbs.hupu.com/cavaliers-3');

const zoneLast = parseList(zoneLastHtml, hupu, 'https://bbs.hupu.com/cavaliers-20');
assert.strictEqual(zoneLast.nextUrl, '', '最后一页不应给下一页');

// --- 帖子 ---
const topic = parseTopic(topicHtml, hupu, TOPIC_URL);
assert.strictEqual(topic.title, '[流言板]詹姆斯：有些人平时对我说三道四');
assert.strictEqual(topic.node, '篮球资讯');
assert.strictEqual(topic.author, '虎扑篮球资讯');
assert.strictEqual(topic.time, '2026-11-25 10:21:18');
assert.strictEqual(topic.content, '<p>正文第一段</p>', '正文只取第一份，不能带 SEO 重复块');
assert.strictEqual(topic.replies.length, 2);
assert.strictEqual(topic.replies[0].author, '花开富贵1968');
assert.ok(!/引用/.test(topic.replies[0].content), '引用块内容不应混进回复正文');
assert.strictEqual(topic.replies[0].content, '<p>线上詹弟，线下詹哥</p>');
assert.strictEqual(topic.nextUrl, 'https://bbs.hupu.com/644193879-2.html', '回复下一页');

// --- 我的关注 ---
const follows = service.parseFollows(followsHtml);
assert.deepStrictEqual(
  follows.map((tab) => tab.label),
  ['骑士专区', '步行街主干道'],
  '只取“我的关注”，不含话题广场'
);
assert.strictEqual(follows[0].url, 'https://bbs.hupu.com/cavaliers');
assert.strictEqual(follows[0].id, 'hupu-cavaliers');
assert.strictEqual(service.parseFollows(guestFollowsHtml).length, 0, '未登录时关注为空');

// 页面内嵌首屏数据（真实结构），登录后 pageData.follow 就是关注列表
const inlineHtml = `<html><body><script>window.$$data={"env":"prod","isLogin":true,"cateId":"8","pageData":{"isLogin":true,"follow":[{"topicId":"2","cateId":"1","name":"步行街主干道","logo":"https://i1.example/a.png","url":"/topic-daily","count":1901000,"countText":"190.1w"},{"topicId":"8","cateId":"8","name":"骑士专区","url":"/cavaliers","countText":"3.8w"}],"hot":[]}};</script></body></html>`;
const inlineTabs = service.parseFollowPageData(inlineHtml);
assert.deepStrictEqual(inlineTabs.map((tab) => tab.label), ['步行街主干道', '骑士专区']);
assert.strictEqual(inlineTabs[1].url, 'https://bbs.hupu.com/cavaliers');
assert.strictEqual(service.inlineLoginState(inlineHtml), true);

const guestInline = `<script>window.$$data={"env":"prod","isLogin":false,"pageData":{"isLogin":false,"follow":[]}};</script>`;
assert.strictEqual(service.parseFollowPageData(guestInline).length, 0);
assert.strictEqual(service.inlineLoginState(guestInline), false);
assert.strictEqual(service.parseFollowPageData('<html>no data</html>').length, 0);

const apiFollows = service.parseFollowApi(
  JSON.stringify({ code: 200, data: [{ topicId: 8, name: '骑士专区', url: '/cavaliers' }] })
);
assert.strictEqual(apiFollows.length, 1);
assert.strictEqual(apiFollows[0].label, '骑士专区');

// 接口多包一层、字段改名也要认得（站点换结构时不会整段丢失）
const nestedApi = service.parseFollowApi(
  JSON.stringify({
    code: 200,
    data: { result: { records: [{ topicId: 2, topicName: '步行街主干道', topicUrl: '/topic-daily' }] } }
  })
);
assert.strictEqual(nestedApi.length, 1);
assert.strictEqual(nestedApi[0].url, 'https://bbs.hupu.com/topic-daily');

const apiWithGuestLink = service.parseFollowApi(
  JSON.stringify({ code: 200, data: { list: [{ name: '登录', href: '/login' }] } })
);
assert.strictEqual(apiWithGuestLink.length, 0, '登录入口不算关注板块');
assert.strictEqual(service.parseFollowApi('Unauthorized!').length, 0);

console.log('HUPU_MOCK_OK', JSON.stringify({
  list: board.items.length + zone.items.length,
  replies: topic.replies.length,
  follows: follows.map((tab) => tab.label)
}));
