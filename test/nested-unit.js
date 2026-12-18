'use strict';

// 楼中楼的数据侧：parseTopic 要把「这层在回哪层」算成 replyTo。
// 各站线索不同，规则也不同；这里把「什么情况才允许挂」钉死 —— 挂错比不挂更糟。
const assert = require('assert');
const { parseTopic } = require('../src/services/parser');

const discuz = require('../src/adapters/4d4y');
const hupu = require('../src/adapters/hupu');

let passed = 0;
function ok(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('OK  ', name);
  } catch (err) {
    console.log('FAIL', name, '→', err.message);
    process.exitCode = 1;
  }
}

const page = 'https://example.com/forum/viewthread.php?tid=1';

// Discuz 7 的楼层骨架：楼号在 .postinfo strong a，时间在 em[id^=authorposton]
function discuzFloor(id, author, time, body, no) {
  // id 是帖子内部 pid，no 是页面上显示的楼号，两者本来就不是一回事
  const floorNo = no || id;
  return `
    <table id="pid${id}">
      <tr><td class="postcontent">
        <div class="postinfo"><strong><a href="#pid${id}">${floorNo}#</a></strong></div>
        <em id="authorposton${id}">发表于 ${time}</em>
        <a class="posterlink">${author}</a>
        <div class="postmessage">${body}</div>
      </td></tr>
    </table>`;
}

function discuzQuoted(author, time, text) {
  return `<div class="quote"><blockquote>原帖由 <i>${author}</i> 于 ${time} 发表<br> ${text}</blockquote></div>`;
}

ok('Discuz：引用里的「作者 + 分钟级时间」能精确对回楼层', () => {
  const html = `<div id="postlist">
    ${discuzFloor(100, 'alice', '2020-1-1 10:00', '主楼', 1)}
    ${discuzFloor(101, 'bob', '2020-1-1 10:05', '第一层回复', 2)}
    ${discuzFloor(102, 'carol', '2020-1-1 10:10', discuzQuoted('bob', '2020-1-1 10:05', '第一层回复') + '回 bob', 3)}
    ${discuzFloor(103, 'dave', '2020-1-1 10:15', discuzQuoted('carol', '2020-1-1 10:10', '回 bob') + '回 carol', 4)}
  </div>`;
  const t = parseTopic(html, discuz, page);
  const byFloor = new Map(t.replies.map((r) => [r.floor, r]));
  assert.strictEqual(t.replies.length, 3);
  assert.strictEqual(byFloor.get('3').replyTo, '2');
  assert.strictEqual(byFloor.get('4').replyTo, '3');
});

ok('Discuz：引用块里带 pid 时按 pid 认，不看名字', () => {
  const quoted = `<div class="quote"><blockquote>
      <a href="forum.php?mod=redirect&goto=findpost&pid=103&ptid=1">查看</a> 原文在这里
    </blockquote></div>`;
  const html = `<div id="postlist">
    ${discuzFloor(100, 'alice', '2020-1-1 10:00', '主楼', 1)}
    ${discuzFloor(101, 'bob', '2020-1-1 10:05', '一层', 2)}
    ${discuzFloor(102, 'carol', '2020-1-1 10:10', quoted + '带着 pid 回复', 3)}
    ${discuzFloor(103, 'dave', '2020-1-1 10:15', '二层', 4)}
  </div>`;
  const t = parseTopic(html, discuz, page);
  // 3# 的引用指向 pid103，也就是 4#
  assert.strictEqual(t.replies.find((r) => r.floor === '3').replyTo, '4');
});

ok('Discuz：引用的楼层不在本页，就不挂（宁可平铺）', () => {
  const html = `<div id="postlist">
    ${discuzFloor(100, 'alice', '2020-1-1 10:00', '主楼', 1)}
    ${discuzFloor(101, 'bob', '2020-1-1 10:05', discuzQuoted('someone', '2019-5-5 08:00', '上一页的话') + '回上一页', 2)}
  </div>`;
  const t = parseTopic(html, discuz, page);
  assert.strictEqual(t.replies[0].replyTo, undefined);
});

