'use strict';

// 知乎数据源。和别的站最大的不同：内容都不在网页 HTML 里。
//
//   1) 热榜 / 推荐：网页是前端渲染的（/hot 的 HTML 里没有榜单），但站内 app 接口
//      api.zhihu.com 不需要签名，直接返回 JSON，比渲染页面又快又稳。
//   2) 日报是独立站点（daily.zhihu.com），有自己的接口，正文是现成的 HTML。
//   3) 问题页第一次请求会返回 403 + 一段 zse-ck 脚本，补上 Cookie 之后才放行，
//      只能在隐藏窗口里跑一遍 JS 再取 DOM；未登录时只放出 3 条回答，登录后
//      同一页会多放出几屏——所以渲染时顺手往下滚几次。
//
// 知乎的 class 是「语义类名 + 随机哈希」混合：.QuestionHeader-title / .List-item /
// .RichText / .AuthorInfo-name 这类语义名多年稳定，随机哈希（css-xxxx）一概不用。
const cheerio = require('cheerio');
const { fetchPage } = require('./fetcher');
const { sanitizeHtml } = require('./parser');

const HOT_API = 'https://api.zhihu.com/topstory/hot-lists/total?limit=30&desktop=true';
const FEED_API = 'https://api.zhihu.com/topstory/recommend';
const DAILY_API = 'https://news-at.zhihu.com/api/4/news';
const DAILY_HOME = 'https://daily.zhihu.com/';
const RECOMMEND_HOME = 'https://www.zhihu.com/recommend';
// 不带这几个头，api.zhihu.com 会回「请求参数异常，请升级客户端后重试」
const API_HEADERS = {
  Accept: 'application/json',
  'x-api-version': '3.0.91',
  'x-app-version': '10.50.0'
};

