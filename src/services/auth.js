'use strict';

// 登录态判定。
// 只按“Cookie 名字里有没有 auth”判断会严重误判：
//   - Discuz（4D4Y）会给访客下发 auth 类 Cookie，登录过期后旧的 cdb_auth 也不会被清掉；
//   - NGA 未登录时下发 ngaPassportUid=guest06b0680b5523e8，名字完全命中登录 Cookie。
// 因此：Cookie 只做初判（并排除游客值），站点能提供“已登录标记”时以页面为准。
//
// 判定结果有三态：
//   true  —— 明确已登录
//   false —— 明确未登录（站点说未登录 / 401 / 没有登录 Cookie）
//   null  —— 判定不了（网络失败、超时、Cloudflare 挑战页、站点改版）
// null 绝不能当成 false：否则早上网络抖一下，已登录的账号就被写盘成“未登录”，
// 界面上就成了「所有论坛都要重新登录」。
const crypto = require('crypto');
const { fetchPage } = require('./fetcher');

function decodeCookieValue(value) {
  const raw = String(value || '');
  try {
    return decodeURIComponent(raw);
  } catch (_) {
    return raw;
  }
}

// 访客标记不算用户名（Discuz 的 cUserAuth 里也会出现 guest）。
function isGuestName(name) {
  const value = String(name || '').trim();
  return !value || /^guest$/i.test(value) || /^guest[0-9a-f]{6,}$/i.test(value);
}

function nameFromCookies(cookies) {
  const list = Array.isArray(cookies) ? cookies : [];
  const pick = (re) => list.find((cookie) => re.test(cookie.name));

  // cUserAuth 形如 “用户名\tauth”，cKholder 就是用户名本身。
  const auth = pick(/^cUserAuth$/i);
  if (auth) {
    const name = decodeCookieValue(auth.value).split(/[\t\s]/)[0].trim();
    if (!isGuestName(name) && name.length <= 40) return name;
  }

  const holder = pick(/^cKholder$/i);
  if (holder) {
    const name = decodeCookieValue(holder.value).trim();
    // 过滤掉未解码的编码串与不可见字符，纯英文用户名要保留
    if (!isGuestName(name) && name.length <= 40 && !/[%\u0000-\u001f]/.test(name)) return name;
  }
  return '';
}

// 命中 auth.cookiePattern 的 Cookie（登录凭据候选）。
function authCookieList(adapter, cookies) {
  const auth = (adapter && adapter.auth) || {};
  const list = Array.isArray(cookies) ? cookies : [];
  let pattern;
  try {
    pattern = new RegExp(auth.cookiePattern || 'auth', 'i');
  } catch (_) {
    return [];
  }
  return list.filter((cookie) => pattern.test(cookie.name));
}

// 去掉明显是游客/空值的候选。
function realAuthCookies(adapter, cookies) {
  const auth = (adapter && adapter.auth) || {};
  const min = Number(auth.cookieMinLength) || 0;
  let matched = authCookieList(adapter, cookies);
  if (min) matched = matched.filter((cookie) => String(cookie.value || '').length >= min);

  if (!auth.cookieReject) return matched;
  let reject;
  try {
    reject = new RegExp(auth.cookieReject, 'i');
  } catch (_) {
    return matched;
  }
  return matched.filter((cookie) => !reject.test(decodeCookieValue(cookie.value)));
}

function cookieLooksLoggedIn(adapter, cookies) {
  return realAuthCookies(adapter, cookies).length > 0;
}

// 登录凭据指纹：Cookie 没变就不必再问服务器。
// 浏览器也是这么做的——重启浏览器不会重新校验一遍登录态。
function cookieSignature(adapter, cookies) {
  const matched = realAuthCookies(adapter, cookies);
  if (!matched.length) return '';
  const text = matched
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .sort()
    .join('\n');
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);
}

async function determineLoggedIn(adapter, cookies) {
  const list = Array.isArray(cookies) ? cookies : [];

  if (adapter.format === 'discourse') {
    if (!list.some((cookie) => /^_forum_session$/i.test(cookie.name))) return false;
    try {
      const payload = JSON.parse(await fetchPage(adapter, `${adapter.baseUrl}/session/current.json`));
      if (payload && payload.current_user && payload.current_user.username) return true;
      return null;
    } catch (_) {
      return null;
    }
  }

  // 站点提供“已登录标记”页面时以页面结果为准，这是唯一可靠的判断。
  const verify = adapter.auth && adapter.auth.verify;
  if (verify && verify.url) {
    try {
      const html = await fetchPage(
        adapter,
        verify.url,
        verify.referer ? { referer: verify.referer, xhr: true } : {}
      );
      if (verify.loggedIn && new RegExp(verify.loggedIn, 'i').test(html)) return true;
      if (verify.loggedOut && new RegExp(verify.loggedOut, 'i').test(html)) return false;
      // 既没看到“已登录”也没看到“未登录”：多半是挑战页或改版，不敢下结论
      return null;
    } catch (error) {
      // 接口型探针（如虎扑的关注接口）：401/403 就代表没登录
      if (verify.statusLoggedOut && error && (error.status === 401 || error.status === 403)) return false;
      // 网络不可用、超时、被要求安全验证：保持原状态，绝不改成“未登录”
      return null;
    }
  }

  return cookieLooksLoggedIn(adapter, list);
}

// 综合“上次记忆 / Cookie 现状 / 站点结论”得出最终登录状态。
// verdict 为 null（判不了）时以 Cookie 为准，绝不因为一次失败就判成未登录。
function resolveAuthState(adapter, cookies, previous, verdict) {
  const sig = cookieSignature(adapter, cookies);
  if (!sig) return { on: false, sig: '', at: Date.now() };

  let on;
  if (verdict === true) on = true;
  else if (verdict === false) on = false;
  else on = cookieLooksLoggedIn(adapter, cookies);

  // 站点没给结论、Cookie 也看不出登录：沿用上次结论，别把用户踢下线
  if (verdict === null && !on && previous && previous.on) on = true;

  return { on, sig, at: Date.now() };
}

module.exports = {
  decodeCookieValue,
  isGuestName,
  nameFromCookies,
  authCookieList,
  realAuthCookies,
  cookieLooksLoggedIn,
  cookieSignature,
  determineLoggedIn,
  resolveAuthState
};
