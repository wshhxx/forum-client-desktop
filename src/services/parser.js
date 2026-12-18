'use strict';

const cheerio = require('cheerio');

function absolute(value, baseUrl) {
  if (!value) return '';
  try {
    return new URL(value, baseUrl).href;
  } catch (_) {
    return value;
  }
}

function readField($, scope, rule, baseUrl) {
  if (!rule) return '';
  const node = rule.selector
    ? $(scope).find(rule.selector).first()
    : $(scope).first();
  if (!node.length) return '';

  const pick = rule.pick || 'text';
  let value;
  if (pick === 'text') {
    value = node.text();
  } else if (pick === 'html') {
    value = node.html() || '';
  } else if (pick === 'outer') {
    // 连容器自己一起取：引用块靠外层 class 认（.quote-thread / aside.quote），
    // 只取 inner 就丢掉了这个身份，后面归一时认不出来
    value = $.html(node) || '';
  } else {
    value = node.attr(pick) || '';
  }

  value = String(value).trim();
  // 同一段文字里要只取一部分时（如虎扑“4 / 2752”取回复数）
  if (rule.match) {
    try {
      const match = new RegExp(rule.match).exec(value);
      value = match ? (match[1] !== undefined ? match[1] : match[0]) : '';
    } catch (_) {
      value = '';
    }
  }
  return rule.resolve ? absolute(value, baseUrl) : value;
}

/* --------------------------------------------------------------------------
   引用块归一
   各站写法不同，但要表达的是同一件事：这一层里有一段话不是这层作者说的。
   不归一的后果是引用原文和回复正文混成一片，一眼看不出谁在回谁（长贴里尤其明显）。
     Discourse  <aside class="quote"><div class="title">alice:</div><blockquote>…</blockquote></aside>
     Discuz     <div class="quote"><blockquote><p>原帖由 <i>alice</i> 于…发表</p>…</blockquote></div>
     NGA        <div class="quote"><div class="quote-title">引用…</div>…</div>
     虎扑       <div class="quote-thread"><div class="index_quote-text">引用 @…</div>
                  <div class="index_simple-detail-content">…</div></div>
   统一成 <div class="q"><div class="q-h">引用 @alice</div><div class="q-b">…</div></div>，
   前端就只需要认这一种结构，压暗、收起、展开也都不用为每个站各写一遍。
   -------------------------------------------------------------------------- */
const QUOTE_BOX = 'aside.quote, .quote-thread, .quote';
const QUOTE_HEAD = '.title, .quote-title, [class*="quote-text"]';
const QUOTE_BODY = 'blockquote, [class*="simple-detail-content"]';

// 头部那行文字各站长得不一样：有的已经是「引用 @x 发表的:」，有的只有一个名字。
function quoteLabel(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (/引用|回复/.test(clean)) {
    return clean.replace(/发表的?[:：]?$/, '').replace(/[:：]$/, '').trim();
  }
  return `引用 @${clean.replace(/[:：]$/, '')}`;
}