function clean(text) {
  return String(text == null ? '' : text)
    // 知乎在用户名和按钮文字里塞了零宽字符，不去掉会渲染成「​赞同 1683」
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

// 推荐流里的摘要带 <a> / <em>，进列表前先拍平成纯文字
function stripTags(value) {
  const text = String(value == null ? '' : value);
  if (!text) return '';
  if (!/[<&]/.test(text)) return clean(text);
  return clean(cheerio.load(text, null, false).text());
}

function questionId(url) {
  const match = /\/question\/(\d{5,})/.exec(String(url || ''));
  return match ? match[1] : '';
}

function hostOf(url) {
  try {
    return new URL(String(url || '')).hostname;
  } catch (_) {
    return '';
  }
}

// 秒级时间戳 → 2026-11-30（列表里再交给渲染层缩成 11-30）
function stampToDate(seconds) {
  const value = Number(seconds);
  if (!value) return '';
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/* --------------------------------------------------------------------------
   页面类型：同一份服务里要认三种列表（热榜 / 推荐 / 日报）和两种详情
   （问题、日报故事）。靠 URL 分辨，坐标都写在适配器的 tabs 上。
   -------------------------------------------------------------------------- */
function isDailyStory(url) {
  return /^https?:\/\/daily\.zhihu\.com\/story\/\d+/.test(String(url || ''));
}

function isDailyList(url) {
  return hostOf(url) === 'daily.zhihu.com' && !isDailyStory(url);
}

function isRecommend(url) {
  const text = String(url || '');
  return /zhihu\.com\/recommend\b/.test(text) || /\/topstory\/recommend\b/.test(text);
}

/* --------------------------------------------------------------------------
   热榜
   -------------------------------------------------------------------------- */
function hotItems(json) {
  const rows = json && Array.isArray(json.data) ? json.data : [];
  return rows
    .map((entry, index) => {
      const target = (entry && entry.target) || {};
      const url = String((target.link && target.link.url) || '');
      // 榜单里偶尔混进广告位 / 视频 / 专栏，只留能按「问题」打开的
      if (!questionId(url)) return null;
      const title = clean(target.title_area && target.title_area.text);
      if (!title) return null;

      const rank = Number(entry.seq_num) || index + 1;
      const heat = clean(target.metrics_area && target.metrics_area.text);
      const answers = Number(entry.feed_specific && entry.feed_specific.answer_count) || 0;
      return {
        key: url,
        title,
        url,
        // 列表行左侧的字母位要有东西可显示，不然整列都是圆点
        node: '热榜',
        author: '',
        time: '',
        // 名次和热度都是「为什么会有人在看」的线索，放小字里；右边数字给回答数
        lights: [`#${rank}`, heat].filter(Boolean).join(' · '),
        replies: answers,
        excerpt: clean(target.excerpt_area && target.excerpt_area.text).slice(0, 140),
        avatar: String((target.image_area && target.image_area.url) || ''),
        pinned: false
      };
    })
    .filter(Boolean);
}

async function fetchHot(adapter, pageUrl) {
  // 不要带 Referer：Chromium 网络栈会把「跨站 Referer + 站内接口」这次请求
  // 直接判成 ERR_BLOCKED_BY_CLIENT，接口本身并不需要来源。
  const raw = await fetchPage(adapter, HOT_API, { headers: API_HEADERS });
  let json;
  try {
    json = JSON.parse(raw);
  } catch (_) {
    throw new Error('知乎热榜返回的内容看不懂（接口可能改版了）');
  }
  const items = hotItems(json);
  if (!items.length) throw new Error('知乎热榜暂时没有返回内容');
  // 热榜是一整张榜（30 条封顶，paging.is_end 恒为 true），站方没有分页
  return { items, nextUrl: '', url: pageUrl || adapter.homeUrl };
}

/* --------------------------------------------------------------------------
   推荐
   一次 6 条，翻页靠 paging.next 里的 after_id + session_token。
   接口地址带着这一串参数很难看，界面上换成
   https://www.zhihu.com/recommend?after=11&page=3&session=xxx 这种干净地址。
   -------------------------------------------------------------------------- */
function targetWebUrl(target) {
  const type = String((target && target.type) || '');
  const id = (target && target.id) || '';
  if (!id) return '';
  if (type === 'answer') {
    const qid = target.question && target.question.id;
    return qid ? `https://www.zhihu.com/question/${qid}/answer/${id}` : '';
  }
  if (type === 'article') return `https://zhuanlan.zhihu.com/p/${id}`;
  if (type === 'zvideo') return `https://www.zhihu.com/zvideo/${id}`;
  if (type === 'pin') return `https://www.zhihu.com/pin/${id}`;
  return '';
}

function targetTitle(target) {
  if (String(target.type || '') === 'answer') return clean(target.question && target.question.title);
  const own = clean(target.title);
  if (own) return own;
  return stripTags(target.excerpt_new || target.excerpt).slice(0, 80);
}

function recommendItems(json) {
  const rows = json && Array.isArray(json.data) ? json.data : [];
  return rows
    .map((entry) => {
      const target = (entry && entry.target) || {};
      const url = targetWebUrl(target);
      const title = targetTitle(target);
      // 广告位 / 直播 / 付费课这些没有能打开的正文页，直接跳过
      if (!url || !title) return null;
      const author = clean(target.author && target.author.name);
      const votes = Number(target.voteup_count) || 0;
      return {
        key: String(target.id || url),
        title,
        url,
        // 标签栏已经写着「推荐」，每行再挂一遍只会和小字抢地方
        node: '',
        author,
        time: stampToDate(target.created_time),
        lights: votes ? `赞同 ${votes}` : '',
        replies: Number(target.comment_count) || 0,
        excerpt: stripTags(target.excerpt_new || target.excerpt).slice(0, 140),
        avatar: String((target.author && target.author.avatar_url) || ''),
        pinned: false
      };
    })
    .filter(Boolean);
}

// paging.next（api 地址）→ 界面用的干净地址
function nextRecommendUrl(next) {
  if (!next) return '';
  try {
    const api = new URL(String(next));
    const after = api.searchParams.get('after_id') || api.searchParams.get('end_offset') || '';
    if (!after) return '';
    const clean = new URL(RECOMMEND_HOME);
    clean.searchParams.set('after', after);
    const page = api.searchParams.get('page_number');
    if (page) clean.searchParams.set('page', page);
    const session = api.searchParams.get('session_token');
    if (session) clean.searchParams.set('session', session);
    return clean.toString();
  } catch (_) {
    return '';
  }
}

// 界面地址 → 真正的 api 地址（翻页要沿用同一个 session，否则会从头开始推）
function recommendApiUrl(pageUrl) {
  let after = '';
  let page = '';
  let session = '';
  try {
    const parsed = new URL(String(pageUrl || ''));
    after = parsed.searchParams.get('after') || '';
    page = parsed.searchParams.get('page') || '';
    session = parsed.searchParams.get('session') || '';
  } catch (_) {
    // 地址不合法时按第一页处理
  }
  if (!after) return `${FEED_API}?limit=20&desktop=true`;
  const query = [
    'action=down',
    'ad_interval=-10',
    `after_id=${encodeURIComponent(after)}`,
    'desktop=true',
    `end_offset=${encodeURIComponent(after)}`,
    `page_number=${encodeURIComponent(page || '2')}`,
    session ? `session_token=${encodeURIComponent(session)}` : ''
  ].filter(Boolean);
  return `${FEED_API}?${query.join('&')}`;
}

async function fetchRecommend(adapter, pageUrl) {
  const raw = await fetchPage(adapter, recommendApiUrl(pageUrl), { headers: API_HEADERS });
  let json;
  try {
    json = JSON.parse(raw);
  } catch (_) {
    throw new Error('知乎推荐返回的内容看不懂（接口可能改版了）');
  }
  const items = recommendItems(json);
  if (!items.length) throw new Error('知乎推荐暂时没有返回内容');
  return {
    items,
    nextUrl: nextRecommendUrl(json.paging && json.paging.next),
    url: pageUrl || RECOMMEND_HOME
  };
}

/* --------------------------------------------------------------------------
   日报
   每天一期，一期 4 篇；「下一页」按日期往前翻（api/4/news/before/YYYYMMDD）。
   -------------------------------------------------------------------------- */
function dailyItems(json) {
  const date = String((json && json.date) || '');
  const day = /^\d{8}$/.test(date) ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : '';
  const rows = json && Array.isArray(json.stories) ? json.stories : [];
  return rows
    .map((story) => {
      const url = String((story && story.url) || '');
      const title = clean(story && story.title);
      if (!title || !/^https?:\/\//.test(url)) return null;
      // hint 形如「阿尔萨斯肉丸 · 22 分钟阅读」：作者和阅读时长拆开摆
      const hint = clean(story.hint).split('·');
      return {
        key: url,
        title,
        url,
        // 同上：板块名交给标签栏，行里只留作者和时长
        node: '',
        author: clean(hint[0]),
        time: '',
        lights: [day ? shortDay(day) : '', clean(hint.slice(1).join('·'))].filter(Boolean).join(' · '),
        // 日报没有回帖数：给 null 让列表把右边那一列留空，别每行都挂个 0
        replies: null,
        excerpt: '',
        avatar: String(((story.images || [])[0]) || ''),
        pinned: false
      };
    })
    .filter(Boolean);
}

// 2026-11-30 → 11-30（列表里已经有「日报」标识，年份不必重复）
function shortDay(day) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  return match ? `${match[2]}-${match[3]}` : '';
}

function previousDay(date) {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(String(date || ''));
  if (!match) return '';
  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  day.setDate(day.getDate() - 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${day.getFullYear()}${pad(day.getMonth() + 1)}${pad(day.getDate())}`;
}

async function fetchDaily(adapter, pageUrl) {
  let before = '';
  try {
    before = new URL(String(pageUrl || '')).searchParams.get('before') || '';
  } catch (_) {
    before = '';
  }
  const api = before ? `${DAILY_API}/before/${encodeURIComponent(before)}` : `${DAILY_API}/latest`;
  const raw = await fetchPage(adapter, api, { headers: API_HEADERS });
  let json;
  try {
    json = JSON.parse(raw);
  } catch (_) {
    throw new Error('知乎日报返回的内容看不懂（接口可能改版了）');
  }
  const items = dailyItems(json);
  if (!items.length) throw new Error('知乎日报暂时没有返回内容');
  const prev = previousDay(json.date);
  return {
    items,
    nextUrl: prev ? `${DAILY_HOME}?before=${prev}` : '',
    url: pageUrl || DAILY_HOME
  };
}

function parseDailyStory(json, pageUrl) {
  const $ = cheerio.load(String((json && json.body) || ''), null, false);
  // 站点自己的排版壳：空封面位、作者卡、跳转原文的隐藏链接
  const author = clean($('.meta .author').text()).replace(/[，,]\s*$/, '');
  $('.meta, .originUrl, .view-more, img.avatar').remove();
  // 只取正文段落：外面那层 .question / .answer 是页面结构，不是文章内容
  let inner = $('.content').first().html() || $.root().html() || '';
  const lead = String((json && (json.image || (json.images || [])[0])) || '').trim();
  const head = /^https?:\/\//.test(lead) ? `<p><img src="${escapeHtml(lead)}" alt=""></p>` : '';

  return {
    title: clean(json && json.title) || '知乎日报',
    node: '日报',
    author,
    time: stampToDate(json && (json.publish_time || json.create_time)),
    content: head + sanitizeHtml(inner, pageUrl),
    // 日报没有回帖，别在正文下面留一个「回答 0」
    replies: [],
    noReplies: true,
    replyCount: 0,
    nextUrl: '',
    url: pageUrl
  };
}

async function fetchDailyStory(adapter, url) {
  const match = /\/story\/(\d+)/.exec(String(url || ''));
  if (!match) throw new Error('这条知乎日报的地址看不懂');
  const raw = await fetchPage(adapter, `${DAILY_API}/${match[1]}`, { headers: API_HEADERS });
  let json;
  try {
    json = JSON.parse(raw);
  } catch (_) {
    throw new Error('知乎日报正文返回的内容看不懂（接口可能改版了）');
  }
  const parsed = parseDailyStory(json, url);
  if (!parsed.content) throw new Error('没有解析到知乎日报正文，请稍后重试');
  return parsed;
}

/* --------------------------------------------------------------------------
   问题页
   -------------------------------------------------------------------------- */
function answerOf($, node, baseUrl, index) {
  const $node = $(node);
  const author = clean($node.find('.AuthorInfo-name').first().text());
  // 正文里的 button 是「阅读全文 / 收起」这类页面控件，留在正文里只会变成一排死按钮
  const $rich = $node.find('.RichText').first().clone();
  $rich.find('button').remove();
  const content = sanitizeHtml($rich.html() || '', baseUrl);
  if (!content && !author) return null;

  // 赞同数：知乎只给「−1」那个按钮加了 --down，赞成按钮反倒没有 --up，
  // 所以先认 --up，再退回任意 .VoteButton，最后排掉反对。
  const votesText = clean(
    $node
      .find('.VoteButton--up, button.VoteButton')
      .not('.VoteButton--down')
      .first()
      .text()
  );
  const votes = /(\d[\d,]*)/.exec(votesText);
  // 「176 条评论」这类按钮文字里的数字只有一个来源，比数 DOM 可靠
  let comments = 0;
  $node.find('button').each((_i, btn) => {
    const match = /(\d[\d,]*)\s*条评论/.exec(clean($(btn).text()));
    if (match) comments = Number(match[1].replace(/,/g, ''));
  });

  return {
    key: String($node.attr('name') || `a${index + 1}`),
    author,
    // 知乎的回答卡片上只有「编辑于 xxx」，没有单独的发布时间节点，没有就留空
    time: clean($node.find('.ContentItem-time').first().text()).replace(/^发布于\s*/, ''),
    votes: votes ? votes[1].replace(/,/g, '') : '',
    comments,
    content
  };
}

function parseTopic(html, adapter, pageUrl) {
  const $ = cheerio.load(html);
  const title =
    clean($('.QuestionHeader-title').first().text()) ||
    clean($('title').text()).replace(/\s*-\s*知乎$/, '');

  const topics = $('.QuestionHeader-topics .TopicLink')
    .toArray()
    .map((node) => clean($(node).text()))
    .filter(Boolean);

  // 关注者 / 被浏览：一对 .NumberBoard-item，改版时拿不到就算了
  const stats = $('.NumberBoard-item')
    .toArray()
    .map((node) => {
      const name = clean($(node).find('.NumberBoard-itemName').text());
      const value = clean($(node).find('.NumberBoard-itemValue').text());
      return name && value ? `${name} ${value}` : '';
    })
    .filter(Boolean);

  const replies = $('.List-item .AnswerItem')
    .toArray()
    .map((node, index) => answerOf($, node, pageUrl, index))
    .filter(Boolean);

  // 问题描述：折起时正文只有半句，后面跟着一排「显示全部」按钮（渲染时已经点开过）
  const $detail = $('.QuestionRichText').first().clone();
  $detail.find('button').remove();
  const detail = sanitizeHtml($detail.html() || '', pageUrl);
  const head = stats.length ? `<p class="topic-stats">${escapeHtml(stats.join(' · '))}</p>` : '';

  return {
    title,
    // 话题当板块名用，和别的站「节点」是同一个位置
    node: topics.slice(0, 2).join(' / '),
    author: '',
    time: '',
    content: head + detail,
    replies,
    // 知乎的回答不是「楼层」，也没有楼中楼，别让界面去找父子关系
    replyCount: replies.length,
    nextUrl: '',
    url: pageUrl
  };
}

async function fetchTopic(adapter, url) {
  // 日报故事页在另一个站，正文是现成 JSON，不用开窗口
  if (isDailyStory(url)) return fetchDailyStory(adapter, url);

  // 隐藏窗口里跑真实浏览器：过 zse-ck 挑战、等 React 渲染、顺手往下滚几屏
  const browserRender = require('./browser-render');
  const html = await browserRender.renderPage(adapter, url, {
    // 标题出来就说明挑战已经过了、React 也挂上了
    readyJS: `Boolean(document.querySelector('.QuestionHeader-title'))`,
    timeout: 30000,
    // 长问题描述、长回答默认是折起的，先点开再取 DOM
    expandText: ['显示全部', '阅读全文'],
    // 登录后往下滚能多放出几屏回答；未登录滚也只会停在 3 条，不会白等太久
    scrollPasses: 4,
    scrollWait: 800
  });
  const parsed = parseTopic(html, adapter, url);
  if (!parsed.title && !parsed.content && !parsed.replies.length) {
    throw new Error('没有解析到知乎问题内容，可能被安全验证拦住了，请稍后重试');
  }
  return parsed;
}

async function fetchList(adapter, pageUrl) {
  const url = String(pageUrl || '');
  if (isDailyList(url)) return fetchDaily(adapter, url);
  if (isRecommend(url)) return fetchRecommend(adapter, url);
  return fetchHot(adapter, url);
}

module.exports = {
  fetchList,
  fetchTopic,
  parseTopic,
  parseDailyStory,
  hotItems,
  recommendItems,
  dailyItems,
  nextRecommendUrl,
  recommendApiUrl,
  previousDay,
  questionId,
  isDailyStory,
  isDailyList,
  isRecommend
};
