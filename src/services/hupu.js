'use strict';

// 虎扑「我的关注」读取。
// 关注列表有三个来源，按可靠性从前往后尝试：
//   1) GET /api/v2/topics/follow —— 需要登录，未登录直接 401，最省流量；
//   2) 首页 HTML 里服务端渲染的「我的关注」区块，接口结构变化时的兜底；
//   3) 隐藏浏览器窗口渲染首页后取 DOM，上面两者都拿不到时兜底。
// 取到的板块就是顶部的标签栏，第一个板块作为首页。
const cheerio = require('cheerio');
const { fetchPage } = require('./fetcher');
const tabStore = require('./tab-store');

const HOME_URL = 'https://bbs.hupu.com/';
const FOLLOW_API = 'https://bbs.hupu.com/api/v2/topics/follow';
const CACHE_TTL = 5 * 60 * 1000;

const cache = new Map();
// 关注接口明确说未登录时记下来，供上层纠正登录标记（与 NGA 收藏一致）。
const unauthorized = new Set();

function isUnauthorized(id) {
  return unauthorized.has(id);
}

function boardUrl(href) {
  try {
    const url = new URL(href, HOME_URL);
    if (url.hostname !== 'bbs.hupu.com') return '';
    if (!url.pathname || url.pathname === '/') return '';
    return `${url.origin}${url.pathname}`;
  } catch (_) {
    return '';
  }
}

function tabFrom(label, href) {
  const url = boardUrl(href);
  const name = String(label || '').replace(/\s+/g, ' ').trim();
  if (!url || !name) return null;
  if (/^登录$|^注册$|登录后的世界/.test(name)) return null;
  return { id: `hupu-${url.replace('https://bbs.hupu.com/', '')}`, label: name, url };
}

// 接口返回的字段名和嵌套层级都不固定，这里递归找“有名字又有地址”的对象。
// 旧实现按 data.list 取，站点换一层包装就整段取不到。
function parseFollowApi(raw) {
  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch (_) {
    return [];
  }

  const tabs = [];
  const seen = new Set();

  const visit = (node, depth) => {
    if (!node || depth > 8) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;

    const href = node.url || node.href || node.link || node.topicUrl || node.boardUrl || node.path;
    const label =
      node.name || node.title || node.topicName || node.boardName || node.label || node.shortName;
    if (typeof href === 'string' && typeof label === 'string') {
      const tab = tabFrom(label, href);
      if (tab && !seen.has(tab.url)) {
        seen.add(tab.url);
        tabs.push(tab);
      }
    }

    for (const key of Object.keys(node)) {
      const value = node[key];
      if (value && typeof value === 'object') visit(value, depth + 1);
    }
  };

  visit(payload, 0);
  return tabs;
}

// 「我的关注」的列表 <ul> 与标题 <div class="hu-pc-navigation-type"> 是兄弟节点，
// 不是子节点：
//   <div class="hu-pc-navigation-type">收起 我的关注</div>
//   <ul><li class="hu-pc-navigation-my-focus-item">
//         <a href="/cavaliers"><div class="title">骑士专区</div><div class="hot">3.8w</div></a>
//       </li></ul>
// 旧实现用 find('ul') 在标题内部找，永远为空，于是登录后仍停留在默认板块。
// 未登录时同一位置是一条没有 href 的「登录后的世界更精彩」，会被自动跳过。
function focusList($, block) {
  const inside = $(block).find('ul').first();
  if (inside.length) return inside;

  let sibling = $(block).next();
  let guard = 0;
  while (sibling.length && guard < 8) {
    if (sibling.hasClass && sibling.hasClass('hu-pc-navigation-type')) break;
    const ul = sibling.is('ul') ? sibling : sibling.find('ul').first();
    if (ul.length) return ul;
    sibling = sibling.next();
    guard += 1;
  }
  return $();
}

function parseFollows(html) {
  const $ = cheerio.load(html);
  const tabs = [];
  const seen = new Set();

  $('.hu-pc-navigation-type').each((_index, block) => {
    const head = $(block).clone();
    head.find('ul').remove();
    const title = head.text().replace(/收起|展开/g, '').trim();
    if (!/我的关注/.test(title)) return;

    const list = focusList($, block);
    if (!list.length) return;

    list.find('li').each((_i, li) => {
      const node = $(li);
      const link = node.find('a[href]').first();
      if (!link.length) return;

      let name = node.find('[class*="title"]').first().text().trim();
      if (!name) {
        // 没有 title 节点时从整段文字里去掉热度数字
        const hot = node.find('[class*="hot"]').first().text().trim();
        name = link.text().replace(hot, '').replace(/\s+/g, ' ').trim();
      }

      const tab = tabFrom(name, link.attr('href'));
      if (tab && !seen.has(tab.url)) {
        seen.add(tab.url);
        tabs.push(tab);
      }
    });
  });

  return tabs;
}

// 站点在页面里内嵌了首屏数据：
//   window.$$data = {"env":"prod","isLogin":true,"pageData":{"isLogin":true,
//     "follow":[{"topicId":"2","name":"步行街主干道","url":"/topic-daily","countText":"190.1w"}, ...]}}
// follow 就是「我的关注」，带名字和地址，比解析 DOM 更稳，优先用它。
function readInlineData(html) {
  const start = String(html || '').indexOf('window.$$data');
  if (start < 0) return null;
  const brace = html.indexOf('{', start);
  if (brace < 0) return null;

  let depth = 0;
  let inString = false;
  let quote = '';
  let escaped = false;
  for (let i = brace; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(brace, i + 1));
        } catch (_) {
          return null;
        }
      }
    }
  }
  return null;
}

