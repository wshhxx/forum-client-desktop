'use strict';

// 引用块归一的单测：各站写法 → 统一的 .q / .q-h / .q-b。
//   node test/quote-unit.js
const assert = require('assert');
const { sanitizeHtml } = require('../src/services/parser');

const BASE = 'https://example.com/';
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

const html = (body) => sanitizeHtml(body, BASE);
const count = (text, needle) => text.split(needle).length - 1;

ok('Discourse：aside.quote 归一，头只留名字', () => {
  const out = html(
    '<p>我的看法</p><aside class="quote" data-post="3"><div class="title">' +
      '<div class="quote-controls"></div><img class="avatar" src="a.png"> alice:</div>' +
      '<blockquote><p>被引用的原文</p></blockquote></aside><p>回复的话</p>'
  );
  assert.ok(out.includes('<div class="q"><div class="q-h">引用 @alice</div>'), out);
  assert.ok(out.includes('<div class="q-b"><p>被引用的原文</p></div>'), out);
  // 头像、引用控件这些壳子不该留在正文里
  assert.ok(!out.includes('quote-controls'), out);
  assert.ok(!out.includes('avatar'), out);
  assert.ok(out.includes('<p>我的看法</p>') && out.includes('<p>回复的话</p>'), out);
});

ok('Discuz：从「原帖由 <i>x</i> 于…发表」里取作者，元信息行去掉', () => {
  const out = html(
    '<div class="quote"><blockquote><p>原帖由 <i>bob</i> 于 2019-1-1 10:00 发表 ' +
      '<a href="x"><img src="i.gif"></a></p>很早以前的原文</blockquote></div><p>我的回复</p>'
  );
  assert.ok(out.includes('<div class="q-h">引用 @bob</div>'), out);
  assert.ok(out.includes('很早以前的原文'), out);
  assert.ok(!out.includes('原帖由'), out);
});

ok('NGA：头写在容器里，不在正文里重复一遍', () => {
  const out = html(
    '<div class="quote"><div class="quote-title">引用 carol 发表的</div>' +
      '<p>NGA 被引用的内容</p></div><p>层主的话</p>'
  );
  assert.ok(out.includes('<div class="q-h">引用 carol</div>'), out);
  assert.strictEqual(count(out, '引用 carol'), 1, out);
  assert.ok(out.includes('<p>NGA 被引用的内容</p>'), out);
});

ok('虎扑：quote-thread 归一，顺手剥掉「只看此人」', () => {
  const out = html(
    '<div class="quote-thread"><div class="index_bbs-thread-comp-container">' +
      '<div class="index_quote-text"><span>引用 @<a href="u">dave</a>发表的:</span>' +
      '<div class="index_quote-operate"><span>只看此人</span></div></div>' +
      '<div class="index_reply-thread"><div class="index_simple-detail-content">' +
      '<p>虎扑被引用的内容</p></div></div></div></div><p>虎扑层主的话</p>'
  );
  assert.ok(out.includes('<div class="q-h">引用 @dave</div>'), out);
  assert.ok(!out.includes('只看此人'), out);
  assert.ok(out.includes('<p>虎扑被引用的内容</p>'), out);
  assert.ok(!out.includes('quote-thread'), out);
});

ok('嵌套引用：里层也归一，且只归一次', () => {
  const out = html(
    '<aside class="quote"><div class="title">a:</div><blockquote>' +
      '<div class="quote"><blockquote><p>原帖由 <i>deep</i> 于 x 发表</p>更深一层</blockquote></div>' +
      '<p>中间层</p></blockquote></aside><p>最外层</p>'
  );
  assert.strictEqual(count(out, 'class="q"'), 2, out);
  assert.ok(out.includes('引用 @a') && out.includes('引用 @deep'), out);
  assert.ok(out.includes('更深一层') && out.includes('中间层'), out);
});

ok('空壳容器（只剩「引用」按钮）不当成引用块', () => {
  const out = html('<div class="quote">引用</div><p>正常正文</p>');
  assert.ok(out.includes('<div class="quote">引用</div>'), out);
  assert.ok(!out.includes('class="q"'), out);
});

ok('短引用照常归一（有 blockquote 就不是空壳）', () => {
  const out = html('<div class="quote"><blockquote>同意</blockquote></div><p>正文</p>');
  assert.ok(out.includes('<div class="q"><div class="q-b">同意</div></div>'), out);
});

ok('裸 blockquote 不动（没有容器可归，交给 CSS 画左线）', () => {
  const out = html('<blockquote>一段普通的引用文字</blockquote><p>后面的话</p>');
  assert.ok(out.includes('<blockquote>一段普通的引用文字</blockquote>'), out);
});

ok('引用里的图片保留，地址仍会补全', () => {
  const out = html(
    '<div class="quote"><blockquote><p>看图</p><img src="pic.png"></blockquote></div><p>正文</p>'
  );
  assert.ok(out.includes('src="https://example.com/pic.png"'), out);
});

ok('引用里的 javascript: 链接照旧被掐掉', () => {
  const out = html(
    '<div class="quote"><blockquote><a href="javascript:alert(1)">点我</a></blockquote></div>'
  );
  assert.ok(!/href="javascript:/i.test(out), out);
});

ok('引用里的 onclick 等事件属性照旧被清掉', () => {
  const out = html(
    '<div class="quote"><blockquote><p onclick="steal()">文字</p></blockquote></div>'
  );
  assert.ok(!/onclick/i.test(out), out);
});

console.log(`\n${pass} 项全通过`);
