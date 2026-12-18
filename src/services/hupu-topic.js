'use strict';

// 虎扑话题详情：不用渲染后的 DOM，直接读页面内嵌的 __NEXT_DATA__（站点自己的数据源）。
//
// 原因有两个：
//   1) DOM 里「亮了」的高亮楼层和普通回复是两块，同一条会被渲染两遍（去重前 70 条里 11 条重复），
//      楼层号按 DOM 顺序补，重复楼层会把后面所有楼号顶偏；
//   2) 楼层只带「第几楼」没有 pid，引用关系只能靠「作者 + 时间」猜，虎扑同一个人反复发言就挂错。
// 接口数据里每条都有 pid、quote.pid、replyNum，关系是确定的。
//
// 楼中楼（层里的评论）页面不渲染，点「查看评论」才由前端请求 /api/v2/reply/reply 拉取，
// 所以这里也提供 fetchComments()，由渲染层按需调用。
const cheerio = require('cheerio');
const { fetchPage } = require('./fetcher');
const { sanitizeHtml } = require('./parser');

const SITE = 'https://bbs.hupu.com';
const COMMENT_API = `${SITE}/api/v2/reply/reply`;

function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"]/g, (ch) => {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    return '&quot;';
  });
}

function readNextData(html) {
  const index = String(html || '').indexOf('id="__NEXT_DATA__"');
  if (index < 0) return null;
  const open = html.indexOf('>', index);
  const close = html.indexOf('</script>', open);
  if (open < 0 || close < 0) return null;
  try {
    return JSON.parse(html.slice(open + 1, close));
  } catch (_) {
    return null;
  }
}

function detailOf(html) {
  const data = readNextData(html);
  const pageProps = data && data.props && data.props.pageProps;
  return (pageProps && pageProps.detail) || null;
}

// 引用块统一成 .q 结构（与 parser.normalizeQuotes 的输出一致），
// 前端只认这一种样式，压暗/收起不用为虎扑单独写一份。
function quoteBlock(quote, baseUrl) {
  if (!quote || !quote.pid) return '';
  const name = (quote.author && quote.author.puname) || '';
  const body = sanitizeHtml(String(quote.content || ''), baseUrl);
  if (!body) return '';
  return `<div class="q"><div class="q-h">引用 @${esc(name)}</div><div class="q-b">${body}</div></div>`;
}

function nameOf(user) {
  return (user && user.puname) || '';
}

