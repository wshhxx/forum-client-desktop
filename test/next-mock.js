'use strict';

// 分页解析：链接式（有“下一页”链接）与页码式（只有页码输入框）两种规则。
const assert = require('assert');
const { parseList } = require('../src/services/parser');

const adapter = {
  list: {
    itemSelector: '.item',
    fields: { title: { selector: 'a', pick: 'text' }, url: { selector: 'a', pick: 'href', resolve: true } },
    next: {
      current: { selector: 'input.page_input', pick: 'value' },
      max: { selector: 'input.page_input', pick: 'max' },
      template: '/recent?p={page}'
    }
  }
};

const page = (current, max) => `
  <div class="item"><a href="/t/1">一条</a></div>
  ${current === null ? '' : `<input class="page_input" value="${current}" min="1" max="${max}" />`}
`;

// 页码式：第 2 页 → 第 3 页
let out = parseList(page(2, 10), adapter, 'https://global.v2ex.co/recent?p=2');
assert.strictEqual(out.items.length, 1);
assert.strictEqual(out.nextUrl, 'https://global.v2ex.co/recent?p=3');

// 最后一页不再给“下一页”
out = parseList(page(10, 10), adapter, 'https://global.v2ex.co/recent?p=10');
assert.strictEqual(out.nextUrl, '');

// 页面没有分页器（例如 V2EX 的 ?tab=hot）→ 没有下一页
out = parseList(page(null, 0), adapter, 'https://global.v2ex.co/?tab=hot');
assert.strictEqual(out.nextUrl, '');

// 链接式规则保持原有行为
const linkAdapter = {
  list: {
    itemSelector: '.item',
    fields: { title: { selector: 'a', pick: 'text' } },
    next: { selector: 'a.next', pick: 'href', resolve: true }
  }
};
out = parseList('<div class="item"><a>一条</a></div><a class="next" href="/list?page=2">下一页</a>', linkAdapter, 'https://x.test/list');
assert.strictEqual(out.nextUrl, 'https://x.test/list?page=2');

console.log('NEXT_MOCK_OK');