function normalizeQuotes($) {
  // 从深到浅处理：先把内层引用归一，外层再取 html 时它已经是 .q，
  // 嵌套引用（A 引 B、B 又引 C）就不会在第二遍里又被拆一遍。
  for (const element of $(QUOTE_BOX).toArray().reverse()) {
    const $box = $(element);
    // 顶层元素的 parent 是 cheerio 的假 root（`$box.parent()` 会是空集），
    // 所以这里只能看节点自己的 parent 引用：被外层一起替换掉的节点这时已经是 null
    if (!element.parent) continue;
    if ($box.closest('.q').length) continue;

    let by = '';
    const $head = $box.find(QUOTE_HEAD).first();
    if ($head.length) {
      // Discourse 的头里夹着头像与操作按钮，虎扑的夹着「只看此人」，都只留文字
      $head.find('img, .quote-controls, [class*="quote-operate"], .bbs-admin-reply-quote-container').remove();
      by = $head.text().replace(/\s+/g, ' ').trim();
    }

    const $blk = $box.find('blockquote').first();
    // Discuz 把作者写在引用里的第一行：「原帖由 <i>alice</i> 于 2019-1-1 发表」。
    // 有的是 <p> 包着，有的（4D4Y 老帖）是裸文本 + <br>，两种都认。
    if (!by && $blk.length) {
      const text = $blk.text() || '';
      const found = /^\s*原帖由\s*(.+?)\s*于\s*[^\n]{0,26}?\s*发表\s*/.exec(text);
      if (found) {
        by = found[1].trim();
        const raw = $blk.html() || '';
        const cut = /^\s*(?:<p[^>]*>\s*)?原帖由[\s\S]*?发表\s*(?:<\/p\s*>)?\s*(?:<br\s*\/?>)?/i.exec(raw);
        $blk.html(cut ? raw.slice(cut[0].length) : text.slice(found[0].length));
      }
    }

    // 有的站（NGA）引用内容直接摊在容器里，没有独立的 blockquote：
    // 这时把头摘掉再取 html，否则「引用 xxx 发表的」会在标题行和正文里各出现一次
    const $body = $box.find(QUOTE_BODY).first();
    if (!$body.length && $head.length) $head.remove();
    const inner = ($body.length ? $body.html() : $box.html()) || '';

    // 空壳容器（只剩一个「引用」回复按钮之类的）不是引用块：
    // 明确的引用容器直接扔掉（虎扑有些楼层留着空的 .quote-thread），
    // 其它容器保持原样，免得误删正文结构
    const plain = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
    if (!$body.length && plain.length < 6 && !$box.find('img').length) {
      if ($box.is('aside.quote, .quote-thread')) $box.remove();
      continue;
    }

    const $out = $('<div class="q"></div>');
    const label = quoteLabel(by);
    if (label) $out.append($('<div class="q-h"></div>').text(label));
    $out.append($('<div class="q-b"></div>').html(inner));
    $box.replaceWith($out);
  }
}

