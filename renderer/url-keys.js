// 帖子地址归一：只回答「这是不是同一篇」，不看每次抓取都会变的参数。
//
// 为什么需要：Discuz（4D4Y）列表里的帖子链接长这样
//   viewthread.php?tid=448060&extra=page%3D1&sid=EU69g4
// sid 每次会话都换，extra 跟着列表页码走，同一个帖子在「刷新之后」就成了
// 另一串地址。已读/历史/收藏都按地址存，于是刷新一下已读全丢、历史也多出重复。
//
// 归一规则：去掉会话号与页码这类噪声参数 → 参数排序 → 去掉楼层/回答尾段 → 去锚点。
(function (root, factory) {
  if (typeof module === 'object' && module && module.exports) module.exports = factory();
  else root.ForumUrlKeys = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // 会话、列表页码、楼层锚点、来源追踪：都不影响「哪篇帖子」
  const NOISE = new Set([
    'sid', 'extra', 'p', 'page', 'pid', 'fromuid', 'mod', 'mobile', 'mobiletype',
    'orderby', 'ordertype', 'sorts', 'filter', 'searchid', 'nocache', 'rand',
    'spm', 'share', 'u', 'from', 'fromuid', 'viewsource'
  ]);

  function normalizeTopicUrl(raw, base) {
    const text = String(raw || '').split('#')[0];
    if (!text) return '';
    let parsed;
    try {
      parsed = base ? new URL(text, base) : new URL(text);
    } catch (_) {
      // 相对地址或非 URL：原样返回，交给调用方按整串比较
      return text;
    }

    for (const name of Array.from(parsed.searchParams.keys())) {
      if (NOISE.has(name.toLowerCase()) || /^utm_/i.test(name)) parsed.searchParams.delete(name);
    }
    // 参数顺序不同的同一串地址要认成同一条
    parsed.searchParams.sort();

    // 虎扑：/644193879-2.html 是同一帖的第二页
    if (/(^|\.)hupu\.com$/i.test(parsed.hostname)) {
      parsed.pathname = parsed.pathname.replace(/^(\/\d+)-\d+(\.html?)$/, '$1$2');
    }

    // Discourse：/t/<slug>/<id>/<楼层> 归到话题本身
    const floor = /^(.*\/t\/[^/]+\/[^/]+)\/\d+\/?$/.exec(parsed.pathname);
    if (floor) parsed.pathname = floor[1];

    // 知乎：某个回答的地址也是同一个问题
    const answer = /^(\/question\/\d+)\/answer\/\d+\/?$/.exec(parsed.pathname);
    if (answer) parsed.pathname = answer[1];

    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    parsed.hash = '';
    // 用 toString()：file:// 这类 origin 是 "null" 的地址也不会拼坏
    return parsed.toString();
  }

  return { normalizeTopicUrl };
});
