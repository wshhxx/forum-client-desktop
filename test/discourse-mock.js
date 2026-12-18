'use strict';
const assert = require('assert');
const d = require('../src/services/discourse');

// Discourse 解析器是通用能力，这里用 mock 适配器验证，不依赖任何具体论坛。
const adapter = {
  id: 'mock-discourse',
  name: 'Mock Discourse',
  baseUrl: 'https://linux.do',
  homeUrl: 'https://linux.do/latest.json',
  topicPath: '/t/',
  hosts: ['linux.do'],
  format: 'discourse'
};

const listJson = {
  topic_list: {
    topics: [
      {
        id: 856478,
        slug: 'topic',
        title: '如何分页时间序刷L站',
        posts_count: 12,
        last_posted_at: '2026-11-24T07:12:00.000Z',
        category: { name: '开发调优' },
        last_poster_username: 'simple'
      },
      {
        id: 900001,
        slug: 'share',
        title: '<img src=x onerror=alert(1)> 资源分享',
        posts_count: 1,
        created_at: '2026-11-23T02:00:00.000Z',
        author: 'xss-user'
      }
    ],
    more_topics_url: '/latest.json?page=1'
  }
};

const topicJson = {
  title: '如何分页时间序刷L站',
  category: { name: '开发调优' },
  post_stream: {
    posts: [
      {
        username: 'simple',
        post_number: 1,
        created_at: '2026-11-24T06:00:00.000Z',
        cooked: '<p>正文内容 <a href="/t/topic/1">链接</a></p><script>alert(1)</script>'
      },
      {
        username: 'sureai',
        post_number: 2,
        created_at: '2026-11-24T06:30:00.000Z',
        cooked: '<p>回复内容</p>'
      }
    ]
  }
};

const list = d.parseList(JSON.stringify(listJson), adapter, adapter.homeUrl);
assert.strictEqual(list.items.length, 2);
assert.strictEqual(list.items[0].title, '如何分页时间序刷L站');
assert.strictEqual(list.items[0].url, 'https://linux.do/t/topic/856478');
assert.strictEqual(list.items[0].node, '开发调优');
assert.strictEqual(list.items[0].author, 'simple');
assert.strictEqual(list.items[0].replies, 11);
assert.strictEqual(list.nextUrl, 'https://linux.do/latest.json?page=1');

const topic = d.parseTopic(JSON.stringify(topicJson), adapter, 'https://linux.do/t/topic/856478');
assert.strictEqual(topic.title, '如何分页时间序刷L站');
assert.strictEqual(topic.node, '开发调优');
assert.strictEqual(topic.author, 'simple');
assert.ok(topic.content.includes('正文内容'));
assert.ok(!topic.content.includes('<script'));
assert.strictEqual(topic.replies.length, 1);
assert.strictEqual(topic.replies[0].floor, '2');
assert.ok(topic.replies[0].content.includes('回复内容'));

assert.strictEqual(
  d.toApiUrl('https://linux.do/t/topic/856478', 'topic'),
  'https://linux.do/t/856478.json'
);
assert.strictEqual(d.toApiUrl('https://linux.do/latest.json', 'list'), 'https://linux.do/latest.json');

console.log('DISCOURSE_MOCK_OK', JSON.stringify({ list: list.items.length, replies: topic.replies.length }));
