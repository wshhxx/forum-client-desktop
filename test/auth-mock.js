'use strict';

// 登录态判定回归：必须区分“访客 Cookie”和“真的登录了”。
// 先替换 fetcher，再 require auth，才能让被替换的 fetchPage 生效。
const assert = require('assert');
const fetcher = require('../src/services/fetcher');

let nextHtml = '';
let offline = false;
fetcher.fetchPage = async () => {
  if (offline) throw new Error('network down');
  return nextHtml;
};

const auth = require('../src/services/auth');

const nga = require('../src/adapters/nga');
const d4 = require('../src/adapters/4d4y');

const cookie = (name, value) => ({ name, value, domain: 'x', path: '/' });
const run = async () => {
  // 1) NGA 未登录：站点会下发 ngaPassportUid=guestXXXX
  assert.strictEqual(
    auth.cookieLooksLoggedIn(nga, [
      cookie('ngaPassportUid', 'guest06b0680b5523e8'),
      cookie('lastvisit', '1795588277')
    ]),
    false,
    'NGA 游客 Cookie 不能判定为已登录'
  );

  // 2) NGA 已登录：ngaPassportUid 是真实数字 UID
  assert.strictEqual(
    auth.cookieLooksLoggedIn(nga, [cookie('ngaPassportUid', '41234567')]),
    true,
    'NGA 真实 UID 应判定为已登录'
  );

  // 3) NGA 只有空值
  assert.strictEqual(auth.cookieLooksLoggedIn(nga, [cookie('ngaPassportUid', '')]), false);

  // 4) 4D4Y 残留 cdb_auth，但页面显示“登录”链接 → 未登录（以页面为准）
  nextHtml = '<a href="logging.php?action=login">登录</a>';
  assert.strictEqual(
    await auth.determineLoggedIn(d4, [cookie('cdb_auth', 'stale-hash'), cookie('cdb_sid', 'abc')]),
    false,
    '4D4Y 页面出现登录链接时必须判定为未登录'
  );

  // 5) 4D4Y 页面显示“退出”链接 → 已登录
  nextHtml = '<a href="logging.php?action=logout&amp;formhash=1">退出</a>';
  assert.strictEqual(
    await auth.determineLoggedIn(d4, [cookie('cdb_auth', 'valid-hash')]),
    true,
    '4D4Y 页面出现退出链接时应判定为已登录'
  );

  // 6) 页面抓取失败时不能下任何结论：返回 null，由上层沿用“上次登录状态”
  //    这是本次修复的核心——早上网络抖一下不能把账号判成未登录。
  offline = true;
  assert.strictEqual(
    await auth.determineLoggedIn(d4, [cookie('cUserAuth', 'wshhxx%09hash')]),
    null,
    '网络失败时判定结果必须是 null（未知），不能是 false'
  );
  assert.strictEqual(await auth.determineLoggedIn(d4, [cookie('cdb_auth', 'stale-hash')]), null);
  assert.strictEqual(await auth.determineLoggedIn(d4, [cookie('cdb_sid', 'only-guest')]), null);
  // Cookie 初判仍是独立的兜底能力（不依赖网络）
  assert.strictEqual(auth.cookieLooksLoggedIn(d4, [cookie('cUserAuth', 'wshhxx%09hash')]), true);
  assert.strictEqual(auth.cookieLooksLoggedIn(d4, [cookie('cdb_auth', 'stale-hash')]), true);
  assert.strictEqual(auth.cookieLooksLoggedIn(d4, [cookie('cdb_sid', 'only-guest')]), false);
  offline = false;

  // 7) 用户名不能把 guest 当成登录用户
  assert.strictEqual(auth.nameFromCookies([cookie('cUserAuth', 'guest%09abc')]), '');
  assert.strictEqual(auth.nameFromCookies([cookie('cKholder', 'guest06b0680b')]), '');
  assert.strictEqual(auth.nameFromCookies([cookie('cUserAuth', 'wshhxx%09abc')]), 'wshhxx');
  assert.strictEqual(auth.nameFromCookies([cookie('cKholder', '%E5%BC%A0%E4%B8%89')]), '张三');

  // 8) 没有任何 Cookie → 未登录
  assert.strictEqual(auth.cookieLooksLoggedIn(d4, []), false);
  assert.strictEqual(auth.cookieLooksLoggedIn(nga, []), false);

  console.log('AUTH_MOCK_OK');
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
