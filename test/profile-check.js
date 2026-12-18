'use strict';

// 昵称解析的端到端检查（走真实站点，不登录）：
//   - 未登录时必须返回 null（界面回退「已登录」），绝不能把按钮文字当账号名；
//   - NGA 的公开用户接口要能按 uid 取到 username（登录后 uid 来自 Cookie）。
//   electron test/profile-check.js
const { app, session } = require('electron');
const { getAdapters } = require('../src/adapters');
const { resolveProfile, usableName } = require('../src/services/profile');
const { fetchPage } = require('../src/services/fetcher');

const IDS = ['nga', '4d4y', 'hupu'];

function sesOf(adapter) {
  return session.fromPartition(adapter.partition || `persist:forum-${adapter.id}`);
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const adapters = getAdapters();
  const pick = (id) => adapters.find((item) => item.id === id);
  let bad = 0;

  for (const id of IDS) {
    const adapter = pick(id);
    if (!adapter) {
      console.log('MISS', id, '适配器没加载');
      bad += 1;
      continue;
    }
    const profile = await resolveProfile(adapter);
    const ok = profile === null;
    if (!ok) bad += 1;
    console.log(ok ? 'OK  ' : 'FAIL', id.padEnd(6), '未登录 →', profile ? JSON.stringify(profile) : 'null');
  }

  // NGA：装一个 uid Cookie，走它自己的公开资料接口，应拿到 username
  const nga = pick('nga');
  if (nga) {
    const ses = sesOf(nga);
    await ses.cookies.set({ url: 'https://bbs.nga.cn/', name: 'ngaPassportUid', value: '1' });
    // Cookie 落盘是异步的，紧接着读可能还看不到
    await new Promise((resolve) => setTimeout(resolve, 200));
    const profile = await resolveProfile(nga);
    const ok = Boolean(profile && profile.name === 'UID1');
    if (!ok) bad += 1;
    console.log(ok ? 'OK  ' : 'FAIL', 'nga    uid=1 →', profile ? JSON.stringify(profile) : 'null');
    await ses.cookies.remove('https://bbs.nga.cn/', 'ngaPassportUid');
  }

  // 4D4Y：资料页必须真的能打开（以前指向 index.php，403，兜底等于没生效）
  if (pick('4d4y')) {
    const adapter = pick('4d4y');
    try {
      const html = await fetchPage(adapter, adapter.profile.url, { referer: adapter.baseUrl });
      const ok = /id="umenu"|id="um"/.test(html);
      if (!ok) bad += 1;
      console.log(ok ? 'OK  ' : 'FAIL', '4d4y   资料页可读，顶栏存在', `(${html.length} 字节)`);
    } catch (error) {
      bad += 1;
      console.log('FAIL', '4d4y   资料页打不开：', error.message);
    }
  }

  // 虎扑：接口未登录时应返回「用户未登录」，且解析不出昵称
  const hupu = pick('hupu');
  if (hupu) {
    try {
      const raw = await fetchPage(hupu, hupu.profile.url, { referer: hupu.baseUrl });
      const data = JSON.parse(raw);
      const name = usableName(data && data.data && data.data.userInfo && data.data.userInfo.username);
      const ok = name === '';
      if (!ok) bad += 1;
      console.log(ok ? 'OK  ' : 'FAIL', 'hupu   接口返回', JSON.stringify(data.msg || data.code), '→ 昵称', name || '(空)');
    } catch (error) {
      bad += 1;
      console.log('FAIL', 'hupu   接口异常：', error.message);
    }
  }

  console.log(bad === 0 ? 'PROFILE_SOURCES_OK' : `PROFILE_SOURCES_BAD(${bad})`);
  app.exit(bad === 0 ? 0 : 1);
});
