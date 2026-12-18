'use strict';

// 昵称清洗与 JSON 取值的小单测（不需要网络，node 直接跑）
//   node test/profile-unit.js
const assert = require('assert');
const { usableName, pickPath } = require('../src/services/profile');

// 1) 按钮文字不能当昵称（4D4Y 顶栏「登录/退出/注册」就挨着昵称）
for (const bad of ['登录', '退出', '注册', '新会员', '我的', 'Login', 'guest', '已登录', '  ', '']) {
  assert.strictEqual(usableName(bad), '', `应被过滤：${bad}`);
}

// 2) 正常昵称要原样保留（含中文、下划线、点）
for (const good of ['张三', 'SGJ_ABC', 'neo.shen', '虎扑不普通的JRS']) {
  assert.strictEqual(usableName(good), good, `应保留：${good}`);
}

// 3) 过长与带控制字符的也挡掉
assert.strictEqual(usableName('x'.repeat(41)), '');
assert.strictEqual(usableName('bad\u0001name'), '');

// 4) JSON 点号路径
const nga = { data: { 0: { uid: 12, username: 'UID12', avatar: 'https://x/a.png' } } };
assert.strictEqual(pickPath(nga, 'data.0.username'), 'UID12');
assert.strictEqual(pickPath(nga, 'data.0.avatar'), 'https://x/a.png');
assert.strictEqual(pickPath(nga, 'data.9.username'), undefined);
assert.strictEqual(pickPath(nga, ''), undefined);

const hupu = { code: 1, data: { euid: 88, userInfo: { username: '某JRS', header: '' } } };
assert.strictEqual(pickPath(hupu, 'data.userInfo.username'), '某JRS');

// 5) 未登录的虎扑响应里没有 username，取到的应是 undefined（界面据此回退「已登录」）
assert.strictEqual(pickPath({ code: 0, data: null }, 'data.userInfo.username'), undefined);

console.log('PROFILE_UNIT_OK');