ok('虎扑：没有楼号也能补序号，引用作者在本页唯一时挂上', () => {
  const floor = (author, time, quote, text) => `
    <div class="post-reply-list-container">
      <div class="post-reply-list-user-info-top-name">${author}</div>
      <div class="user-info-top-time">${time}</div>
      <div class="reply-list-wrapper">
        ${quote ? `<div class="quote-thread"><div class="index_quote-text"><span>引用 @<a href="#">${quote}</a>发表的:</span></div><div class="index_reply-thread"><div class="index_simple-detail-content">被引用的原话</div></div></div>` : ''}
        <div class="m-c"><div class="thread-content-detail"><p>${text}</p></div></div>
      </div>
    </div>`;
  const html = `<div id="postlist">
    ${floor('alice', '10:00', '', '第一层')}
    ${floor('bob', '10:05', 'alice', '回 alice')}
    ${floor('carol', '10:08', 'nobody', '回一个不在本页的人')}
  </div>`;
  const t = parseTopic(html, hupu, page);
  const byFloor = new Map(t.replies.map((r) => [r.floor, r]));
  assert.deepStrictEqual([...byFloor.keys()], ['2', '3', '4']);
  assert.strictEqual(byFloor.get('3').replyTo, '2');
  assert.strictEqual(byFloor.get('4').replyTo, undefined);
});

ok('虎扑：同一个人本页出现两次，就不猜是哪一层', () => {
  const floor = (author, quote, text) => `
    <div class="post-reply-list-container">
      <div class="post-reply-list-user-info-top-name">${author}</div>
      <div class="user-info-top-time">10:00</div>
      <div class="reply-list-wrapper">
        ${quote ? `<div class="quote-thread"><div class="index_quote-text"><span>引用 @${quote}发表的:</span></div><div class="index_simple-detail-content">原话</div></div>` : ''}
        <div class="m-c"><div class="thread-content-detail"><p>${text}</p></div></div>
      </div>
    </div>`;
  const html = `<div id="postlist">
    ${floor('alice', '', '第一次发言')}
    ${floor('bob', '', '中间插一层')}
    ${floor('alice', '', '第二次发言')}
    ${floor('carol', 'alice', '回 alice 的某一次')}
  </div>`;
  const t = parseTopic(html, hupu, page);
  const carol = t.replies.find((r) => r.author === 'carol');
  assert.strictEqual(carol.replyTo, undefined);
});

ok('引用自己（手滑或站点数据错）不会挂到自己头上', () => {
  const html = `<div id="postlist">
    ${discuzFloor(100, 'alice', '2020-1-1 10:00', '主楼', 1)}
    ${discuzFloor(101, 'bob', '2020-1-1 10:05', discuzQuoted('bob', '2020-1-1 10:05', '自己') + '自引', 2)}
  </div>`;
  const t = parseTopic(html, discuz, page);
  assert.strictEqual(t.replies[0].replyTo, undefined);
});

ok('Discourse 现成的 replyTo 不被覆盖', () => {
  const { parseTopic: parseDiscourse } = require('../src/services/discourse');
  const data = {
    title: 'T',
    category: { name: 'N' },
    post_stream: {
      posts: [
        { username: 'op', created_at: '2026-11-27T01:00:00Z', cooked: '<p>主贴</p>', post_number: 1 },
        { username: 'bob', created_at: '2026-11-27T02:00:00Z', cooked: '<p>一层</p>', post_number: 2 },
        {
          username: 'carol',
          created_at: '2026-11-27T03:00:00Z',
          cooked: '<aside class="quote"><div class="title">bob:</div><blockquote><p>一层</p></blockquote></aside><p>回一层</p>',
          post_number: 3,
          reply_to_post_number: 2
        }
      ]
    }
  };
  const t = parseDiscourse(data, { baseUrl: 'https://linux.do' }, 'https://linux.do/t/x/1');
  assert.strictEqual(t.replies[1].replyTo, '2');
});

console.log(`\n${passed} 项全通过`);
