'use strict';

// 正文视频的单测：iframe 换成卡片、<video> 补控件去自动播、空壳删掉。
const assert = require('assert');
const { sanitizeHtml } = require('../src/services/parser');

let pass = 0;
let fail = 0;
function ok(name, fn) {
  try {
    fn();
    pass += 1;
    console.log('OK   ' + name);
  } catch (error) {
    fail += 1;
    console.log('FAIL ' + name + ' → ' + error.message);
  }
}

ok('B 站 iframe 换成可点卡片', () => {
  const html = sanitizeHtml('<iframe src="//player.bilibili.com/player.html?bvid=BV1xx"></iframe>', 'https://example.com/t/1');
  assert.ok(!/<iframe/i.test(html), 'iframe 应被替换');
  assert.ok(/class="video-embed"/.test(html), '应有卡片容器');
  assert.ok(/视频（B 站）/.test(html), '应标出站点名');
  assert.ok(/href="https:\/\/player\.bilibili\.com\/player\.html\?bvid=BV1xx"/.test(html), '链接应绝对化');
});

ok('YouTube iframe 认得出站点', () => {
  const html = sanitizeHtml('<iframe src="https://www.youtube.com/embed/abc"></iframe>', '');
  assert.ok(/视频（YouTube）/.test(html));
});

ok('无 src 的 iframe 直接删掉', () => {
  const html = sanitizeHtml('<p>前</p><iframe></iframe><p>后</p>', '');
  assert.ok(!/<iframe/i.test(html));
  assert.ok(!/video-embed/.test(html));
});

ok('video 去掉 autoplay 并补 controls', () => {
  const html = sanitizeHtml('<video src="/a.mp4" autoplay loop></video>', 'https://cdn.example.com/x/');
  assert.ok(!/autoplay/.test(html), 'autoplay 应被去掉');
  assert.ok(/controls/.test(html), '应补 controls');
  assert.ok(/playsinline/.test(html), '应补 playsinline');
  assert.ok(/preload="metadata"/.test(html), '应设 preload');
  assert.ok(/src="https:\/\/cdn\.example\.com\/a\.mp4"/.test(html), '地址应绝对化');
});

ok('video 里的 source 也绝对化', () => {
  const html = sanitizeHtml('<video><source src="/v/a.mp4" type="video/mp4"></video>', 'https://cdn.example.com/dir/');
  assert.ok(/src="https:\/\/cdn\.example\.com\/v\/a\.mp4"/.test(html));
});

ok('没有地址的 video 空壳不留', () => {
  const html = sanitizeHtml('<p>文字</p><video></video>', '');
  assert.ok(!/<video/i.test(html));
  assert.ok(/文字/.test(html));
});

ok('audio 一样补控件', () => {
  const html = sanitizeHtml('<audio src="/a.mp3" autoplay></audio>', 'https://cdn.example.com/');
  assert.ok(/controls/.test(html) && !/autoplay/.test(html));
});

ok('script 仍然被清掉', () => {
  const html = sanitizeHtml('<script>alert(1)</script><p>正文</p>', '');
  assert.ok(!/script/i.test(html));
});

console.log(fail ? `\n${fail} 项失败` : `\n${pass} 项全通过`);
process.exit(fail ? 1 : 0);
