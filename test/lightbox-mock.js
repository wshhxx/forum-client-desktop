'use strict';
// Discourse 正文里的配图外壳（lightbox-wrapper）必须被拆干净：
//   · .meta 是文件名/尺寸说明，我们没带那边的样式表，留着会变成正文里的杂字
//   · a.lightbox 指向原图，我们有自己的看图层，留着只会多一层包裹
// 顺手守住一个老坑：界面自己的看图层类名不能叫 lightbox，正文里的 <a class="lightbox">
// 会被套上全屏遮罩，整个帖子只剩一张图。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { sanitizeHtml } = require('../src/services/parser');

const cooked = [
  '<p>前面一段话。</p>',
  '<div class="lightbox-wrapper">',
  '<a class="lightbox" href="https://cdn.example.com/original/abc.png" title="image">',
  '<img src="https://cdn.example.com/optimized/abc_2_690x256.png" alt="image" width="690" height="256">',
  '<div class="meta"><svg class="fa d-icon"></svg>',
  '<span class="filename">image<span class="informations">467×290 7.83 KB</span></span>',
  '</div>',
  '</a>',
  '</div>',
  '<p>后面一段话。</p>'
].join('');

const html = sanitizeHtml(cooked, 'https://linux.do/t/1');
assert.ok(/<img[^>]+src="https:\/\/cdn\.example\.com\/optimized\/abc_2_690x256\.png"/.test(html), '图片本身要保留');
assert.ok(!/lightbox/.test(html), 'lightbox 外壳（div 和 a）都要拆掉');
assert.ok(!/467×290|7\.83 KB/.test(html), '文件名/尺寸说明必须清掉');
assert.ok(!/<svg/.test(html), '外壳里的图标一并清掉');
assert.ok(/前面一段话/.test(html) && /后面一段话/.test(html), '正文段落不能受损');

const css = fs.readFileSync(path.join(__dirname, '../renderer/style.css'), 'utf8');
assert.ok(/#lightbox \{/.test(css), '看图层要用 id 选择器，避免和正文类名撞车');
assert.ok(!/^\.lightbox \{/m.test(css), '不能再有 .lightbox 这类通用类名');

console.log('LIGHTBOX_MOCK_OK', JSON.stringify({ len: html.length, hasMeta: /meta/.test(html) }));
