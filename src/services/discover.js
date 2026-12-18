'use strict';

// 自定义论坛探测：用户输入一个网址，自动判断它是什么类型的社区并生成适配器配置。
// 支持三类：
//   1. Discourse —— 抓 /site.json 识别，自动生成板块标签、nodeNames 与登录配置
//   2. Discuz!   —— 按 Discuz 7.x / X 两套页面结构生成声明式列表/详情/回复选择器
//   3. RSS/Atom  —— 任意订阅源（含 Discuz 自带 RSS、RSSHub 路由）当论坛浏览
// 探测失败时不动手写配置，提示用户改填 RSS 地址或站点暂不支持。
const cheerio = require('cheerio');
const undici = require('undici');
const { isFeedDocument, readEntries } = require('./feed');

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

const REQUEST_TIMEOUT = 12000;
// 各站用来当“导航入口”而不是版块名的文字
const NAV_LABELS = /^(?:首页|论坛|版块|板块|全部|更多|新帖|热帖|精华|站务|帮助|导航|登录|注册|搜索|排行榜|导读|淘帖|家园|快捷|应用|相册|群组)$/;

/* ------------------------------- 基础工具 ------------------------------- */

function normalizeInput(raw) {
  let text = String(raw || '').trim();
  if (!text) throw new Error('请输入论坛网址');
  if (!/^https?:\/\//i.test(text)) {
    if (/^\/\//.test(text)) text = `https:${text}`;
    else {
      const host = text.split('/')[0];
      text = `${/^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$|^\[::1\]/i.test(host) ? 'http' : 'https'}://${text}`;
    }
  }
  let url;
  try {
    url = new URL(text);
  } catch (_) {
    throw new Error('网址格式不正确');
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error('只支持 http / https 网址');
  return url.href;
}

function slugify(value) {
  const text = String(value || '')
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!text) {
    let hash = 5381;
    for (const ch of String(value || 'x')) hash = ((hash << 5) + hash + ch.charCodeAt(0)) >>> 0;
    return `site-${hash.toString(36)}`;
  }
  return text.slice(0, 28).replace(/-+$/g, '');
}

function makeId(host) {
  return `custom-${slugify(host)}`;
}

function hostLabel(host) {
  return String(host || '').replace(/^www\./, '');
}

function decodeBody(bytes, contentType) {
  const head = Buffer.from(bytes.slice(0, 4096)).toString('latin1');
  let charset = (/charset\s*=\s*["']?([\w-]+)/i.exec(contentType || '') || [])[1];
  if (!charset) charset = (/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head) || [])[1];
  if (!charset) charset = (/<\?xml[^>]+encoding\s*=\s*["']([\w-]+)["']/i.exec(head) || [])[1];
  if (!charset) charset = 'utf-8';
  if (/^gb(?:k|2312|18030)$/i.test(charset)) charset = 'gb18030';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch (_) {
    return Buffer.from(bytes).toString('utf8');
  }
}

async function fetchRaw(url, options = {}) {
  let response;
  try {
    response = await undici.fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': options.userAgent || CHROME_UA,
        Accept: options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      },
      signal: AbortSignal.timeout(options.timeout || REQUEST_TIMEOUT)
    });
  } catch (error) {
    const reason = error && error.name === 'TimeoutError' ? '请求超时' : '连不上这个网站';
    const wrapped = new Error(`${reason}，请确认网址可访问后重试`);
    wrapped.code = 'NETWORK';
    throw wrapped;
  }
  const contentType = response.headers.get('content-type') || '';
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = decodeBody(bytes, contentType);
  return {
    ok: response.ok,
    status: response.status,
    url: response.url || url,
    contentType,
    text
  };
}

function parsePageTitle(html) {
  try {
    const $ = cheerio.load(String(html || ''));
    const title = $('title').first().text().replace(/\s+/g, ' ').trim();
    return title;
  } catch (_) {
    return '';
  }
}

function metaContent($, selector) {
  return ($(selector).attr('content') || '').trim();
}

function siteNameFromHtml(html, host) {
  try {
    const $ = cheerio.load(String(html || ''));
    const og = metaContent($, 'meta[property="og:site_name"]') || metaContent($, 'meta[name="application-name"]');
    if (og && og.length <= 30) return og;
    const title = $('title').first().text().replace(/\s+/g, ' ').trim();
    if (title) {
      const parts = title.split(/\s*[-–—|_·]\s*/).filter(Boolean);
      const last = parts[parts.length - 1] || '';
      if (last && last.length <= 24 && !/powered by|discuz|forum|首页/i.test(last)) return last;
      const first = parts[0] || '';
      if (first && first.length <= 24 && !/powered by|discuz/i.test(first)) return first;
    }
  } catch (_) {
    // 忽略解析错误
  }
  return hostLabel(host);
}

function cleanDesc(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/* ------------------------------- Discourse ------------------------------- */

function buildDiscourseAdapter({ url, site }) {
  const u = new URL(url);
  const origin = u.origin;
  const host = u.hostname;
  const id = makeId(host);
  const data = site && typeof site === 'object' ? site : {};
  const categories = Array.isArray(data.categories) ? data.categories : [];

  const nodeNames = {};
  const catTabs = [];
  for (const cat of categories) {
    if (!cat || !cat.id || !cat.name) continue;
    nodeNames[String(cat.id)] = String(cat.name);
  }
  // 顶层分类优先，不够 6 个再补二级分类
  const ordered = categories
    .filter((cat) => cat && cat.id && cat.name)
    .slice()
    .sort((a, b) => Number(Boolean(a.parent_category_id)) - Number(Boolean(b.parent_category_id)));
  for (const cat of ordered) {
    if (catTabs.length >= 8) break;
    const slug = cat.slug || 'category';
    const link = `${origin}/c/${slug}/${cat.id}`;
    if (catTabs.some((tab) => tab.id === `c${cat.id}`)) continue;
    catTabs.push({ id: `c${cat.id}`, label: String(cat.name).slice(0, 12), url: link });
  }

  const tabs = [
    { id: 'latest', label: '最新', url: `${origin}/latest` },
    { id: 'hot', label: '热门', url: `${origin}/hot` },
    { id: 'top', label: '排行榜', url: `${origin}/top` },
    ...catTabs
  ];

  // 用户输入的分类页/列表页作为首页并排在最前
  const path = u.pathname.replace(/\/+$/, '');
  let homeUrl = `${origin}/latest`;
  if (/^\/(?:c\/|tag\/)/i.test(path)) {
    homeUrl = `${origin}${path}`;
    const label = cleanDesc(pageTitleLabel(data, path)) || '分类';
    // 用户一开始填的就是这个分类：把它挪到第一个板块，进站直接落在这里
    const existingIndex = tabs.findIndex((tab) => tab.url === homeUrl);
    if (existingIndex >= 0) {
      const [tab] = tabs.splice(existingIndex, 1);
      tabs.unshift(tab);
    } else {
      tabs.unshift({ id: 'start', label: label.slice(0, 12), url: homeUrl });
    }
  } else if (/^\/(?:latest|top|new|hot|unread)$/i.test(path)) {
    homeUrl = `${origin}${path}`;
  }

  const name = cleanDesc(data.title) || siteNameFromHtml('', host);
  return {
    ok: true,
    kind: 'discourse',
    kindLabel: 'Discourse',
    name,
    host: hostLabel(host),
    adapter: {
      enabled: true,
      id,
      name,
      color: '',
      desc: cleanDesc(data.description),
      logo: '',
      baseUrl: origin,
      homeUrl,
      topicPath: '/t/',
      hosts: [host],
      userAgent: CHROME_UA,
      format: 'discourse',
      tabs,
      nodeNames,
      auth: {
        enabled: true,
        loginUrl: `${origin}/login`,
        cookiePattern: '^_t$',
        cookieMinLength: 16,
        cookieReject: '',
        verify: {
          url: `${origin}/session/current.json`,
          loggedIn: '"username"',
          loggedOut: '^\\s*\\{\\s*\\}$',
          statusLoggedOut: true
        }
      },
      profile: null,
      partition: `persist:forum-${id}`
    }
  };
}

function pageTitleLabel(data, path) {
  // 分类页：从 categories 里找路径里的 id/slug 对应的分类名
  const categories = Array.isArray(data && data.categories) ? data.categories : [];
  const parts = String(path || '').split('/').filter(Boolean);
  const idPart = parts[parts.length - 1];
  const slugPart = parts[1] || '';
  const hit =
    categories.find((cat) => cat && String(cat.id) === idPart) ||
    categories.find((cat) => cat && cat.slug && cat.slug === slugPart);
  return hit ? hit.name : '';
}

function isDiscourseSiteJson(data) {
  if (!data || !Array.isArray(data.categories)) return false;
  return Boolean(
    data.archetypes ||
      data.default_archetype ||
      data.filters ||
      data.trust_levels ||
      data.periods ||
      data.topic_count ||
      data.user_fields
  );
}

async function tryDiscourse(url, html) {
  const u = new URL(url);
  const origin = u.origin;
  const htmlText = String(html || '');
  // 页面像 Discourse：生成器声明、Ember 挂载点、或原生 discourse 脚本
  const htmlLooks =
    /<meta[^>]+name=["']generator["'][^>]+content=["'][^"']*discourse/i.test(htmlText) ||
    /data-discourse-setup|class=["'][^"']*\bember-view\b/i.test(htmlText) ||
    /\/assets\/discourse-[a-z0-9]+\.js/i.test(htmlText);
  // 地址本身就是 Discourse 的典型路径（最新/分类/主题）：允许在没有页面特征时也试一下
  const pathLooks = /^\/(?:latest|top|hot|new|unread|c\/|tag\/|t\/)/i.test(u.pathname) || /\.json$/i.test(u.pathname);
  if (!htmlLooks && !pathLooks) return null;

  let site = null;

  // 1) /site.json：Discourse 的站点自描述，含 categories / title / description
  try {
    const res = await fetchRaw(`${origin}/site.json`, { accept: 'application/json', timeout: 8000 });
    if (res.ok) {
      const data = JSON.parse(res.text);
      if (data && Array.isArray(data.categories) && (htmlLooks || isDiscourseSiteJson(data))) site = data;
    }
  } catch (_) {
    // 忽略，走 page 特征判断
  }

  // 2) 没有 site.json 时，页面特征够像 Discourse 再试 /latest.json
  if (!site && htmlLooks) {
    try {
      const res = await fetchRaw(`${origin}/latest.json`, { accept: 'application/json', timeout: 8000 });
      if (res.ok) {
        const latest = JSON.parse(res.text);
        if (latest && latest.topic_list) site = { title: siteNameFromHtml(html, u.hostname), categories: [] };
      }
    } catch (_) {
      // 忽略
    }
  }

  // 3) 用户直接粘贴了 /latest.json 之类的接口地址
  if (!site && /^\s*\{/.test(htmlText)) {
    try {
      const data = JSON.parse(htmlText);
      if (data && data.topic_list && (data.post_stream || data.users)) {
        site = { title: siteNameFromHtml('', u.hostname), categories: [] };
      }
    } catch (_) {
      // 忽略
    }
  }

  if (!site) return null;
  const result = buildDiscourseAdapter({ url, site });
  if (!String(site.title || '').trim()) {
    result.name = siteNameFromHtml(html, u.hostname);
    result.adapter.name = result.name;
  }
  return result;
}

/* -------------------------------- Discuz! -------------------------------- */

function looksLikeDiscuz(html) {
  const text = String(html || '');
  if (/<meta[^>]+name=["']generator["'][^>]+content=["'][^"']*discuz/i.test(text)) return true;
  if (/Powered by\s*(?:<[^>]+>\s*)*Discuz/i.test(text)) return true;
  if (/[?&]mod=viewthread|[?&]mod=forumdisplay/i.test(text) && /discuz/i.test(text)) return true;
  const marker = /(?:forumdisplay\.php\?fid=|forum-\d+-\d+\.html|id=["']threadlist(?:tableid)?["']|id=["']postlist["'])/i.test(text);
  return marker && /discuz/i.test(text);
}

function isDiscuzX(html) {
  const text = String(html || '');
  if (/<meta[^>]+name=["']generator["'][^>]+content=["'][^"']*Discuz!?\s*X/i.test(text)) return true;
  if (/id=["']threadlisttableid["']/.test(text)) return true;
  if (/thread-\d+-\d+-\d+\.html|forum-\d+-\d+\.html/.test(text)) return true;
  return false;
}

// 从最终 URL 反推 Discuz 根目录（/forum/forumdisplay.php → /forum）
function baseDirOf(url) {
  const u = new URL(url);
  let pathname = u.pathname;
  let dir;
  if (!pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(pathname)) {
    // 形如 /forum 的目录入口
    dir = pathname;
  } else {
    dir = pathname.replace(/[^/]*$/, '');
  }
  dir = dir.replace(/\/+$/, '');
  return `${u.origin}${dir}`;
}

function isBoardUrl(url, isX) {
  const u = new URL(url);
  if (isX) return /forum-\d+-\d+\.html/i.test(u.pathname) || /[?&]mod=forumdisplay/i.test(url);
  return /forumdisplay\.php/i.test(u.pathname) || /[?&]mod=forumdisplay/i.test(url);
}

function isThreadUrl(url) {
  return /viewthread\.php|mod=viewthread|thread-\d+-\d+-\d+\.html/i.test(url);
}

function stripSid(url) {
  try {
    const u = new URL(url);
    if (u.searchParams.has('sid')) {
      u.searchParams.delete('sid');
      return u.href;
    }
  } catch (_) {
    // 忽略
  }
  return url;
}

function boardIdOf(url, isX) {
  const u = new URL(url);
  if (isX) {
    const m = /forum-(\d+)-/i.exec(u.pathname);
    return m ? m[1] : u.searchParams.get('fid') || '';
  }
  if (/forumdisplay\.php/i.test(u.pathname) || /mod=forumdisplay/i.test(url)) {
    return u.searchParams.get('fid') || '';
  }
  return '';
}

function collectDiscuzTabs($, url, isX) {
  const seen = new Map();
  const anchors = isX
    ? $('a[href*="forum-"], a[href*="mod=forumdisplay"]').toArray()
    : $('a[href*="forumdisplay.php?fid="]').toArray();

  for (const a of anchors) {
    const rawHref = $(a).attr('href') || '';
    const label = $(a).text().replace(/\s+/g, ' ').trim();
    if (!label || label.length > 14 || NAV_LABELS.test(label)) continue;
    let parsed;
    try {
      parsed = new URL(rawHref, url);
    } catch (_) {
      continue;
    }
    // 分页、筛选、排序链接也长着 forumdisplay.php?fid=N，不能当成版块
    const sp = parsed.searchParams;
    if (sp.has('page') || sp.has('filter') || sp.has('orderby') || sp.has('typeid') || sp.has('action')) continue;

    let key = '';
    if (isX) {
      const m = /\/forum-(\d+)-1\.html|\/forum-(\d+)-/.exec(parsed.pathname);
      if (m) {
        key = m[1] || m[2];
        parsed.pathname = parsed.pathname.replace(/-(\d+)\.html$/, '-1.html');
      } else {
        const fid = sp.get('fid');
        if (!fid || !/[?&]mod=forumdisplay/i.test(parsed.search)) continue;
        key = fid;
      }
    } else {
      if (!/forumdisplay\.php$/i.test(parsed.pathname)) continue;
      const fid = sp.get('fid');
      if (!fid) continue;
      key = fid;
    }
    // sid 每次会话都变，存进适配器以后会过期，统一去掉
    sp.delete('sid');
    // 同一版块的筛选链接（例如 fid=7&filter=type）不带筛选参数就指向版块本身
    const clean = new URL(parsed.href);
    if (seen.has(key)) continue;
    seen.set(key, { id: `f${key}`, label, url: clean.href });
  }
  return Array.from(seen.values());
}

function buildDiscuzAdapter({ html, url }) {
  const text = String(html || '');
  const isX = isDiscuzX(text);
  const base = baseDirOf(url);
  const host = new URL(url).hostname;
  const id = makeId(host);
  const $ = cheerio.load(text);

  const titleText = $('title').first().text().replace(/\s+/g, ' ').trim();
  const tabs = collectDiscuzTabs($, url, isX).slice(0, 10);

  // 用户输入的是版块页：把它作为第一个板块（标签名优先取版块名）
  if (isBoardUrl(url, isX)) {
    const fid = boardIdOf(url, isX) || '';
    const boardId = `f${fid || 'board'}`;
    let label = '';
    let fromCrumbs = false;
    try {
      const crumbs = $('#pt .z a, #pt a, .breadcrumb a, .xs1 a, #pt .x a')
        .toArray()
        .map((el) => $(el).text().replace(/\s+/g, ' ').trim())
        .filter((t) => t && t.length <= 14 && !NAV_LABELS.test(t));
      if (crumbs.length) {
        label = crumbs[crumbs.length - 1];
        fromCrumbs = true;
      }
    } catch (_) {
      // 忽略
    }
    if (!label && titleText) {
      // 标题通常长这样：「Geek Talks · 奇客怪谈 -  4D4Y」「奇客怪谈 - Powered by Discuz!」
      const first = titleText.split(/\s+[-–—]\s+/)[0] || titleText;
      const trimmed = first.trim();
      if (trimmed && trimmed.length <= 24 && !/powered by|discuz|首页/i.test(trimmed)) label = trimmed;
    }
    if (!label) label = '当前版块';
    const idx = tabs.findIndex((tab) => tab.id === boardId);
    if (idx >= 0) {
      // 面包屑/标题给的版块名比列表里抓到的可靠；列表里的纯数字是分页链接误入，也一并覆盖
      if (fromCrumbs || !tabs[idx].label || /^\d+$/.test(tabs[idx].label)) tabs[idx].label = label;
      tabs[idx].url = stripSid(url);
      tabs.unshift(tabs.splice(idx, 1)[0]);
    } else {
      tabs.unshift({ id: boardId, label, url: stripSid(url) });
    }
  }

  // 登录地址：从页面链接里找，找不到按版型给默认值
  let loginUrl = '';
  try {
    const link = $('a[href*="action=login"], a[href*="mod=logging"]').first().attr('href');
    if (link) loginUrl = new URL(link, url).href;
  } catch (_) {
    // 忽略
  }
  if (!loginUrl) {
    loginUrl = isX ? `${base}/member.php?mod=logging&action=login` : `${base}/logging.php?action=login`;
  }
  // Discuz 7 的登录链接常带当前会话的 sid，存下来不久就失效；去掉更稳
  try {
    const lu = new URL(loginUrl);
    if (lu.searchParams.has('sid')) {
      lu.searchParams.delete('sid');
      loginUrl = lu.href;
    }
  } catch (_) {
    // 忽略
  }

  const name = siteNameFromHtml(text, host);
  const firstTab = tabs[0] ? tabs[0].url : '';
  const homeUrl = firstTab || (isThreadUrl(url) ? `${base}/${isX ? 'forum.php' : 'index.php'}` : url);
  const verifyUrl = firstTab || (isThreadUrl(url) ? `${base}/${isX ? 'forum.php' : 'index.php'}` : url);

  const listNext = isX
    ? { selector: '.pages a.next, .pg a.next, a.nxt', pick: 'href', resolve: true, pager: '.pages, .pg' }
    : { selector: '.pages a.next, a.nxt', pick: 'href', resolve: true, pager: '.pages', pageParam: 'page', pageSize: 49 };

  const adapter = {
    enabled: true,
    id,
    name,
    color: '',
    desc: '',
    logo: '',
    baseUrl: base,
    homeUrl,
    topicPath: isX ? 'thread-' : 'viewthread',
    hosts: [host],
    userAgent: CHROME_UA,
    tabs,
    list: {
      itemSelector:
        '#threadlist tbody[id^="normalthread_"], #threadlist tbody[id^="stickthread_"], #threadlisttableid tbody[id^="normalthread_"], #threadlisttableid tbody[id^="stickthread_"]',
      fields: {
        // 只用精确的标题链接：Discuz 7 是 span#thread_N 里的 a，X 版是 a.xst（或 th a[href*=thread-]）；
        // 不能用 th.subject a 兜底，否则「[分类]」的筛选链接排在前面会被当成标题
        title: {
          selector: 'th.subject span[id^="thread_"] a, th.subject a.xst, th.subject a[href*="viewthread"], a.xst, th a[href*="thread-"]',
          pick: 'text'
        },
        url: {
          selector: 'th.subject span[id^="thread_"] a, th.subject a.xst, th.subject a[href*="viewthread"], a.xst, th a[href*="thread-"]',
          pick: 'href',
          resolve: true
        },
        node: { selector: 'th.subject em a, td.by em a', pick: 'text' },
        author: { selector: 'td.author cite a, td.by cite a, .by cite a', pick: 'text' },
        time: { selector: 'td.author em, td.by em', pick: 'text' },
        replies: { selector: 'td.nums strong, td.num strong, td.num a', pick: 'text' }
      },
      next: listNext
    },
    topic: {
      title: { selector: 'h1, #thread_subject', pick: 'text' },
      node: { selector: '.breadcrumb a, #pt .z a', pick: 'text' },
      author: { selector: 'a.posterlink, .postauthor .postinfo a, .pi .authi a', pick: 'text' },
      time: { selector: 'em[id^="authorposton"], .pi .authi em', pick: 'text' },
      content: { selector: '.postmessage, td.t_f', pick: 'html' },
      replyItem: '#postlist table[id^="pid"], #postlist div[id^="post_"]',
      replySkip: 1,
      replyFields: {
        author: { selector: 'a.posterlink, .postauthor .postinfo a, .pi .authi a', pick: 'text' },
        time: { selector: 'em[id^="authorposton"], .pi .authi em', pick: 'text' },
        floor: { selector: 'td.postcontent .postinfo strong a, .pi strong a', pick: 'text' },
        content: { selector: '.postmessage, td.t_f', pick: 'html' }
      },
      next: { selector: '.pages a.next, a.nxt', pick: 'href', resolve: true, pager: '.pages, .pg' }
    },
    auth: {
      enabled: true,
      loginUrl,
      cookiePattern: '^cUserAuth$|^cKholder$|^cdb_auth$|(?:^|_)(?:auth|saltkey)$',
      cookieReject: '^(?:guest|\\s*)$',
      verify: {
        url: verifyUrl,
        loggedIn: 'action=logout',
        loggedOut: 'action=login'
      }
    },
    profile: null,
    partition: `persist:forum-${id}`
  };
  return { ok: true, kind: 'discuz', kindLabel: 'Discuz!', name, host: hostLabel(host), adapter };
}

/* --------------------------------- RSS ---------------------------------- */

function findAlternateFeed(html, url) {
  try {
    const $ = cheerio.load(String(html || ''));
    const links = $('link[rel~="alternate"]').toArray();
    for (const el of links) {
      const type = ($(el).attr('type') || '').toLowerCase();
      const href = $(el).attr('href') || '';
      if (!href) continue;
      if (/rss|atom|xml/.test(type) || /\.(?:rss|xml|atom)(?:$|[?#])/i.test(href) || /\/feed\/?$/i.test(href)) {
        try {
          return new URL(href, url).href;
        } catch (_) {
          // 继续找下一个
        }
      }
    }
  } catch (_) {
    // 忽略
  }
  return '';
}

function feedMeta(xml) {
  try {
    const $ = cheerio.load(String(xml || ''), { xmlMode: true });
    const channel = $('channel').first();
    const title = (channel.length ? channel.find('title').first().text() : $('feed > title').first().text()) || '';
    const desc =
      (channel.length ? channel.find('description').first().text() : $('feed > subtitle').first().text()) || '';
    return { title: title.replace(/\s+/g, ' ').trim(), desc: desc.replace(/\s+/g, ' ').trim() };
  } catch (_) {
    return { title: '', desc: '' };
  }
}

function buildFeedAdapter({ feedUrl, feedXml, pageTitle, inputUrl }) {
  const u = new URL(feedUrl);
  const host = u.hostname;
  const id = makeId(host);
  const meta = feedMeta(feedXml);
  const name = (meta.title || pageTitle || hostLabel(host)).slice(0, 28);
  return {
    ok: true,
    kind: 'feed',
    kindLabel: 'RSS / Atom',
    name,
    host: hostLabel(host),
    adapter: {
      enabled: true,
      id,
      name,
      color: '',
      desc: cleanDesc(meta.desc),
      logo: '',
      baseUrl: u.origin,
      homeUrl: feedUrl,
      topicPath: '',
      hosts: [host],
      userAgent: CHROME_UA,
      format: 'feed',
      tabs: [{ id: 'all', label: '全部', url: feedUrl }],
      auth: { enabled: false },
      partition: `persist:forum-${id}`
    }
  };
}

/* ------------------------------- 单个 feed 地址 ------------------------------ */

async function discoverFeed(feedUrl, pageTitle = '') {
  const res = await fetchRaw(feedUrl, {
    userAgent: CHROME_UA,
    accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml,*/*;q=0.8'
  });
  if (!res.ok) throw new Error(`订阅源请求失败（HTTP ${res.status}）`);
  if (!isFeedDocument(res.text) && !readEntries(res.text, res.url).length) {
    throw new Error('这个地址不是有效的 RSS / Atom 订阅源');
  }
  return buildFeedAdapter({ feedUrl: res.url, feedXml: res.text, pageTitle });
}

/* -------------------------------- 入口 -------------------------------- */

async function discover(rawInput) {
  const input = normalizeInput(rawInput);
  let page;
  try {
    page = await fetchRaw(input);
  } catch (error) {
    if (error && error.code === 'NETWORK' && /^https:\/\//i.test(input)) {
      // 少数老站只开了 http：https 连不上时退回 http 再试一次
      try {
        page = await fetchRaw(input.replace(/^https:/i, 'http:'));
      } catch (_) {
        throw error;
      }
    } else {
      throw error;
    }
  }

  if (!page.ok) {
    const error = new Error(`网站返回 HTTP ${page.status}，无法读取页面`);
    error.status = page.status;
    throw error;
  }

  const finalUrl = page.url;
  const html = page.text;

  // 1) 输入本身就是订阅源
  if (isFeedDocument(html) || /(?:rss|atom|xml)/i.test(page.contentType)) {
    if (isFeedDocument(html)) {
      return buildFeedAdapter({ feedUrl: finalUrl, feedXml: html, pageTitle: parsePageTitle(html) });
    }
  }

  // 2) Discourse
  const discourse = await tryDiscourse(finalUrl, html);
  if (discourse) return discourse;

  // 3) Discuz!
  if (looksLikeDiscuz(html)) return buildDiscuzAdapter({ html, url: finalUrl });

  // 4) 网页里声明了 RSS / Atom
  const alt = findAlternateFeed(html, finalUrl);
  if (alt) {
    try {
      return await discoverFeed(alt, siteNameFromHtml(html, new URL(finalUrl).hostname));
    } catch (_) {
      // RSS 拉不下来就继续报无法识别
    }
  }

  // 5) 用户给的是 HTML 页面，但可能是 feed 的包装地址（比如 RSSHub 首页填错）；不再猜
  const error = new Error(
    '没能识别这个网站。目前支持自动识别 Discourse、Discuz!（含 Discuz! X）以及 RSS / Atom 订阅源；其他论坛可以填它的 RSS 地址（Discuz 论坛常见 forum.php?mod=rss）或 RSSHub 路由。'
  );
  error.code = 'UNSUPPORTED';
  throw error;
}

module.exports = {
  discover,
  normalizeInput,
  makeId,
  slugify,
  decodeBody,
  isFeedDocument,
  // 以下纯函数供单测
  looksLikeDiscuz,
  isDiscuzX,
  buildDiscuzAdapter,
  buildDiscourseAdapter,
  buildFeedAdapter,
  findAlternateFeed,
  siteNameFromHtml,
  fetchRaw
};
