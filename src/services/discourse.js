'use strict';

// Discourse 论坛（linux.do 等）的 JSON API 解析器。
// 公开接口：/latest.json、/c/{id}/show.json、/t/{id}.json。
// 登录态由主进程 Cookie 注入，登录后即可读取需要权限的板块与正文。
const { sanitizeHtml } = require('./parser');

function asData(input) {
  if (input && typeof input === 'object') return input;
  try {
    return JSON.parse(String(input || '{}'));
  } catch (_) {
    throw new Error('论坛接口返回的数据格式异常');
  }
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function topicUrl(baseUrl, topic) {
  if (!topic) return '';
  const slug = topic.slug || 'topic';
  const id = topic.id;
  return `${baseUrl}/t/${slug}/${id}`;
}

function parseList(input, adapter, pageUrl) {
  const data = asData(input);
  const baseUrl = adapter.baseUrl || new URL(pageUrl).origin;
  const topicList = data.topic_list || {};
  const topics = Array.isArray(topicList.topics) ? topicList.topics : [];

  const items = topics
    .filter((topic) => topic && topic.id)
    .map((topic) => {
      const category = topic.category || {};
      // 列表接口只给 category_id，分类名从适配器声明里取
      const nodeName =
        category.name ||
        (adapter.nodeNames && adapter.nodeNames[topic.category_id]) ||
        '';
      const author = topic.last_poster_username ||
        (topic.poster && topic.poster.username) ||
        (Array.isArray(topic.posters) && topic.posters[0] && topic.posters[0].user &&
          topic.posters[0].user.username) || '';
      const replies = Math.max(0, Number(topic.posts_count || 0) - 1);
      return {
        title: topic.title || topic.fancy_title || '',
        url: topicUrl(baseUrl, topic),
        node: nodeName,
        author,
        time: formatTime(topic.last_posted_at || topic.created_at),
        replies,
        // Discourse 用 pinned 标记版内置顶、pinned_globally 标记全局公告，
        // 两者在列表里都排在普通主题之前，界面上一并显示成“置顶”。
        pinned: Boolean(topic.pinned || topic.pinned_globally),
        key: String(topic.id)
      };
    });

  const more = topicList.more_topics_url;
  let nextUrl = '';
  if (more) {
    try {
      nextUrl = new URL(more, baseUrl).href;
    } catch (_) {
      nextUrl = '';
    }
  }

  return { items, nextUrl, url: pageUrl };
}

// 一条帖子（楼层）→ 渲染层要的形状。主帖（post_number 1）不进 replies。
function postToReply(post, baseUrl) {
  return {
    author: post.username || '',
    time: formatTime(post.created_at),
    floor: String(post.post_number || ''),
    // 这一楼是在回哪一楼（Discourse 的楼中楼关系，扁平列表里唯一的层级线索）
    replyTo: post.reply_to_post_number ? String(post.reply_to_post_number) : '',
    content: sanitizeHtml(post.cooked || '', baseUrl)
  };
}

function totalReplies(data) {
  const posts = (data.post_stream && data.post_stream.posts) || [];
  const stream = (data.post_stream && data.post_stream.stream) || [];
  const fromCount = Number(data.posts_count);
  if (Number.isFinite(fromCount) && fromCount > 0) return Math.max(0, fromCount - 1);
  if (stream.length) return Math.max(0, stream.length - 1);
  return Math.max(0, posts.length - 1);
}

// 一个主题接口只带一页（默认 20 条）。post_stream.stream 是所有楼层的 id 顺序，
// 拿它和本页已加载的 posts 一比就知道后面还有没有、下一页是第几页。
// 下一页用官方分页参数 /t/{id}.json?page=N（实测 page=2 就是第 22 楼起）。
function morePostsUrl(data, adapter, pageUrl) {
  const topicId = data.id || '';
  if (!topicId) return '';
  const posts = (data.post_stream && data.post_stream.posts) || [];
  const stream = (data.post_stream && data.post_stream.stream) || [];
  if (!stream.length || !posts.length) return '';
  // 按「本页最后一楼在 stream 里的位置」判断还有没有下一页：
  // 不能用 stream.length 减本页条数，那样到了末页也永远算得出下一批。
  const lastId = Number(posts[posts.length - 1].id);
  const lastIndex = stream.findIndex((id) => Number(id) === lastId);
  if (lastIndex < 0 || lastIndex >= stream.length - 1) return '';
  const baseUrl = adapter.baseUrl || new URL(pageUrl).origin;
  let page = 1;
  try {
    page = Math.max(1, parseInt(new URL(pageUrl).searchParams.get('page') || '1', 10) || 1);
  } catch (_) {
    page = 1;
  }
  return `${baseUrl}/t/${topicId}.json?page=${page + 1}`;
}

function parseTopic(input, adapter, pageUrl) {
  const data = asData(input);
  const baseUrl = adapter.baseUrl || new URL(pageUrl).origin;
  const posts = (data.post_stream && data.post_stream.posts) || [];
  const first = posts.find((post) => Number(post.post_number) === 1) || posts[0] || {};
  const category = data.category || {};

  const topic = {
    title: data.title || data.fancy_title || '',
    node: category.name || '',
    author: first.username || '',
    time: formatTime(first.created_at),
    content: sanitizeHtml(first.cooked || '', baseUrl),
    url: pageUrl,
    replies: posts.filter((post) => Number(post.post_number) !== 1).map((post) => postToReply(post, baseUrl)),
    nextUrl: morePostsUrl(data, adapter, pageUrl),
    replyTotal: totalReplies(data)
  };

  return topic;
}

// 翻页追加：只回这一页的楼层和下一页地址，主帖不重复取
function parseMore(input, adapter, pageUrl) {
  const data = asData(input);
  const baseUrl = adapter.baseUrl || new URL(pageUrl).origin;
  const posts = (data.post_stream && data.post_stream.posts) || [];
  const replies = posts
    .filter((post) => Number(post.post_number) !== 1)
    .map((post) => postToReply(post, baseUrl));
  let page = 1;
  try {
    page = Math.max(1, parseInt(new URL(pageUrl).searchParams.get('page') || '1', 10) || 1);
  } catch (_) {
    page = 1;
  }
  return {
    replies,
    nextUrl: morePostsUrl(data, adapter, pageUrl),
    replyTotal: totalReplies(data),
    page
  };
}

// 列表 URL 与详情 URL 都转成 Discourse 的 .json 接口。
//   /t/slug/123    → /t/123.json
//   /latest        → /latest.json          （more_topics_url 也长这样）
//   /c/develop/4   → /c/develop/4.json
function toApiUrl(url, kind) {
  try {
    const parsed = new URL(url);
    const match = /^\/t\/[^/]+\/(\d+)\/?$/.exec(parsed.pathname) ||
      /^\/t\/(\d+)\/?$/.exec(parsed.pathname);
    if (match) {
      // 回复分页参数 page 要带到接口上（/t/123?page=2 → /t/123.json?page=2），
      // 其它参数丢掉，免得把追踪/位置参数带进接口。
      const page = parsed.searchParams.get('page');
      parsed.pathname = `/t/${match[1]}.json`;
      parsed.search = '';
      if (page) parsed.searchParams.set('page', page);
      return parsed.href;
    }

    // 列表页：Discourse 的 .json 接口与页面路径只差一个后缀，query 原样保留
    // （分页参数 page / no_definitions 都在 query 里）。
    const path = parsed.pathname;
    if (!/\.json$/i.test(path) && /^\/(?:latest|top|new|unread|hot|c\/|tag\/|categories)/i.test(path)) {
      parsed.pathname = path.replace(/\/$/, '') + '.json';
      return parsed.href;
    }
    return url;
  } catch (_) {
    return url;
  }
}

module.exports = { parseList, parseTopic, parseMore, toApiUrl };
