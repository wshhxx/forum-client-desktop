'use strict';

// V2EX 翻页：页码在 query 的 p 上，翻页必须留在当前板块（?tab=xxx / /go/节点 / /recent）。
// 这里用最小 HTML 模拟 V2EX 的页码输入框，验证生成的下一页地址。
const assert = require('assert');
const { parseList } = require('../src/services/parser');

const adapter = {
  list: {
    itemSelector: '.item',
    fields: { title: { selector: 'a', pick: 'text' }, url: { selector: 'a', pick: 'href', resolve: true } },
    next: {
      pageParam: 'p',
      pageSize: 20,
      current: { selector: 'input.page_input', pick: 'value' },
      max: { selector: 'input.page_input', pick: 'max' }
    }
  }
};

const items = (n) =>
  Array.from({ length: n }, (_, i) => `<div class="item"><a href="/t/${i}">第 ${i} 条</a></div>`).join('');

const page = (count, current, max) => `
  ${items(count)}
  ${current === null ? '' : `<input class="page_input" value="${current}" min="1" max="${max}" />`}
`;

const next = (html, url, target = adapter) => parseList(html, target, url).nextUrl;

// 1) 全部：/recent?p=1 → /recent?p=2
assert.strictEqual(next(page(20, 1, 99), 'https://global.v2ex.co/recent?p=1'), 'https://global.v2ex.co/recent?p=2');

// 2) 板块第一页没有 p 参数 → 补上 p=2，并且不能丢掉 tab
assert.strictEqual(
  next(page(20, 1, 99), 'https://global.v2ex.co/?tab=tech'),
  'https://global.v2ex.co/?tab=tech&p=2'
);

// 3) 板块第 3 页 → 第 4 页，tab 原样保留
assert.strictEqual(
  next(page(20, 3, 99), 'https://global.v2ex.co/?tab=tech&p=3'),
  'https://global.v2ex.co/?tab=tech&p=4'
);

// 4) 节点页也走同一条路
assert.strictEqual(
  next(page(20, 2, 99), 'https://global.v2ex.co/go/apple?p=2'),
  'https://global.v2ex.co/go/apple?p=3'
);

// 5) 页面没给 max（只有输入框和满页 20 条）→ 仍给下一页
assert.strictEqual(next(page(20, 1, undefined), 'https://global.v2ex.co/?tab=jobs'), 'https://global.v2ex.co/?tab=jobs&p=2');

// 6) 页面没给 max，列表不满一页 → 视为末页，不再给下一页
assert.strictEqual(next(page(7, null, undefined), 'https://global.v2ex.co/?tab=jobs&p=5'), '');

// 7) 已到最后一页 → 不给下一页
assert.strictEqual(next(page(20, 99, 99), 'https://global.v2ex.co/?tab=tech&p=99'), '');
assert.strictEqual(next(page(20, 99, 99), 'https://global.v2ex.co/recent?p=99'), '');

// 8) 其它参数不能因为翻页丢掉
assert.strictEqual(
  next(page(20, 1, 9), 'https://global.v2ex.co/recent?order=created&p=1'),
  'https://global.v2ex.co/recent?order=created&p=2'
);

/* --------------------------------------------------------------------------
   「最热」板块：?tab=hot&p=2 服务端不认（两页内容一样），官方翻页是底部
   「更多新主题」，指向 /recent?p=2。规则写在 tab.next 上，只对这一屏生效。
   -------------------------------------------------------------------------- */
const hotAdapter = Object.assign({}, adapter, {
  baseUrl: 'https://global.v2ex.co',
  tabs: [
    { id: 'recent', label: '全部', url: 'https://global.v2ex.co/recent?p=1' },
    { id: 'hot', label: '最热', url: 'https://global.v2ex.co/?tab=hot', next: { url: '/recent?p=2' } },
    { id: 'tech', label: '技术', url: 'https://global.v2ex.co/?tab=tech' }
  ]
});

// 最热页面上本来没有页码输入框，只有一屏内容 + 底部「更多新主题」
const hotHtml = `
  ${items(20)}
  <div class="inner">
    <a href="/recent?p=2" class="super normal button">更多新主题</a>
  </div>
`;

// 9) 最热：下一页是全部列表的第 2 页，不是无效的 ?tab=hot&p=2
assert.strictEqual(
  next(hotHtml, 'https://global.v2ex.co/?tab=hot', hotAdapter),
  'https://global.v2ex.co/recent?p=2'
);

// 10) 最热：页面上没有按钮、也没有页码框时照样能翻（固定地址，不靠版式）
assert.strictEqual(
  next(items(20), 'https://global.v2ex.co/?tab=hot', hotAdapter),
  'https://global.v2ex.co/recent?p=2'
);

// 11) 最热：地址上带了 p 也仍认作同一板块
assert.strictEqual(
  next(items(20), 'https://global.v2ex.co/?tab=hot&p=3', hotAdapter),
  'https://global.v2ex.co/recent?p=2'
);

// 12) 其它板块不受影响：技术页照样按 p 翻页，不会被带到 /recent
assert.strictEqual(
  next(page(20, 1, 99), 'https://global.v2ex.co/?tab=tech', hotAdapter),
  'https://global.v2ex.co/?tab=tech&p=2'
);

// 13) 全部板块：页面上就算有「更多新主题」也按页码走，不跳回第 2 页
assert.strictEqual(
  next(`${page(20, 5, 99)}<a class="super normal button" href="/recent?p=2">更多新主题</a>`, 'https://global.v2ex.co/recent?p=5', hotAdapter),
  'https://global.v2ex.co/recent?p=6'
);

console.log('V2EX_PAGE_MOCK_OK');
