'use strict';

// 权限页识别测试：Discuz 无权限时返回 HTTP 200 的“提示信息”页，
// 必须识别为需要登录，而不是当成“这个板块空了”。
const assert = require('assert');
const { detectAuthWall, parseList } = require('../src/services/parser');
const adapter = require('../src/adapters/4d4y');

// 1. 未登录访问权限版块
const wallHtml = `
<html><body>
  <div class="wrap"><h1>4D4Y 提示信息</h1>
    <p>您无权进行当前操作，原因如下：</p>
    <p>对不起，您还未登录，无权访问该版块。</p>
  </div>
</body></html>`;
const wall = detectAuthWall(wallHtml);
assert(wall, '权限页应被识别');
assert.strictEqual(wall.needLogin, true, '未登录应标记需要登录');

// 2. 阅读权限不足：提示但不强制登出
const perm = detectAuthWall('<div>抱歉，本帖要求阅读权限高于 20 才能浏览</div>');
assert(perm, '阅读权限提示应被识别');
assert.strictEqual(perm.needLogin, false, '阅读权限不足不应判定为未登录');

// 3. 正常列表页不能误判
const okHtml = `
<table id="threadlist">
  <tbody id="normalthread_1">
    <th class="subject"><span id="thread_1"><a href="viewthread.php?tid=1">正常标题</a></span></th>
    <td class="author"><cite><a href="space-uid-1.html">someone</a></cite></td>
  </tbody>
</table>`;
assert.strictEqual(detectAuthWall(okHtml), null, '正常页面不应误判');
const parsed = parseList(okHtml, adapter, 'https://www.4d4y.com/forum/forumdisplay.php?fid=7');
assert.strictEqual(parsed.items.length, 1, '正常页面应解析出 1 条');

// 4. 普通空态文案不算权限页
assert.strictEqual(detectAuthWall('<div class="state">这里还没有内容</div>'), null);

console.log('AUTH_WALL_MOCK_OK');
