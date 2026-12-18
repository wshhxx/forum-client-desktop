'use strict';

const assert = require('assert');
const { parseFavorites } = require('../src/services/nga');

const base = 'https://bbs.nga.cn';

const json = JSON.stringify({
  error: null,
  data: {
    '0': {
      1: { fid: '-7', name: '网事杂谈' },
      2: { fid: '181', name: '魔兽世界' },
      3: { stid: '29111018', name: '魔法禁书目录' }
    }
  },
  time: 1795574281
});

const tabs = parseFavorites(json, base);
assert.strictEqual(tabs.length, 3);
assert.strictEqual(tabs[0].label, '网事杂谈');
assert.strictEqual(tabs[0].url, `${base}/thread.php?fid=-7`);
assert.strictEqual(tabs[2].url, `${base}/thread.php?stid=29111018`);

assert.deepStrictEqual(parseFavorites('{"error":["请先登录论坛"]}', base), []);

const html =
  '<a href="/thread.php?fid=-7">网事杂谈</a><a href="thread.php?fid=181">魔兽世界</a>';
const htmlTabs = parseFavorites(html, base);
assert.strictEqual(htmlTabs.length, 2);
assert.strictEqual(htmlTabs[1].label, '魔兽世界');

console.log('NGA_FAVORITES_MOCK_OK', tabs.map((tab) => tab.label).join(' / '));