// 主楼视频：虎扑不把播放器写进 content，只在 video / videoCover 上给直链。
// 不自己拼一个出来，正文里就只剩几行文字，看上去就是「视频显示不出来」。
// 楼层（回帖）用的是同一套字段，所以这里不叫 thread。
function videoBlock(post) {
  const raw = post.video;
  // 一般是字符串直链，偶尔是 { url } 对象，两种都认
  const src = String(typeof raw === 'string' ? raw : (raw && (raw.url || raw.remoteUrl)) || '').trim();
  if (!/^https?:\/\//i.test(src)) return '';
  const cover = String(post.videoCover || '').trim();
  // format 是一段 JSON 字符串（不是对象），宽高和原始地址都在里面
  let format = post.format;
  if (typeof format === 'string') {
    try {
      format = JSON.parse(format);
    } catch (_) {
      format = null;
    }
  }
  const info = (format && format.videoInfo) || {};
  // 竖屏视频（手机竖拍）如果按 100% 宽铺开，会变成一根很高的柱子，两边全是黑边。
  // 把宽高比交给 CSS，让它按「高度上限」倒推宽度。
  const ratio = Number(info.width) && Number(info.height) ? Number(info.width) / Number(info.height) : 0;
  // 直链带着 auth_key，隔天就过期。留一份不带签名的地址，前端播不动时切过去试试。
  const alt = /^https?:\/\//i.test(String(info.key || '')) ? String(info.key) : '';
  return (
    `<figure class="video"${ratio ? ` style="--ar:${ratio.toFixed(4)}"` : ''}>` +
    '<video controls playsinline preload="metadata"' +
    (cover ? ` poster="${esc(cover)}"` : '') +
    (alt ? ` data-alt="${esc(alt)}"` : '') +
    ` src="${esc(src)}"></video></figure>`
  );
}

// 转发的站外视频（腾讯、微博那类）：正文里只有一段 qb:// 自定义协议，
// 原样渲染就是一大坨百分号编码。这里解析出封面和播放页，换成一张能点的卡片，
// 并把那段乱码从正文里去掉。
function externalVideoBlock(content) {
  const text = String(content || '');
  const match = /qb:\/\/video\/[a-z/]+\?([^\s<"]+)/i.exec(text);
  if (!match) return null;
  let query;
  try {
    query = new URLSearchParams(match[1]);
  } catch (_) {
    return null;
  }
  const page = query.get('contenturl') || query.get('url') || '';
  if (!/^https?:\/\//i.test(page)) return null;
  const cover = query.get('imageUrl') || '';
  const title = query.get('title') || '站外视频';
  const block =
    '<figure class="video-link"><a href="' +
    esc(page) +
    '" target="_blank" rel="noopener noreferrer">' +
    (cover ? `<img src="${esc(cover)}" alt="" referrerpolicy="no-referrer">` : '') +
    `<span>▶ ${esc(title)}</span></a></figure>`;
  return { block, rest: text.replace(match[0], '') };
}

// 正文 = 视频（如果有）+ 剥掉外链协议后的 HTML。主楼和楼层共用。
function richContent(post, baseUrl) {
  const raw = String(post.content || '');
  const external = externalVideoBlock(raw);
  const body = external ? external.block + sanitizeHtml(external.rest, baseUrl) : sanitizeHtml(raw, baseUrl);
  return videoBlock(post) + body;
}

// 一条楼层/评论 → 渲染层要的形状。
// key 用 pid（楼层之间唯一），parentKey 也用 pid：引用关系统一由 quote.pid 决定，不靠猜。
function toReply(item, baseUrl, floor) {
  const quote = item.quote && item.quote.pid ? item.quote : null;
  const reply = {
    key: String(item.pid),
    floor: floor == null ? '' : String(floor),
    author: nameOf(item.author),
    time: item.createdAtFormat || '',
    // 排序用：页面上是「7天前」这种相对时间，没法比较先后。
    // 追加下一页时按这个把新楼层插回时间顺序里，整篇才不会乱。
    ts: Number(item.createdAt) || 0,
    content: quoteBlock(quote, baseUrl) + richContent(item, baseUrl),
    comments: Number(item.replyNum) || 0,
    op: Boolean(item.isStarter)
  };
  if (quote) reply.parentKey = String(quote.pid);
  if (item.location) reply.location = String(item.location);
  return reply;
}

// 首页把「亮了」和「最新回复」分两块给，两边有重叠（同一条既被点亮又在首屏回复里）。
// 合并去重后按时间排，楼层号才连续、才和原帖一致。
function mergeRows(detail) {
  const seen = new Set();
  const rows = [];
  const pools = [detail.lights, detail.replies && detail.replies.list];
  for (const pool of pools) {
    if (!Array.isArray(pool)) continue;
    for (const item of pool) {
      const pid = String((item && item.pid) || '');
      if (!pid || seen.has(pid)) continue;
      seen.add(pid);
      rows.push(item);
    }
  }
  rows.sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  return rows;
}

function pageUrlOf(tid, page) {
  return page <= 1 ? `${SITE}/${tid}.html` : `${SITE}/${tid}-${page}.html`;
}

function parseTopic(html, adapter, pageUrl) {
  const detail = detailOf(html);
  const thread = detail && detail.thread;
  if (!thread) return null;

  const tid = String(thread.tid || '');
  const rows = mergeRows(detail);

  const paging = detail.replies || {};
  const current = Number(paging.current) || 1;
  const total = Number(paging.total) || 1;
  const listSize = Array.isArray(paging.list) ? paging.list.length : 0;

  // 楼号按站点分页推算：第 1 页从 2 楼起（1 楼是楼主），第 2 页从 22 楼起。
  // 不推算的话，从历史里直接打开 /tid-2.html 会把第 2 页当「2 楼」开始编号。
  // 末页条数不满，按总条数倒推，避免楼号冲过总楼层。
  const baseFloor =
    current > 1
      ? current >= total && listSize
        ? Math.max(2, (Number(paging.count) || 0) - listSize + 2)
        : 2 + (current - 1) * listSize
      : 2;

  const replies = rows.map((item, index) => toReply(item, pageUrl, baseFloor + index));

  // 楼号是本页重新排的（去重后连续），父层的 pid 要翻成楼号才能显示「回复 #N」、才能跳楼。
  // 父层不在本次数据里（翻页/跨页）就丢掉关系，别指向一个不存在的楼号。
  const floorByKey = new Map(replies.map((reply) => [reply.key, reply.floor]));
  for (const reply of replies) {
    if (!reply.parentKey) continue;
    const parentFloor = floorByKey.get(reply.parentKey);
    if (!parentFloor) {
      delete reply.parentKey;
      continue;
    }
    reply.replyTo = parentFloor;
  }

  return {
    title: thread.title || '',
    node: (thread.topic && thread.topic.name) || '',
    author: nameOf(thread.author),
    time: thread.createdAtFormat || '',
    content: richContent(thread, pageUrl),
    url: pageUrl,
    tid,
    // 本页之后还有没有更多楼层
    nextUrl: current < total ? pageUrlOf(tid, current + 1) : '',
    replyTotal: Number(paging.count) || 0,
    loaded: replies.length,
    // 本次起始楼号：追加页码后重排楼号要从这里接着数，
    // 否则从第 2 页进详情、再往下加载，就会把 22 楼改回 2 楼
    floorBase: baseFloor,
    replies
  };
}

// 翻页追加：只取回复，不要主楼（主楼每页都会重复给一遍）
function parseMore(html, adapter, pageUrl) {
  const detail = detailOf(html);
  if (!detail || !detail.thread) return null;

  const tid = String(detail.thread.tid || '');
  const rows = mergeRows(detail);
  const replies = rows.map((item, index) => toReply(item, pageUrl, ''));

  const paging = detail.replies || {};
  const current = Number(paging.current) || 1;
  const total = Number(paging.total) || 1;
  return {
    tid,
    replies,
    nextUrl: current < total ? pageUrlOf(tid, current + 1) : '',
    replyTotal: Number(paging.count) || 0,
    page: current
  };
}

// 一层楼下面的评论。虎扑分页靠 maxpid（上一页最后一条的 pid），nextPage=0 表示到底。
async function fetchComments(adapter, tid, pid, options = {}) {
  const maxPages = options.maxPages || 10;
  const referer = pageUrlOf(tid, 1);
  const raw = [];
  let maxpid = '0';

  for (let page = 0; page < maxPages; page++) {
    const url = `${COMMENT_API}?tid=${encodeURIComponent(tid)}&pid=${encodeURIComponent(pid)}&maxpid=${maxpid}`;
    let text;
    try {
      text = await fetchPage(adapter, url, { referer, headers: { Accept: 'application/json' } });
    } catch (_) {
      break;
    }
    let json;
    try {
      json = JSON.parse(text);
    } catch (_) {
      break;
    }
    const data = json && json.data;
    if (!data || !Array.isArray(data.list) || !data.list.length) break;
    raw.push(...data.list);
    if (!data.nextPage) break;
    const last = data.list[data.list.length - 1];
    const next = String((last && last.pid) || '');
    if (!next || next === maxpid) break;
    maxpid = next;
  }

  return raw.map((item) => {
    const reply = toReply(item, referer, '');
    // 评论本身不再挂「查看评论」入口：接口只回一层，二级点开也是同一个列表
    reply.comments = 0;
    // 评论的 key 加前缀：楼层 key 是 pid，评论 key 是 c+pid，两套才不会撞
    reply.key = `c${item.pid}`;
    if (reply.parentKey) {
      reply.parentKey =
        reply.parentKey === String(pid) ? String(pid) : `c${reply.parentKey}`;
    } else {
      reply.parentKey = String(pid);
    }
    return reply;
  });
}

module.exports = { parseTopic, parseMore, fetchComments, readNextData, mergeRows };