// 「这层在回哪一层」是楼中楼折叠的前提。各站给线索的方式差得很远：
//   Discourse 直接给 reply_to_post_number；
//   新版 Discuz / NGA 的引用里带 pid=12345；
//   老版 Discuz（4D4Y）只写「原帖由 某某 于 2008-11-29 19:27 发表」——作者 + 分钟级时间，
//   而楼层本身就带「发表于 2008-11-29 19:27」，两边能精确对上。
// 拿不准的一律不挂（挂错比不挂更让人糊涂）。
function quoteRef($raw) {
  if (!$raw) return null;
  const $ = cheerio.load($raw, null, false);
  const $box = $(QUOTE_BOX).first();
  if (!$box.length) return null;

  // cheerio 输出会把 href 里的 & 转成 &amp;，先还原再找 pid=
  const rawHtml = ($.html($box) || '').replace(/&amp;/g, '&');
  const pid = /(?:[?&]pid=|#pid)(\d{2,})/i.exec(rawHtml);
  if (pid) return { id: pid[1] };

  const text = $box.text().replace(/\s+/g, ' ').trim();
  const found = /原帖由\s*(.+?)\s*于\s*(\d{4}-\d{1,2}-\d{1,2}(?:\s+\d{1,2}:\d{2})?)\s*发表/.exec(text);
  if (found) return { author: found[1].trim(), at: found[2] };

  // 虎扑这种只写「引用 @某某 发表的」，不给 pid 也不给时间：作者能认出来，
  // 但是否唯一要等整页看完才知道，先带回去，linkReplies 里再定
  const by = /引用\s*@?\s*([^\s:：]{1,40}?)\s*发表的?/.exec(text);
  if (by) return { author: by[1].trim() };

  return null;
}

// 「发表于 2008-11-29 19:27」和引用里的「2008-11-29 19:27」归成同一个键。
// 只比到分钟：秒级在页面里本来就没有。
function timeKey(text) {
  const m = /(\d{4}-\d{1,2}-\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/.exec(String(text || ''));
  if (!m) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const [y, mo, d] = m[1].split('-');
  return `${y}-${pad(mo)}-${pad(d)}${m[2] ? ' ' + m[2] : ''}`;
}

function normName(name) {
  return String(name || '').replace(/\s+/g, '').trim();
}

// 把引用关系翻译成楼层号，前端只认 replyTo 一种说法
function linkReplies(replies) {
  const byId = new Map();
  const byAtAuthor = new Map();
  const atCount = new Map();
  const byAuthor = new Map();

  for (const reply of replies) {
    const floor = String(reply.floor || '');
    if (!floor) continue;
    if (reply.id) byId.set(reply.id, floor);

    const at = timeKey(reply.time);
    if (at) {
      atCount.set(at, (atCount.get(at) || 0) + 1);
      const name = normName(reply.author);
      if (name) byAtAuthor.set(`${at}|${name}`, floor);
    }
    const name = normName(reply.author);
    if (name) {
      if (!byAuthor.has(name)) byAuthor.set(name, []);
      byAuthor.get(name).push(floor);
    }
  }

  for (const reply of replies) {
    if (reply.replyTo) continue;
    const ref = reply.ref;
    if (!ref) continue;

    let floor = '';
    if (ref.id) floor = byId.get(ref.id) || '';
    if (!floor && ref.at) {
      // 引用里的「2020-1-1 10:00」和楼层的「发表于 2020-01-01 10:00」要先归成同一个键
      const at = timeKey(ref.at);
      const name = normName(ref.author);
      if (name) floor = byAtAuthor.get(`${at}|${name}`) || '';
      // 引用只写了时间、没写名字时，只有这一分钟里仅有一层才敢认
      else if ((atCount.get(at) || 0) === 1) {
        floor = [...byAtAuthor].find(([key]) => key.startsWith(`${at}|`))?.[1] || '';
      }
    }
    if (!floor && !ref.at) {
      const name = normName(ref.author);
      const list = byAuthor.get(name) || [];
      // 同一个人在本页只发过一次，且那一楼确实在前面，才敢把「引用某某」认成这一楼。
      // 只要有一点含糊就不挂：挂错比不挂更让人糊涂。
      if (list.length === 1 && Number(list[0]) < Number(reply.floor)) floor = list[0];
    }

    if (floor && floor !== String(reply.floor || '')) reply.replyTo = floor;
  }
}

// 常见视频站的播放器域名：iframe 被替换成「点开去浏览器看」的卡片，
// 认得出站点就报站点名，认不出写「嵌入内容」。
const VIDEO_SITES = [
  [/bilibili\.com|b23\.tv/i, 'B 站'],
  [/youtube\.com|youtu\.be/i, 'YouTube'],
  [/v\.qq\.com|qq\.com\/video/i, '腾讯视频'],
  [/youku\.com/i, '优酷'],
  [/iqiyi\.com/i, '爱奇艺'],
  [/weibo\.(?:com|cn)/i, '微博视频'],
  [/douyin\.com/i, '抖音'],
  [/ixigua\.com/i, '西瓜视频'],
  [/vimeo\.com/i, 'Vimeo']
];

// 正文和回复只保留安全的静态 HTML：去掉脚本、事件属性和 javascript: 链接。
function sanitizeHtml(html, baseUrl) {
  if (!html) return '';
  const $ = cheerio.load(html, null, false);

  // 视频播放器多数是第三方 iframe（B 站、YouTube、腾讯）。
  // 直接塞进来等于把对方的播放器和脚本一起请进来，还得处理它自己的 cookie 和跨域；
  // 换成一张卡片，点开交给系统浏览器，比留个空白强。
  $('iframe').each((_index, frame) => {
    const src = absolute((frame.attribs && frame.attribs.src) || '', baseUrl);
    if (!/^https?:\/\//i.test(src)) {
      $(frame).remove();
      return;
    }
    const hit = VIDEO_SITES.find(([re]) => re.test(src));
    const label = hit ? `视频（${hit[1]}）` : '嵌入内容';
    $(frame).replaceWith(
      `<p class="video-embed"><a href="${src}" target="_blank" rel="noopener noreferrer">▶ ${label}，点开在浏览器播放</a></p>`
    );
  });

  $('script, style, object, embed, form').remove();

  // 帖子自己带的 <video>/<audio>：留着能直接播，但要补上 controls
  //（有些站的视频是静音自动播的，进列表/详情时会自己响起来），并去掉 autoplay。
  $('video, audio').each((_index, element) => {
    const $el = $(element);
    const attrs = element.attribs || {};
    delete attrs.autoplay;
    $el.attr('controls', 'controls');
    $el.attr('playsinline', 'playsinline');
    $el.attr('preload', 'metadata');
    if (attrs.src) attrs.src = absolute(attrs.src, baseUrl);
    $el.find('source').each((_j, source) => {
      if (source.attribs && source.attribs.src) source.attribs.src = absolute(source.attribs.src, baseUrl);
    });
    // 没有可用地址的空壳删掉，免得正文里留一块黑框
    if (!attrs.src && !$el.find('source[src]').length) $el.remove();
  });
  // 虎扑等站会在每个块后附一份 .seo-dom 给搜索引擎看（内容与正文重复）。
  // 取整块 html 当引用时会把它一起带上，正文里就出现两遍同样的话。
  $('.seo-dom').remove();
  // Discuz 7 会把帖子标题一起塞进正文，页头已经有标题了，这里去掉避免重复
  $('#threadtitle').remove();
  normalizeQuotes($);

  // Discourse 的配图外壳：
  //   <div class="lightbox-wrapper"><a class="lightbox"><img><div class="meta">image 467×290 7.83 KB</div></a></div>
  // .meta 是鼠标悬停才显示的文件名/尺寸说明，我们没带 Discourse 的样式表，
  // 它会变成正文里一行突兀的杂字（还顶着 a 的链接色）；a.lightbox 指向原图，
  // 点图本来就被看图层接管，留这层包裹没意义。这里把外壳拆掉，只留 img。
  $('.lightbox-wrapper').each((_index, wrapper) => {
    const $wrapper = $(wrapper);
    $wrapper.find('.meta').remove();
    $wrapper.find('a.lightbox').each((_j, link) => {
      const $link = $(link);
      const img = $link.children('img');
      $link.replaceWith(img.length ? img : $link.contents());
    });
    $wrapper.replaceWith($wrapper.contents());
  });

  $('*').each((_index, element) => {
    const attrs = element.attribs || {};
    for (const name of Object.keys(attrs)) {
      if (/^on/i.test(name)) delete attrs[name];
    }

    if (element.name === 'a') {
      const href = attrs.href || '';
      if (/^\s*javascript:/i.test(href)) {
        delete attrs.href;
      } else {
        attrs.href = absolute(href, baseUrl);
        attrs.target = '_blank';
        attrs.rel = 'noopener noreferrer';
      }
    }

    if (element.name === 'img') {
      // Discuz 懒加载图：真实地址在 file 属性里，src 是占位图。
      if (attrs.file && (!attrs.src || /none\.gif|blank/i.test(attrs.src))) {
        attrs.src = attrs.file;
      }
      attrs.src = absolute(attrs.src || '', baseUrl);
      attrs.referrerpolicy = 'no-referrer';
    }
  });

  return $.html();
}

// 识别“权限页 / 登录墙”。
// Discuz 在无权限时返回的不是空列表，而是 HTTP 200 的“提示信息”页，
// 如果只按选择器抓取，界面会表现为“板块突然没内容了”。
const AUTH_WALL_RULES = [
  { re: /您还未登录[^。]*。?/, needLogin: true },
  { re: /您无权进行当前操作/, needLogin: true },
  { re: /抱歉，您需要先登录/, needLogin: true },
  { re: /请先登录后(?:再)?(?:访问|查看|进行)/, needLogin: true },
  // 虎扑等站点要求登录后才有内容
  { re: /登录后(?:查看|可见|参与|才能)/, needLogin: true },
  { re: /本帖要求阅读权限/, needLogin: false },
  { re: /您没有权限(?:访问|查看|进行)/, needLogin: false }
];

function pageText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}

function detectAuthWall(html) {
  const text = pageText(html);
  for (const rule of AUTH_WALL_RULES) {
    if (rule.re.test(text)) {
      return { message: rule.re.exec(text)[0], needLogin: rule.needLogin };
    }
  }
  return null;
}

// 页码参数：V2EX 的 p、Discuz 的 page、Discourse 的 page。
// 比对“是不是同一个板块”时要把它们抹掉，否则 ?tab=tech&p=2 认不出是「技术」。
const PAGE_PARAMS = ['p', 'page'];

// 归一化地址：协议后的 origin + 路径 + 去掉页码参数的查询串。
// 用于把“当前页面”对回适配器里声明的板块（tab 级翻页规则要用）。
function pageKey(raw, baseUrl) {
  try {
    const url = new URL(raw, baseUrl || undefined);
    for (const name of PAGE_PARAMS) url.searchParams.delete(name);
    const query = url.searchParams.toString();
    return url.origin + url.pathname.replace(/\/+$/, '') + (query ? `?${query}` : '');
  } catch (_) {
    return String(raw || '');
  }
}

// 有的板块翻页机制和其它板块不一样（V2EX 的「最热」只有一屏，
// ?tab=hot&p=2 服务端不认，官方翻页是底部「更多新主题」跳去全部的最新页）。
// 这类差异写在 tab.next 上，按当前地址认出所属板块后覆盖列表级 next。
function nextRuleFor(adapter, pageUrl) {
  const base = (adapter.list || {}).next;
  const tabs = Array.isArray(adapter.tabs) ? adapter.tabs : [];
  if (!tabs.length) return base;
  const key = pageKey(pageUrl, adapter.baseUrl);
  const tab = tabs.find((item) => item && item.next && pageKey(item.url, adapter.baseUrl) === key);
  return tab ? Object.assign({}, base, tab.next) : base;
}

// 下一页地址。四种声明方式：
//   1) 直接取链接：{ selector: '.page_next a', pick: 'href', resolve: true }
//   2) 按页码推算：{ template: '/recent?p={page}', current: {...}, max: {...} }
//   3) 页码在路径里且按钮没有 href（虎扑专区）：{ selector: '.pager .next', pageFromPath: true }
//   4) 页码是 query 里的某个参数：{ pageParam: 'p' } —— 在当前地址上改参数值
// 第 2 种要求“页码在任何列表页都拼同一个地址”，只有单入口站点适用；
// 第 4 种用于多入口列表（V2EX 的 /recent、/?tab=xxx、/go/节点 都靠 p 翻页），
// 路径与其余参数原样保留，翻页不会串到别的板块去。
// 第 1 种可以和 fallbackUrl 搭配：按钮在就用按钮的真实地址，按钮没了退到固定地址。
// 第 0 种：{ url: '/recent?p=2' } —— 不解析页面，下一页就是这一条固定地址。
//   用于“只有一屏、官方翻页会跳到别的列表”的板块（V2EX 最热）。
function readNextUrl($, rule, pageUrl, count) {
  if (!rule) return '';

  // 固定地址：页面上没有可推演的页码时用它，翻页结果确定，不怕版式微调
  if (rule.url) return absolute(rule.url, pageUrl);

  if (rule.pageFromPath) {
    // 先确认“下一页”控件存在且可用，否则最后一页会给出一个不存在的地址
    if (rule.selector && !$(rule.selector).length) return '';
    try {
      const url = new URL(pageUrl);
      const path = url.pathname.replace(/\/$/, '');
      const match = /-(\d+)$/.exec(path);
      const next = match
        ? `${path.replace(/-\d+$/, '')}-${Number(match[1]) + 1}`
        : `${path}-2`;
      return `${url.origin}${next}${url.search}`;
    } catch (_) {
      return '';
    }
  }

  if (rule.selector) {
    const href = absolute(readField($, $('body'), rule, pageUrl), pageUrl);
    if (href) return href;
    // 按钮没抓到时退到固定地址；再没有就别挡着后面的规则
    if (rule.fallbackUrl) return absolute(rule.fallbackUrl, pageUrl);
    if (!rule.pageParam && !rule.template) return '';
    // 分页控件还在、只是没有「下一页」链接（btn 没了）→ 真到末页。
    // 只有整个控件都没渲染（比如被 WAF 精简过的页面）才允许按条数硬推下一页，
    // 否则末页满 50 楼时会凭空多出一个不存在的下一页。
    if (rule.pager && $(rule.pager).length) return '';
  }

  const currentRule = rule.current || { selector: 'input.page_input', pick: 'value' };
  const maxRule = rule.max || { selector: 'input.page_input', pick: 'max' };

  // 第 4 种：页码在 query 参数上
  if (rule.pageParam) {
    let url;
    try {
      url = new URL(pageUrl);
    } catch (_) {
      return '';
    }
    const param = String(rule.pageParam);
    // 优先信地址里的 p：?tab=tech 这种第一页没有 p，取页面输入框的值兜底，再退到 1
    const fromUrl = parseInt(url.searchParams.get(param) || '', 10);
    const fromInput = parseInt(readField($, $('body'), currentRule, pageUrl), 10);
    const current =
      Number.isFinite(fromUrl) && fromUrl > 0
        ? fromUrl
        : Number.isFinite(fromInput) && fromInput > 0
          ? fromInput
          : 1;
    const max = parseInt(readField($, $('body'), maxRule, pageUrl), 10);
    const next = current + 1;
    if (Number.isFinite(max) && max > 0 && next > max) return '';
    // 页面没给总页数时，末页怎么判断：列表不满一页就是最后一页。
    // 只对显式声明了 pageSize 的站点生效，避免把“置顶撑高条数”等情况误判。
    if (!Number.isFinite(max) && rule.pageSize && Number.isFinite(count) && count < rule.pageSize) return '';
    url.searchParams.set(param, String(next));
    return url.toString();
  }

  if (!rule.template) return '';

  const current = parseInt(readField($, $('body'), currentRule, pageUrl), 10);
  if (!Number.isFinite(current) || current < 1) return '';

  const max = parseInt(readField($, $('body'), maxRule, pageUrl), 10);
  const next = current + 1;
  if (Number.isFinite(max) && max > 0 && next > max) return '';

  return absolute(String(rule.template).replace('{page}', String(next)), pageUrl);
}

// 置顶判定。三条路，从硬到软：
//   1) 行节点自身的结构标记（Discuz 的 tbody#stickthread_、常见的 is-top / sticky class）
//   2) 适配器声明的规则：在行内找某个节点，看它的文本/属性是否命中 match
//   3) 标题自己写了「[置顶]」——不少站点不做结构标记，只靠标题前缀
// 只有第 1、2 条命中才算，第 3 条也限定了很小的词表，避免把正常标题误判。
const PIN_CLASS_RE = /(?:^|[\s_-])(?:stick(?:y)?|stickyrow|pinned|pin|is-top|topthread)(?:[\s_-]|$)/i;
const PIN_TITLE_RE = /^\s*[\[【（(]?\s*(?:置顶|置頂|置顶帖|公告)/;
// Discuz 及各站的置顶图标：文件名或 alt 里带这些词的都算。
// 4D4Y 的置顶是 pin_1.gif(本版置顶) / pin_2.gif(分类置顶)，但没有图标的变体也存在，
// 所以除了图标，还要认行节点上的结构标记（下面第 1 条）。
const PIN_ICON_SELECTOR = [
  'img[src*="pin_"]',
  'img[src*="stick"]',
  'img[alt*="置顶"]',
  'img[alt*="置頂"]',
  'img[alt*="公告"]',
  '[class*="icon-top"]',
  '[class*="icon-pin"]',
  '[class*="icon-stick"]'
].join(', ');

// 规则命中判定：selector 命中的节点（行节点自己也算命中）再用 match 校验文本/属性。
// 没有 match 时“节点存在即算命中”；match 写错（非法正则）一律算不命中。
function ruleHits($, element, rule) {
  if (!rule) return false;
  let nodes;
  if (!rule.selector) nodes = [element];
  else nodes = $(element).is(rule.selector) ? [element] : $(element).find(rule.selector).toArray();
  if (!nodes.length) return false;
  if (!rule.match) return true;

  let re = null;
  try {
    re = new RegExp(rule.match);
  } catch (_) {
    return false;
  }
  const pick = rule.pick || 'text';
  return nodes.some((node) => {
    const value = pick === 'text' ? $(node).text() : $(node).attr(pick) || '';
    return re.test(String(value).trim());
  });
}

function readPinned($, element, rule, item) {
  const attribs = element.attribs || {};
  if (/^stick(?:y)?thread/i.test(String(attribs.id || ''))) return true;
  if (PIN_CLASS_RE.test(String(attribs.class || ''))) return true;
  if (ruleHits($, element, rule)) return true;

  // 通用兜底：置顶图标。类名和文件名都很明确，误判概率低。
  if ($(element).find(PIN_ICON_SELECTOR).length) {
    return true;
  }

  return PIN_TITLE_RE.test(String((item && item.title) || ''));
}

// 分节行（Discuz 7 的「版块主题」）：置顶帖和普通帖之间夹一条没有 id 的 tbody。
// 真实站点上置顶帖本身不带任何标记——既不是 stickthread_，也没有 pin 图标，
// 唯一稳定的特征就是“排在这条分隔行前面”。分隔行不存在时退回纯规则判定。
function collectRows($, selector, divider) {
  const nodes = divider ? $(`${selector}, ${divider.selector}`).toArray() : $(selector).toArray();
  const rows = [];
  let dividerAt = -1;

  for (const node of nodes) {
    if (divider && dividerAt < 0 && ruleHits($, node, divider)) {
      dividerAt = rows.length;
      continue;
    }
    if ($(node).is(selector)) rows.push(node);
  }
  return { rows, dividerAt };
}

function parseList(html, adapter, pageUrl) {
  const $ = cheerio.load(html);
  const config = adapter.list || {};
  const fields = config.fields || {};

  const { rows, dividerAt } = collectRows($, config.itemSelector || 'body', config.divider);

  const items = rows
    .map((element, index) => {
      const item = {};
      for (const [key, rule] of Object.entries(fields)) {
        item[key] = readField($, element, rule, pageUrl);
      }
      if (item.replies !== undefined) {
        const count = parseInt(String(item.replies).replace(/[^\d]/g, ''), 10);
        item.replies = Number.isNaN(count) ? 0 : count;
      }
      item.key = item.url || item.id || String(index);
      item.pinned = (dividerAt >= 0 && index < dividerAt) || readPinned($, element, config.pinned, item);
      return item.title || item.url ? item : null;
    })
    .filter(Boolean);

  // 置顶统一靠前（sort 在 V8 是稳定的，同一组内保持站点原序）。
  // 多数站点本来就把置顶放在最前，这里只是兜住少数混排的情况。
  const ordered = items.slice().sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  return { items: ordered, nextUrl: readNextUrl($, nextRuleFor(adapter, pageUrl), pageUrl, ordered.length), url: pageUrl };
}

function parseTopic(html, adapter, pageUrl) {
  const $ = cheerio.load(html);
  const config = adapter.topic || {};
  const topic = {};

  for (const key of ['title', 'node', 'author', 'time']) {
    topic[key] = readField($, $('body'), config[key], pageUrl);
  }
  topic.content = sanitizeHtml(readField($, $('body'), config.content, pageUrl), pageUrl);
  topic.url = pageUrl;

  const replyConfig = config.replyFields || {};
  const rawNodes = $(config.replyItem || 'body').toArray();
  // replySkip 的本意是跳过第一页顶部的主帖。翻到第 2 页后页面通常不再重复主帖，
  // 这时照数量硬跳会把该页的第一楼吞掉。只有首行确实像主帖时才跳。
  let skip = Number(config.replySkip) || 0;
  if (skip && rawNodes.length) {
    const first = rawNodes[0];
    const floorText = String(readField($, first, replyConfig.floor, pageUrl) || '');
    const firstNo = parseInt(floorText.replace(/[^\d]/g, ''), 10);
    const firstHtml = $.html(first) || '';
    const looksMain =
      firstNo === 1 ||
      /(?:楼主|主帖|主楼)/.test(floorText) ||
      /post1strow0|postcontent0/.test(firstHtml);
    if (!looksMain) skip = 0;
  }
  const replyNodes = rawNodes.slice(skip);
  const replies = replyNodes
    .map((element, _index) => {
      const reply = {};
      for (const [key, rule] of Object.entries(replyConfig)) {
        reply[key] = readField($, element, rule, pageUrl);
      }
      if (reply.floor !== undefined) reply.floor = String(reply.floor).replace(/[^\d]/g, '');
      // 虎扑这类页面压根不写楼号，但它也要能表达「这层在回哪层」：
      // 按列表顺序补一个内部序号（主帖算 1 楼），只在本页内有意义
      if (!reply.floor && config.replySeq) reply.floor = String(_index + 2);
      // 楼层自己的锚点（Discuz 的 id="pid5255183"），引用关系靠它精确对上
      const anchor = $(element).attr('id') || $(element).attr('data-pid') || '';
      reply.id = (/(\d{2,})/.exec(anchor) || [])[1] || '';
      // 引用块排在自己说的话前面：从上往下读就是「谁在回谁，然后是我的看法」
      const quoted = reply.quote || '';
      delete reply.quote;
      // 必须在 sanitize 之前读：归一之后「原帖由 X 于 T 发表」这行会被摘掉
      reply.ref = quoteRef(quoted + (reply.content || ''));
      reply.content = sanitizeHtml(quoted + (reply.content || ''), pageUrl);
      return reply.content || reply.author ? reply : null;
    })
    .filter(Boolean);

  linkReplies(replies);
  for (const reply of replies) {
    delete reply.id;
    delete reply.ref;
  }

  topic.replies = replies;
  // 回复翻页要等回复解析完再算：页面没给总页数时，靠「本页回复不满一页」判断末页。
  topic.nextUrl = readNextUrl($, config.next, pageUrl, replies.length);
  return topic;
}

module.exports = { parseList, parseTopic, sanitizeHtml, detectAuthWall };
