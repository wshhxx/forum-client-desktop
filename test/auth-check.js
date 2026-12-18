'use strict';

// 登录记忆的回归测试：
//   node test/auth-check.js
// 重点是“Cookie 还在就保持登录”，以及 4D4Y 的 cdb_auth 能被识别。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { cookieLooksLoggedIn, cookieSignature, determineLoggedIn, resolveAuthState } = require('../src/services/auth');
const adapter4d4y = require('../src/adapters/4d4y');
const adapterNga = require('../src/adapters/nga');
const adapterHupu = require('../src/adapters/hupu');

function cookie(name, value) {
  return { name, value, domain: '' };
}

// ---- 4D4Y：真实登录态只发 cdb_auth，必须认得出来 --------------------------
// 这里用假值占位，格式与真实 Cookie 一致：cdb_auth 是一段 URL 编码的哈希串。
const real4d4y = [
  cookie('cdb_auth', 'demo%2Ffake%2BAuthToken%2BFor%2BTestOnly%2BNotARealSession0000'),
  cookie('cdb_cookietime', '2592000'),
  cookie('cdb_sid', 'DEMO01'),
  cookie('cf_clearance', 'demo-clearance-token-for-test-only-00000000000000000000000000000000000000000000')
];
assert.strictEqual(cookieLooksLoggedIn(adapter4d4y, real4d4y), true, 'cdb_auth 应视为已登录');
assert.ok(cookieSignature(adapter4d4y, real4d4y).length === 16, '登录指纹应为 16 位');

// 访客：Discuz 下发 %09 / 空值，不能当成登录
assert.strictEqual(cookieLooksLoggedIn(adapter4d4y, [cookie('cdb_auth', '%09')]), false, '%09 是游客');
assert.strictEqual(cookieLooksLoggedIn(adapter4d4y, [cookie('cdb_auth', '')]), false, '空值不是登录');
assert.strictEqual(cookieLooksLoggedIn(adapter4d4y, [cookie('cUserAuth', 'guest')]), false, 'guest 不是登录');
assert.strictEqual(cookieLooksLoggedIn(adapter4d4y, []), false, '没有 Cookie 即未登录');

// 换一枚 Cookie，指纹必须变（否则会误以为还是同一次登录）
const changed = real4d4y.map((item) => ({ ...item }));
changed[0].value = 'anotherValuexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
assert.notStrictEqual(
  cookieSignature(adapter4d4y, real4d4y),
  cookieSignature(adapter4d4y, changed),
  '登录凭据变化时指纹要变化'
);

// ---- NGA：游客 ngaPassportUid 不算登录 -----------------------------------
assert.strictEqual(cookieLooksLoggedIn(adapterNga, [cookie('ngaPassportUid', 'guest06b0680b5523e8')]), false);
assert.strictEqual(cookieLooksLoggedIn(adapterNga, [cookie('ngaPassportUid', '12345678')]), true);

// ---- 虎扑：_HUPUSSOID 即登录凭据 -----------------------------------------
assert.strictEqual(cookieLooksLoggedIn(adapterHupu, [cookie('_HUPUSSOID', 'abc')]), true);
assert.strictEqual(cookieLooksLoggedIn(adapterHupu, []), false);

// ---- 判定不了时必须返回 null，而不是 false --------------------------------
// 把 verify 指向一个必然失败的地址（端口 1），模拟网络中断。
(async () => {
  // ---- 复现“昨晚正常、今早开机被判掉线”的还原过程 ------------------------
  const sig = cookieSignature(adapter4d4y, real4d4y);

  // 场景 1：老版本只存了 true，没有指纹；今早网络不通 → 仍应保持登录
  const migrated = resolveAuthState(adapter4d4y, real4d4y, { on: true, sig: '', at: 0 }, null);
  assert.strictEqual(migrated.on, true, '老格式升级 + 网络失败时应保持登录');
  assert.strictEqual(migrated.sig, sig, '应补上登录指纹');

  // 场景 2：已经被误判成 false（用户当前状态），Cookie 还在，网络不通 → 应自动恢复
  const recovered = resolveAuthState(adapter4d4y, real4d4y, { on: false, sig, at: 1 }, null);
  assert.strictEqual(recovered.on, true, 'Cookie 仍在时应自动恢复登录');

  // 场景 3：站点明确说未登录（Cookie 真过期）→ 必须显示未登录
  const denied = resolveAuthState(adapter4d4y, real4d4y, { on: true, sig, at: 1 }, false);
  assert.strictEqual(denied.on, false, '站点明确否定时要如实显示未登录');

  // 场景 4：Cookie 被清空（用户退出/被清理）→ 未登录
  const cleared = resolveAuthState(adapter4d4y, [], { on: true, sig, at: 1 }, null);
  assert.strictEqual(cleared.on, false, '没有登录 Cookie 时不能显示已登录');

  // 场景 5：指纹一致时启动应跳过联网校验（返回 true 表示需要通知界面）
  const same = resolveAuthState(adapter4d4y, real4d4y, { on: true, sig, at: 1 }, null);
  assert.strictEqual(same.sig, sig, '同一份 Cookie 指纹必须稳定');

  const broken = Object.create(adapter4d4y);
  broken.auth = { ...adapter4d4y.auth, verify: { url: 'http://127.0.0.1:1/nope' } };
  const verdict = await determineLoggedIn(broken, real4d4y);
  assert.strictEqual(verdict, null, '网络失败时不能下“未登录”的结论');

  console.log('auth-check: 全部通过');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
