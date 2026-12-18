'use strict';

// NGA 收藏版面读取。
// 站点接口：nuke.php?__lib=forum_favor2&__act=forum_favor&action=get
// 登录态下返回 data["0"]，每项是 { fid|stid, name, ... }。
const cheerio = require('cheerio');
const { fetchPage } = require('./fetcher');
const tabStore = require('./tab-store');

const FAVORITES_QUERY =
  '/nuke.php?__lib=forum_favor2&__act=forum_favor&action=get&__output=11&__inchst=UTF8';
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();
// 收藏接口明确返回“未登录”时记下来，供上层纠正登录状态。
const unauthorized = new Set();
const UNAUTHORIZED_RE = /未登录|尚未登录|请先登录|请您先登录|login_required|必须登录/i;

function isUnauthorized(id) {
  return unauthorized.has(id);
}

function favoritesUrl(adapter) {
  return `${adapter.baseUrl}${FAVORITES_QUERY}`;
}

function toTab(baseUrl, id, label, param) {
  const value = String(id || '').trim();
  if (!value || value === '0') return null;
  const name = String(label || '').trim();
  if (!name) return null;
  return {
    id: `${param}-${value}`,
    label: name,
    url: `${baseUrl}/thread.php?${param}=${encodeURIComponent(value)}`
  };
}

// 解析 JSON 接口返回值，同时兼容 HTML/脚本包裹的旧格式。
function parseFavorites(raw, baseUrl) {
  if (!raw) return [];

  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch (_) {
    const match = /=\s*(\{[\s\S]*\})\s*;?\s*(?:<\/script>|$)/.exec(raw);
    if (match) {
      try {
        payload = JSON.parse(match[1]);
      } catch (_) {
        payload = null;
      }
    }
  }

  const tabs = [];
  const seen = new Set();
  const add = (tab) => {
    if (tab && !seen.has(tab.url)) {
      seen.add(tab.url);
      tabs.push(tab);
    }
  };

  if (payload && !payload.error) {
    const data = payload.data || payload;
    const group = data && data['0'] ? data['0'] : data;
    let entries = [];
    if (Array.isArray(group)) entries = group;
    else if (group && typeof group === 'object') entries = Object.values(group);
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const label = entry.name || entry.title || entry.forum_name;
      add(toTab(baseUrl, entry.fid, label, 'fid'));
      add(toTab(baseUrl, entry.stid, label, 'stid'));
    }
  }

  // 接口改版返回 HTML 时，直接从版面链接提取。
  if (!tabs.length && /<a\b/i.test(raw)) {
    try {
      const $ = cheerio.load(raw);
      $('a[href*="thread.php?fid="], a[href*="thread.php?stid="]').each((_index, node) => {
        const href = $(node).attr('href') || '';
        const match = /[?&](fid|stid)=([^&]+)/.exec(href);
        if (match) add(toTab(baseUrl, decodeURIComponent(match[2]), $(node).text(), match[1]));
      });
    } catch (_) {
      // HTML 解析失败时保持空列表
    }
  }

  return tabs;
}

function clearCache(id, hard) {
  if (id) {
    cache.delete(id);
    unauthorized.delete(id);
    // 只有登出才清磁盘快照，普通刷新留着兜底
    if (hard) tabStore.clear(id);
  } else {
    cache.clear();
    unauthorized.clear();
  }
}

// 已经取到过的收藏（启动时先用它，别让首屏等接口）。
function cachedTabs(id) {
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return hit.tabs.slice();
  return tabStore.load(id);
}

async function loadFavorites(adapter) {
  if (!adapter) return [];
  const hit = cache.get(adapter.id);
  if (hit && hit.expires > Date.now()) return hit.tabs.slice();

  let tabs = [];
  let denied = false;
  try {
    const raw = await fetchPage(adapter, favoritesUrl(adapter));
    tabs = parseFavorites(raw, adapter.baseUrl);
    // 解析不出收藏且接口说“未登录”：说明 Cookie 已失效，而不是账号没收藏。
    if (!tabs.length && UNAUTHORIZED_RE.test(raw)) denied = true;
  } catch (_) {
    // 网络失败时不改判登录状态，避免误把已登录当未登录
    tabs = [];
  }

  if (tabs.length) {
    tabStore.save(adapter.id, tabs);
  } else if (!denied) {
    // 接口挂了不是未登录：退回上次的收藏，标签栏不至于变空
    const fallback = tabStore.load(adapter.id);
    if (fallback.length) tabs = fallback;
  }

  if (denied) unauthorized.add(adapter.id);
  else unauthorized.delete(adapter.id);

  cache.set(adapter.id, { tabs, expires: Date.now() + CACHE_TTL });
  return tabs.slice();
}

module.exports = {
  favoritesUrl,
  parseFavorites,
  loadFavorites,
  cachedTabs,
  clearCache,
  isUnauthorized
};
