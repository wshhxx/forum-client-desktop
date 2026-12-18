'use strict';

// RSS 2.0 / Atom 订阅源解析：把任意 feed 当成一个“论坛”来浏览。
// 列表一行 = 一个条目；点进去 = 条目自带的内容（content:encoded / description）。
// 不额外抓原文页，避免再猜一遍各站正文结构；没有摘要的源会给出提示。
const cheerio = require('cheerio');
const { sanitizeHtml } = require('./parser');

function stripTags(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTime(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function resolveUrl(value, base) {
  const text = String(value || '').trim();
  if (!text) return '';
  try {
    return new URL(text, base || undefined).href;
  } catch (_) {
    return text;
  }
}

// XML 标签区分大小写、可能带命名空间前缀（dc:creator、content:encoded）。
// 不用 CSS 选择器（冒号要转义，容易踩坑），直接按节点名找子节点。
function childrenNamed($node, ...names) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return $node
    .children()
    .toArray()
    .filter((el) => {
      const tag = String(el.name || el.tagName || '').toLowerCase();
      return wanted.has(tag) || wanted.has(tag.split(':').pop());
    });
}

function firstChild($node, ...names) {
  const list = childrenNamed($node, ...names);
  return list.length ? list[0] : null;
}

function textOf($, node) {
  if (!node) return '';
  const $node = $(node);
  return String($node.text() || '').trim();
}

// 取节点的内部 HTML / 文本内容。cheerio 的 xmlMode 保留 <![CDATA[...]]> 外壳，
// 这里剥掉后还原成原始 HTML。
function innerOf($, node) {
  if (!node) return '';
  const $node = $(node);
  const kids = node.children || [];
  if (kids.length && kids.every((child) => child.type === 'cdata')) {
    // cheerio 的 CDATA 节点把内容放在自己的子文本节点里
    return kids
      .map((child) => {
        if (Array.isArray(child.children) && child.children.length) {
          return child.children.map((item) => item.data || '').join('');
        }
        return child.data || '';
      })
      .join('')
      .trim();
  }
  let html = $node.html();
  if (html === null || html === undefined) return '';
  html = String(html).trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(html);
  if (cdata) return cdata[1].trim();
  return html;
}

function isFeedDocument(text) {
  const head = String(text || '').slice(0, 1200);
  return /<(?:\?xml[^>]*>\s*)?(?:rss|feed|rdf:RDF)\b/i.test(head);
}

// 解析 feed 文档 → 条目数组（保留原始内容，详情页直接取用）
function readEntries(xml, baseUrl) {
  const $ = cheerio.load(String(xml || ''), { xmlMode: true });
  const root = $('*').first();
  const rootName = String(root.prop('name') || root[0] && root[0].name || '').toLowerCase();
  const isAtom = rootName === 'feed' || $('feed').length > 0;
  const nodes = isAtom ? $('entry').toArray() : $('item').toArray();

  const entries = nodes.map((node) => {
    const $node = $(node);
    const title = stripTags(textOf($, firstChild($node, 'title')));
    let url = '';
    if (isAtom) {
      const links = childrenNamed($node, 'link');
      const pick =
        links.find((el) => {
          const rel = String($(el).attr('rel') || 'alternate').toLowerCase();
          return rel === 'alternate' && Boolean($(el).attr('href'));
        }) ||
        links.find((el) => Boolean($(el).attr('href')));
      url = pick ? $(pick).attr('href') || '' : '';
      if (!url) url = textOf($, firstChild($node, 'id'));
    } else {
      url = textOf($, firstChild($node, 'link'));
      // RSS 2.0 的 <link> 偶尔是空的，退到 guid
      if (!url) url = textOf($, firstChild($node, 'guid'));
    }
    url = resolveUrl(url, baseUrl);

    const authorNode =
      firstChild($node, 'dc:creator', 'creator', 'author') || null;
    let author = '';
    if (authorNode) {
      // Atom 的 <author><name>..</name></author>
      const nameNode = firstChild($(authorNode), 'name');
      author = stripTags(nameNode ? textOf($, nameNode) : textOf($, authorNode));
    }

    const timeRaw =
      textOf($, firstChild($node, 'pubDate', 'published', 'updated', 'dc:date'));
    const time = formatTime(timeRaw);

    const contentNode = isAtom
      ? firstChild($node, 'content', 'summary')
      : firstChild($node, 'content:encoded', 'encoded', 'description');
    const content = innerOf($, contentNode);

    const guid = textOf($, firstChild($node, 'guid', 'id'));
    return { title, url, author, time, content, guid };
  });

  return entries.filter((entry) => entry.title || entry.url);
}

function parseFeed(xml, adapter, pageUrl) {
  const baseUrl = adapter.baseUrl || pageUrl;
  const entries = readEntries(xml, baseUrl);
  const items = entries.map((entry) => ({
    title: entry.title || entry.url,
    url: entry.url,
    node: '',
    author: entry.author,
    time: entry.time,
    // 订阅源没有回复数：给 null 让渲染层留空列，不显示 0
    replies: null,
    key: entry.url || entry.guid,
    pinned: false
  }));
  return { items, nextUrl: '', url: pageUrl };
}

function samePage(a, b) {
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    const norm = (u) => `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
    return norm(ua) === norm(ub);
  } catch (_) {
    return String(a || '').replace(/\/+$/, '') === String(b || '').replace(/\/+$/, '');
  }
}

function parseTopic(xml, adapter, pageUrl) {
  const baseUrl = adapter.baseUrl || pageUrl;
  const entries = readEntries(xml, baseUrl);
  const entry =
    entries.find((item) => samePage(item.url, pageUrl)) ||
    entries.find((item) => item.url && pageUrl && item.url.split('#')[0] === pageUrl.split('#')[0]) ||
    entries[0] ||
    null;
  if (!entry) {
    return { title: '', node: '', author: '', time: '', content: '', url: pageUrl, replies: [], nextUrl: '' };
  }
  let content = entry.content || '';
  if (content && !/<[a-z][\s\S]*>/i.test(content)) {
    // 纯文本摘要：保留换行
    content = content
      .split(/\n{2,}/)
      .map((part) => `<p>${part.replace(/\n/g, '<br>')}</p>`)
      .join('');
  }
  return {
    title: entry.title || '',
    node: adapter.name || '',
    author: entry.author || '',
    time: entry.time || '',
    content: sanitizeHtml(content, entry.url || pageUrl),
    url: pageUrl,
    replies: [],
    replyTotal: 0,
    nextUrl: ''
  };
}

module.exports = { parseFeed, parseTopic, readEntries, isFeedDocument };
