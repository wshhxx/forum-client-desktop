'use strict';

// linux.do（Discourse）适配器的离线回归：
// URL 转接口、列表字段映射、置顶识别、分类名映射、详情与回复解析。
const assert = require('assert');
const adapter = require('../src/adapters/linuxdo');
const discourse = require('../src/services/discourse');

// 1) 页面地址 → JSON 接口
const cases = [
  ['https://linux.do/latest', 'https://linux.do/latest.json'],
  ['https://linux.do/c/develop/4', 'https://linux.do/c/develop/4.json'],
  ['https://linux.do/c/develop/4?page=1', 'https://linux.do/c/develop/4.json?page=1'],
  ['https://linux.do/latest?no_definitions=true&page=2', 'https://linux.do/latest.json?no_definitions=true&page=2'],
  ['https://linux.do/t/some-slug/3208166', 'https://linux.do/t/3208166.json'],
  ['https://linux.do/t/123', 'https://linux.do/t/123.json'],
  ['https://linux.do/latest.json', 'https://linux.do/latest.json'],
  // 话题排序与二级分类、标签页
  ['https://linux.do/hot', 'https://linux.do/hot.json'],
  ['https://linux.do/top', 'https://linux.do/top.json'],
  ['https://linux.do/c/cloud-asset/94', 'https://linux.do/c/cloud-asset/94.json'],
  ['https://linux.do/tag/原创', 'https://linux.do/tag/%E5%8E%9F%E5%88%9B.json'],
  ['https://linux.do/tag/精华神帖', 'https://linux.do/tag/%E7%B2%BE%E5%8D%8E%E7%A5%9E%E5%B8%96.json']
];
for (const [input, expected] of cases) {
  assert.strictEqual(discourse.toApiUrl(input, 'list'), expected, `toApiUrl ${input}`);
}

// 1b) 标签栏声明的板块必须都在，且地址形态正确
const tabsById = new Map(adapter.tabs.map((tab) => [tab.id, tab]));
for (const [id, label] of [
  ['hot', '热门'],
  ['top', '排行榜'],
  ['cloud', '网盘资源'],
  ['digest', '精华神帖'],
  ['original', '原创']
]) {
  const tab = tabsById.get(id);
  assert.ok(tab, `缺少板块 ${label}`);
  assert.strictEqual(tab.label, label, `${id} 的标签名`);
}
assert.strictEqual(tabsById.get('hot').url, 'https://linux.do/hot');
assert.strictEqual(tabsById.get('top').url, 'https://linux.do/top');
assert.strictEqual(tabsById.get('cloud').url, 'https://linux.do/c/cloud-asset/94', '网盘资源是二级分类');
assert.ok(tabsById.get('digest').url.endsWith('/tag/精华神帖'));
assert.ok(tabsById.get('original').url.endsWith('/tag/原创'));
assert.strictEqual(adapter.nodeNames[94], '网盘资源', '二级分类要能显示归属');

// 2) 列表：置顶 / 分类名 / 回复数 / 作者
const listJson = {
  topic_list: {
    topics: [
      {
        id: 900,
        title: '置顶公告标题',
        slug: 'topic',
        posts_count: 12,
        category_id: 4,
        last_poster_username: 'alice',
        last_posted_at: '2026-11-26T06:00:00.000Z',
        pinned: true
      },
      {
        id: 901,
        title: '普通主题标题',
        slug: 'topic',
        posts_count: 1,
        category_id: 11,
        last_poster_username: 'bob',
        created_at: '2026-11-25T10:00:00.000Z',
        pinned_globally: true
      },
      {
        id: 902,
        title: '另一条普通主题',
        slug: 'topic',
        posts_count: 4,
        category_id: 404,
        last_poster_username: 'carol',
        created_at: '2026-11-24T10:00:00.000Z'
      }
    ],
    more_topics_url: '/latest?no_definitions=true&page=1'
  }
};

const list = discourse.parseList(JSON.stringify(listJson), adapter, 'https://linux.do/latest');
assert.strictEqual(list.items.length, 3);
assert.strictEqual(list.items[0].pinned, true, '版内置顶');
assert.strictEqual(list.items[1].pinned, true, '全局置顶也算置顶');
assert.strictEqual(list.items[2].pinned, false, '普通主题不是置顶');
assert.strictEqual(list.items[0].node, '开发调优', '分类 id 映射成名称');
assert.strictEqual(list.items[1].node, '搞七捻三');
assert.strictEqual(list.items[2].node, '', '未知分类返回空串');
assert.strictEqual(list.items[0].replies, 11, '回复数 = 楼层数 - 1');
assert.strictEqual(list.items[0].author, 'alice');
assert.strictEqual(list.items[0].url, 'https://linux.do/t/topic/900');
assert.strictEqual(list.nextUrl, 'https://linux.do/latest?no_definitions=true&page=1');

// 3) 详情：正文 HTML 清洗 + 回复楼层
const topicJson = {
  title: '一个帖子',
  category: { name: '开发调优' },
  post_stream: {
    posts: [
      { username: 'alice', created_at: '2026-11-26T06:00:00.000Z', post_number: 1, cooked: '<p>正文<script>alert(1)</script></p>' },
      { username: 'bob', created_at: '2026-11-26T06:05:00.000Z', post_number: 2, cooked: '<p>第一条回复</p>' }
    ]
  }
};
const topic = discourse.parseTopic(JSON.stringify(topicJson), adapter, 'https://linux.do/t/x/900');
assert.strictEqual(topic.title, '一个帖子');
assert.strictEqual(topic.node, '开发调优');
assert.strictEqual(topic.author, 'alice');
assert.strictEqual(topic.replies.length, 1);
assert.strictEqual(topic.replies[0].author, 'bob');
assert.strictEqual(topic.replies[0].floor, '2');
assert.ok(!/script/i.test(topic.content), '正文里的 script 必须被清掉');
assert.ok(/正文/.test(topic.content));

// 4) 凭据识别：只有 _t 才算登录，匿名访客的 _forum_session 不算
const auth = require('../src/services/auth');
const guest = [{ name: '_forum_session', value: 'x'.repeat(40) }, { name: '_t', value: 'short' }];
const member = [{ name: '_forum_session', value: 'x'.repeat(40) }, { name: '_t', value: 'a'.repeat(40) }];
assert.strictEqual(auth.cookieLooksLoggedIn(adapter, guest), false, '短 _t 视为未登录');
assert.strictEqual(auth.cookieLooksLoggedIn(adapter, member), true);
assert.strictEqual(auth.cookieLooksLoggedIn(adapter, [{ name: '_forum_session', value: 'x' }]), false, '只有 session 不算登录');

// 5) DoH 端点选择：只给站点自己声明的，不掺公共默认值
const doh = require('../src/services/doh');
const servers = doh.secureServers(adapter);
assert.deepStrictEqual(servers, adapter.doh.providers, 'secureServers 只返回适配器声明的端点');

console.log('LINUXDO_MOCK_OK', JSON.stringify({
  items: list.items.length,
  pinned: list.items.filter((i) => i.pinned).length,
  replies: topic.replies.length,
  servers: servers.length
}));
