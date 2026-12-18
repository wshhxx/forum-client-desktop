'use strict';

// 帖子地址归一：已读/历史/收藏都靠它判断「同一篇」
const { normalizeTopicUrl } = require('../renderer/url-keys');

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) {
    pass += 1;
    console.log('OK  ', name);
  } else {
    fail += 1;
    console.log('FAIL', name, extra === undefined ? '' : `→ ${extra}`);
  }
}
const n = (u) => normalizeTopicUrl(u);

// —— 4D4Y：sid 每次会话都变、extra 跟着列表页码走 ——
const d1 = 'https://www.4d4y.com/forum/viewthread.php?tid=448060&extra=page%3D1&sid=EU69g4';
const d2 = 'https://www.4d4y.com/forum/viewthread.php?tid=448060&extra=page%3D2&sid=4K847j';
const d3 = 'https://www.4d4y.com/forum/viewthread.php?tid=448060';
ok('4D4Y 换 sid 不变', n(d1) === n(d2), `${n(d1)} | ${n(d2)}`);
ok('4D4Y 去掉 sid/extra 后只剩 tid', n(d1) === n(d3), n(d1));
ok('4D4Y 分页页内归到同一帖', n(`${d3}&page=3`) === n(d3));
ok('4D4Y 不同帖不相等', n(d3) !== n('https://www.4d4y.com/forum/viewthread.php?tid=448061'));
ok('4D4Y 带锚点归并', n(`${d1}#pid123`) === n(d3));

// —— NGA：楼层 pid、页码都要抹掉 ——
const ng = 'https://bbs.nga.cn/read.php?tid=47981730';
ok('NGA 楼层参数归并', n(`${ng}&pid=123456&page=3`) === n(ng), n(`${ng}&pid=123456&page=3`));
ok('NGA 不同 tid 不相等', n(ng) !== n('https://bbs.nga.cn/read.php?tid=47981731'));

// —— 虎扑：回复分页 -2.html ——
ok('虎扑 -2.html 归到帖子', n('https://bbs.hupu.com/644193879-2.html') === n('https://bbs.hupu.com/644193879.html'));
ok('虎扑不同帖不相等', n('https://bbs.hupu.com/644193879.html') !== n('https://bbs.hupu.com/644193880.html'));

// —— Discourse（linux.do / 4D4Y 新站）：/t/slug/123/4 楼层 ——
const lx = 'https://linux.do/t/topic/123456';
ok('Discourse 楼层归并', n(`${lx}/7`) === n(lx), n(`${lx}/7`));
ok('Discourse 带查询参数归并', n(`${lx}/7?u=someone`) === n(lx));

// —— V2EX：/t/123456 只有一个路径段，不能被当成楼层吃掉 ——
ok('V2EX 锚点归并', n('https://www.v2ex.com/t/123456#reply9') === n('https://www.v2ex.com/t/123456'));
ok('V2EX 路径不被误伤', n('https://www.v2ex.com/t/123456') === 'https://www.v2ex.com/t/123456');

// —— 知乎：回答页也是同一个问题 ——
ok(
  '知乎回答归到问题',
  n('https://www.zhihu.com/question/12345678/answer/87654321') ===
    n('https://www.zhihu.com/question/12345678')
);

// —— 通用：参数顺序无关、无参数不残留问号、大小写域名保留 ——
ok(
  '参数顺序无关',
  n('https://a.com/t?id=9&tab=2') === n('https://a.com/t?tab=2&id=9')
);
ok('去掉参数后不留问号', n('https://a.com/t?p=2') === 'https://a.com/t', n('https://a.com/t?p=2'));
ok('末尾斜杠归并', n('https://a.com/t/') === n('https://a.com/t'));
ok('不同站不相等', n('https://a.com/t/1') !== n('https://b.com/t/1'));
ok('空值不抛错', n('') === '');
ok('非 URL 原样返回', n('not a url') === 'not a url', n('not a url'));

// —— 老已读数据迁移：同一篇的多个 sid 要合并，留最晚时间 ——
const legacy = {
  '4d4y': {
    'https://www.4d4y.com/forum/viewthread.php?tid=448060&extra=page%3D1&sid=EU69g4': 1000,
    'https://www.4d4y.com/forum/viewthread.php?tid=448060&extra=page%3D2&sid=4K847j': 2000
  }
};
const migrated = {};
for (const [forumId, bucket] of Object.entries(legacy)) {
  const next = {};
  for (const [raw, time] of Object.entries(bucket)) {
    const key = n(raw);
    if (!next[key] || next[key] < time) next[key] = time;
  }
  migrated[forumId] = next;
}
ok('老已读合并成一条', Object.keys(migrated['4d4y']).length === 1);
ok('合并后留最晚时间', Object.values(migrated['4d4y'])[0] === 2000);

console.log(`\n${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
