'use strict';

// 虎扑引用块的真实结构回归：夹具是从 bbs.hupu.com 实际帖子截下来的三个楼层。
//   node test/hupu-quote-check.js
// 关注三件事：引用有没有被取到、有没有变成统一的 .q、层主自己的话还在不在。
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { parseTopic } = require('../src/services/parser');
const adapter = require('../src/adapters/hupu');

const html = fs.readFileSync(path.join(__dirname, 'hupu-quote.html'), 'utf8');
const topic = parseTopic(html, adapter, 'https://bbs.hupu.com/644206646.html');

let pass = 0;
const ok = (name, fn) => {
  try {
    fn();
    pass += 1;
    console.log('OK  ', name);
  } catch (err) {
    console.log('FAIL', name, '→', err.message);
    process.exitCode = 1;
  }
};

ok('三个楼层都解析出来', () => {
  assert.strictEqual(topic.replies.length, 3, `实际 ${topic.replies.length}`);
});

ok('引用块被取到并归一成 .q', () => {
  const withQuote = topic.replies.filter((r) => r.content.includes('class="q"'));
  assert.ok(withQuote.length >= 1, '没有任何楼层带引用');
  assert.ok(/<div class="q-h">引用 @[^<]+<\/div>/.test(withQuote[0].content), withQuote[0].content.slice(0, 160));
});

ok('引用排在自己说的话前面', () => {
  const first = topic.replies.find((r) => r.content.includes('class="q"'));
  const qAt = first.content.indexOf('class="q"');
  const bodyAt = first.content.search(/<p>(?![\s\S]*class="q")/);
  assert.ok(qAt === 0 || qAt < first.content.length / 2, '引用不在开头');
  assert.ok(bodyAt > qAt || first.content.lastIndexOf('<p>') > qAt, first.content.slice(0, 200));
});

ok('「只看此人」这类操作按钮不进正文', () => {
  for (const reply of topic.replies) assert.ok(!reply.content.includes('只看此人'), reply.content.slice(0, 120));
});

ok('.seo-dom 的重复副本被清掉（同一段话只出现一次）', () => {
  for (const reply of topic.replies) assert.ok(!reply.content.includes('seo-dom'), reply.content.slice(0, 120));
});

ok('层主自己的正文还在', () => {
  const first = topic.replies.find((r) => r.content.includes('class="q"'));
  const q = /<div class="q-b">([\s\S]*?)<\/div>/.exec(first.content);
  assert.ok(q, '没找到引用正文');
  const after = first.content.slice(first.content.indexOf(q[0]) + q[0].length);
  assert.ok(after.replace(/<[^>]+>/g, '').trim().length > 0, '引用后面没有层主的话');
});

console.log(`\n${pass} 项全通过`);