// 从内嵌数据取关注列表；取不到返回空数组（调用方继续用 DOM 兜底）。
function parseFollowPageData(html) {
  const data = readInlineData(html);
  const page = data && data.pageData;
  if (!page) return [];

  const entries = Array.isArray(page.follow) ? page.follow : [];
  const tabs = [];
  const seen = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const tab = tabFrom(entry.name || entry.topicName, entry.url || entry.href);
    if (tab && !seen.has(tab.url)) {
      seen.add(tab.url);
      tabs.push(tab);
    }
  }
  return tabs;
}

// 页面内嵌数据里的登录标记（isLogin 比 Cookie 名可靠）。
function inlineLoginState(html) {
  const data = readInlineData(html);
  if (!data) return null;
  if (data.isLogin === true) return true;
  if (data.pageData && data.pageData.isLogin === true) return true;
  if (data.isLogin === false || (data.pageData && data.pageData.isLogin === false)) return false;
  return null;
}

// 首页导航里的「我的关注」是否已是登录后的真实列表（而不是登录提示）。
const RENDER_READY_JS = `(() => {
  const heads = Array.prototype.slice.call(document.querySelectorAll('.hu-pc-navigation-type'));
  const focus = heads.filter(function (el) { return /我的关注/.test(el.textContent || ''); })[0];
  if (!focus) return false;
  let list = focus.querySelector('ul');
  if (!list) {
    let sib = focus.nextElementSibling;
    let guard = 0;
    while (sib && guard < 8) {
      if (sib.classList && sib.classList.contains('hu-pc-navigation-type')) break;
      if (sib.tagName === 'UL') { list = sib; break; }
      sib = sib.nextElementSibling;
      guard += 1;
    }
  }
  return Boolean(list && list.querySelector('li a[href]'));
})()`;

// 用隐藏窗口加载首页：真实登录态 + 站点自己的 JS 渲染，拿到的就是页面上那份列表。
async function renderedFollows(adapter) {
  let browserRender;
  try {
    browserRender = require('./browser-render');
  } catch (_) {
    return [];
  }
  try {
    const html = await browserRender.renderPage(adapter, HOME_URL, {
      readyJS: RENDER_READY_JS,
      timeout: 12000,
      tolerateTimeout: true
    });
    const inline = parseFollowPageData(html);
    return inline.length ? inline : parseFollows(html);
  } catch (_) {
    return [];
  }
}

function clearCache(id, hard) {
  if (id) {
    cache.delete(id);
    unauthorized.delete(id);
    // 只有登出/换账号才清磁盘快照，普通刷新留着兜底
    if (hard) tabStore.clear(id);
  } else {
    cache.clear();
    unauthorized.clear();
  }
}

// 已经取到过的关注列表（供启动时先行使用，避免等网络）。
// 内存没有就退回磁盘快照：今天的接口挂了也还能看到自己的板块。
function cachedTabs(id) {
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return hit.tabs.slice();
  return tabStore.load(id);
}

// 单步预算。虎扑的接口偶尔会挂住，不能让它把启动或登录刷新一起拖死。
function within(promise, ms) {
  let timer;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

async function loadFollows(adapter) {
  if (!adapter) return [];
  const hit = cache.get(adapter.id);
  if (hit && hit.expires > Date.now()) return hit.tabs.slice();

  let tabs = [];
  let denied = false;

  const api = await within(
    fetchPage(adapter, FOLLOW_API, { referer: HOME_URL, xhr: true })
      .then(parseFollowApi)
      .catch((error) => {
        // 401/403 明确表示未登录；网络错误不改变登录标记
        if (error && (error.status === 401 || error.status === 403)) denied = true;
        return null;
      }),
    4000
  );
  if (Array.isArray(api)) tabs = api;

  // 接口能连通但结构不认识时，先看页面内嵌数据，再解析渲染出的导航 DOM
  if (!tabs.length) {
    const html = await within(
      fetchPage(adapter, HOME_URL).catch(() => ''),
      6000
    );
    if (html) {
      const inline = parseFollowPageData(html);
      tabs = inline.length ? inline : parseFollows(html);
    }
  }

  // 前两步都没拿到（关注只存在于浏览器渲染后的页面）时，用隐藏窗口渲染首页取 DOM
  if (!tabs.length) {
    const rendered = await within(renderedFollows(adapter), 12000);
    if (Array.isArray(rendered)) tabs = rendered;
  }

  if (tabs.length) {
    denied = false;
    // 成功的关注列表留一份到磁盘：下次开机接口不通时也能直接显示
    tabStore.save(adapter.id, tabs);
  } else if (!denied) {
    // 网络失败 / 结构变化，不是未登录：退回上次的快照，别把标签栏清空
    const fallback = tabStore.load(adapter.id);
    if (fallback.length) tabs = fallback;
  }
  if (denied) unauthorized.add(adapter.id);
  else unauthorized.delete(adapter.id);

  cache.set(adapter.id, { tabs, expires: Date.now() + CACHE_TTL });
  return tabs.slice();
}

module.exports = {
  HOME_URL,
  FOLLOW_API,
  parseFollowApi,
  parseFollows,
  parseFollowPageData,
  inlineLoginState,
  loadFollows,
  clearCache,
  cachedTabs,
  isUnauthorized
};
