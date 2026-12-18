'use strict';

// 右键菜单模板的单测：不解包 Electron，直接看 buildContextMenu 产出什么。
//   node test/context-menu-unit.js
const assert = require('assert');
const { buildContextMenu, articleText } = require('../src/services/context-menu');

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
  console.log('OK  ', name);
}
const labels = (items) => items.filter((i) => i.type !== 'separator').map((i) => i.label || i.role);
const article = { title: '一个标题', text: '正文第一段\n正文第二段', url: 'https://example.com/t/1' };
let copied = '';
const opts = (extra = {}) => ({ copy: (t) => (copied = t), openExternal: () => {}, ...extra });

ok('输入框：剪切/复制/粘贴/全选', () => {
  const items = buildContextMenu({ isEditable: true, selectionText: '' }, opts());
  assert.deepStrictEqual(labels(items), ['剪切', '复制', '粘贴', '全选']);
});

ok('选中文字：复制 + 全选，不给整篇', () => {
  const items = buildContextMenu({ selectionText: '选中的一段' }, opts({ article }));
  assert.deepStrictEqual(labels(items), ['复制', '全选']);
});

ok('正文空白处：整篇正文 + 全选', () => {
  const items = buildContextMenu({ selectionText: '' }, opts({ article }));
  assert.deepStrictEqual(labels(items), ['复制整篇正文', '全选']);
});

ok('整篇复制带标题与链接', () => {
  copied = '';
  const items = buildContextMenu({ selectionText: '' }, opts({ article }));
  items.find((i) => i.label === '复制整篇正文').click();
  assert.strictEqual(copied, '一个标题\nhttps://example.com/t/1\n\n正文第一段\n正文第二段');
});

ok('链接上：地址两条 + 全选', () => {
  copied = '';
  let opened = '';
  const items = buildContextMenu(
    { selectionText: '', linkURL: 'https://example.com/a?b=1' },
    { copy: (t) => (copied = t), openExternal: (u) => (opened = u) }
  );
  assert.deepStrictEqual(labels(items), ['复制链接地址', '在浏览器中打开链接', '全选']);
  items[0].click();
  assert.strictEqual(copied, 'https://example.com/a?b=1');
  items[1].click();
  assert.strictEqual(opened, 'https://example.com/a?b=1');
});

ok('图片上：图片地址两条，不塞整篇', () => {
  const items = buildContextMenu(
    { selectionText: '', mediaType: 'image', srcURL: 'https://example.com/a.png' },
    opts({ article })
  );
  assert.deepStrictEqual(labels(items), ['复制图片地址', '在浏览器中打开图片', '全选']);
});

ok('链接 + 正文：不重复整篇，末尾无悬空分隔线', () => {
  const items = buildContextMenu({ selectionText: '', linkURL: 'https://example.com/a' }, opts({ article }));
  assert.deepStrictEqual(labels(items), ['复制链接地址', '在浏览器中打开链接', '全选']);
  assert.notStrictEqual(items[items.length - 1].type, 'separator');
});

ok('顶栏等空处：不弹只有全选的菜单', () => {
  assert.deepStrictEqual(buildContextMenu({ selectionText: '' }, opts()), []);
  // Electron 没点中图片时给的是 'none'，不能当“有图片”处理
  assert.deepStrictEqual(buildContextMenu({ selectionText: '', mediaType: 'none' }, opts()), []);
});

ok('点在回复里：复制这条回复 + 整篇', () => {
  copied = '';
  const items = buildContextMenu({ selectionText: '' }, opts({ article: { ...article, reply: '这是一条回复' } }));
  assert.deepStrictEqual(labels(items), ['复制这条回复', '复制整篇正文', '全选']);
  items[0].click();
  assert.strictEqual(copied, '这是一条回复');
});

ok('只有空白的选中当没选中', () => {
  const items = buildContextMenu({ selectionText: '   \n ' }, opts({ article }));
  assert.deepStrictEqual(labels(items), ['复制整篇正文', '全选']);
});

ok('articleText 没有链接时不留空行', () => {
  assert.strictEqual(articleText({ title: '标题', text: '正文' }), '标题\n\n正文');
  assert.strictEqual(articleText(null), '');
});

console.log(`\n${pass} 项全通过`);
