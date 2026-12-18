'use strict';

// 知乎解析单测：不需要联网，用一段手工 HTML 固定住「问题页长什么样」。
// 知乎的类名里混着随机哈希（css-xxxx），这里只用语义类名，改版时先跑这个。
const assert = require('assert');
const {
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
} = require('../src/services/zhihu');

const html = `<!doctype html><html><body>
<div class="QuestionHeader">
  <div class="QuestionHeader-topics">
    <a class="TopicLink" href="//www.zhihu.com/topic/1">芯片制造</a>
    <a class="TopicLink" href="//www.zhihu.com/topic/2">半导体设备</a>
  </div>
  <h1 class="QuestionHeader-title">测试问题：这是标题？</h1>
</div>
<div class="NumberBoard-item">
  <div class="NumberBoard-itemName">关注者</div>
  <div class="NumberBoard-itemValue" title="1,024">1,024</div>
</div>
<div class="NumberBoard-item">
  <div class="NumberBoard-itemName">被浏览</div>
  <div class="NumberBoard-itemValue" title="88,888">88,888</div>
</div>
<div class="QuestionRichText QuestionRichText--collapsed">
  <span class="RichText"><p>问题描述第一段。</p><p>第二段。</p></span>
  <button class="QuestionRichText-more">显示全部</button>
</div>
<div class="List-item">
  <div class="ContentItem AnswerItem" name="2026113001">
    <div class="ContentItem-meta">
      <span class="AuthorInfo-name">用户甲</span>
      <div class="ContentItem-time">发布于 2026-11-30 10:00</div>
    </div>
    <button class="Button VoteButton">​赞同 1,234</button>
    <button class="Button VoteButton VoteButton--down">​</button>
    <div class="RichText"><p>回答正文。</p><script>alert(1)</script><button>阅读全文</button><img src="//pic1.zhimg.com/a.png"></div>
    <button class="ContentItem-action">​21 条评论</button>
  </div>
</div>
<div class="List-item"><div class="ContentItem"><p>推荐阅读卡片，不是回答</p></div></div>
</body></html>`;

const topic = parseTopic(html, {}, 'https://www.zhihu.com/question/1');

const cases = [];
const check = (name, fn) => {
  try {
    fn();
    cases.push(`OK   ${name}`);
  } catch (error) {
    cases.push(`FAIL ${name} —— ${error.message}`);
  }
};

check('标题', () => assert.strictEqual(topic.title, '测试问题：这是标题？'));
check('话题当前板块名', () => assert.strictEqual(topic.node, '芯片制造 / 半导体设备'));
check('统计数字进正文', () => assert.ok(/关注者 1,024/.test(topic.content) && /被浏览 88,888/.test(topic.content)));
check('问题描述保留', () => assert.ok(topic.content.includes('问题描述第一段')));
check('正文不含按钮', () => assert.ok(!/<button/i.test(topic.content)));
check('只取回答卡片', () => assert.strictEqual(topic.replies.length, 1));
check('作者', () => assert.strictEqual(topic.replies[0].author, '用户甲'));
check('赞同数去掉逗号', () => assert.strictEqual(topic.replies[0].votes, '1234'));
check('评论数', () => assert.strictEqual(topic.replies[0].comments, 21));
check('时间去掉「发布于」', () => assert.strictEqual(topic.replies[0].time, '2026-11-30 10:00'));
check('回答正文', () => assert.ok(topic.replies[0].content.includes('回答正文')));
check('回答里不含 script', () => assert.ok(!/<script/i.test(topic.replies[0].content)));
check('回答里不含按钮', () => assert.ok(!/<button/i.test(topic.replies[0].content)));
check('图片地址补成绝对', () => assert.ok(topic.replies[0].content.includes('https://pic1.zhimg.com/a.png')));
check('回答用 answer id 当 key', () => assert.strictEqual(topic.replies[0].key, '2026113001'));
check('知乎没有楼中楼', () => assert.strictEqual(topic.replies.filter((r) => r.parentKey).length, 0));

const hot = hotItems({
  data: [
    {
      seq_num: 1,
      feed_specific: { answer_count: 157 },
      target: {
        title_area: { text: '　问题一　' },
        metrics_area: { text: '852 万热度' },
        image_area: { url: 'https://pic1.zhimg.com/x.png' },
        link: { url: 'https://www.zhihu.com/question/19550225' }
      }
    },
    {
      seq_num: 2,
      target: { title_area: { text: '视频内容' }, link: { url: 'https://www.zhihu.com/zvideo/999' } }
    },
    {
      seq_num: 3,
      target: { title_area: { text: '专栏文章' }, link: { url: 'https://zhuanlan.zhihu.com/p/888' } }
    }
  ]
});

check('热榜只留问题链接', () => assert.strictEqual(hot.length, 1));
check('热榜标题去掉零宽/空白', () => assert.strictEqual(hot[0].title, '问题一'));
check('热榜名次与热度', () => assert.strictEqual(hot[0].lights, '#1 · 852 万热度'));
check('热榜回答数', () => assert.strictEqual(hot[0].replies, 157));
check('热榜有板块名（列表左侧字母位）', () => assert.strictEqual(hot[0].node, '热榜'));
check('问题 id', () =>
  assert.strictEqual(questionId('https://www.zhihu.com/question/19550225/answer/9'), '19550225'));
check('非问题链接没有 id', () => assert.strictEqual(questionId('https://zhuanlan.zhihu.com/p/9'), ''));

/* 推荐流：条目是「回答」，要能拼回网页地址；广告位和打不开的类型直接丢掉 */
const rec = recommendItems({
  data: [
    {
      target: {
        type: 'answer',
        id: '1995098474446857453',
        question: { id: '638820603', title: '激素真的能控制人生吗？' },
        author: { name: '寻阳县令' },
        voteup_count: 6682,
        comment_count: 665,
        created_time: 1768448543,
        excerpt_new: '<p>本人男，<b>好几年前</b>的一件事。</p>'
      }
    },
    { target: { type: 'article', id: '2026113001', title: '一篇专栏', author: { name: '作者乙' } } },
    { target: { type: 'zvideo', id: '999', title: '一段视频' } },
    // 打不开的类型：直播 / 付费课
    { target: { type: 'live', id: '7', title: '直播' } },
    { target: { type: 'answer', id: '5', question: {} } }
  ]
});

check('推荐只留能打开的条目', () => assert.strictEqual(rec.length, 3));
check('推荐把回答拼成问题页地址', () =>
  assert.strictEqual(rec[0].url, 'https://www.zhihu.com/question/638820603/answer/1995098474446857453'));
check('推荐标题取问题标题', () => assert.strictEqual(rec[0].title, '激素真的能控制人生吗？'));
check('推荐作者', () => assert.strictEqual(rec[0].author, '寻阳县令'));
check('推荐赞同数', () => assert.strictEqual(rec[0].lights, '赞同 6682'));
check('推荐摘要拍平成纯文字', () => assert.strictEqual(rec[0].excerpt, '本人男，好几年前的一件事。'));
check('推荐日期按秒级时间戳', () => assert.strictEqual(rec[0].time, '2026-01-15'));
check('推荐专栏走 zhuanlan', () => assert.strictEqual(rec[1].url, 'https://zhuanlan.zhihu.com/p/2026113001'));
check('推荐视频走 zvideo', () => assert.strictEqual(rec[2].url, 'https://www.zhihu.com/zvideo/999'));
check('推荐行内不重复板块名', () => assert.strictEqual(rec[0].node, ''));
check('推荐右侧数字是评论数', () => assert.strictEqual(rec[0].replies, 665));

const next = nextRecommendUrl(
  'https://api.zhihu.com/topstory/recommend?action=down&after_id=11&end_offset=11&page_number=3&session_token=abc123'
);
check('推荐翻页地址收拾干净', () =>
  assert.strictEqual(next, 'https://www.zhihu.com/recommend?after=11&page=3&session=abc123'));
check('推荐翻页能还原成接口地址', () =>
  assert.strictEqual(
    recommendApiUrl(next),
    'https://api.zhihu.com/topstory/recommend?action=down&ad_interval=-10&after_id=11&desktop=true&end_offset=11&page_number=3&session_token=abc123'
  ));
check('推荐第一页没有 after', () =>
  assert.strictEqual(recommendApiUrl('https://www.zhihu.com/recommend'), 'https://api.zhihu.com/topstory/recommend?limit=20&desktop=true'));

/* 日报：一天 4 篇，hint 里是「作者 · 阅读时长」，没有回帖数 */
const daily = dailyItems({
  date: '20261130',
  stories: [
    {
      id: 9794344,
      title: '　蝙蝠为什么只有一种？　',
      url: 'https://daily.zhihu.com/story/9794344',
      hint: '阿尔萨斯肉丸 · 22 分钟阅读',
      images: ['https://picx.zhimg.com/a.jpg']
    },
    { id: 2, title: '瞎扯', url: 'https://daily.zhihu.com/story/2', hint: 'VOL.4037' },
    { id: 3, title: '没有地址', url: '' }
  ]
});

check('日报只留能打开的', () => assert.strictEqual(daily.length, 2));
check('日报标题去空白', () => assert.strictEqual(daily[0].title, '蝙蝠为什么只有一种？'));
check('日报作者从 hint 拆出来', () => assert.strictEqual(daily[0].author, '阿尔萨斯肉丸'));
check('日报小字是日期与时长', () => assert.strictEqual(daily[0].lights, '11-30 · 22 分钟阅读'));
check('日报没有回帖数（留空）', () => assert.strictEqual(daily[0].replies, null));
check('日报行内不重复板块名', () => assert.strictEqual(daily[0].node, ''));
check('日报只有卷号也能显示', () => assert.strictEqual(daily[1].author, 'VOL.4037'));
check('日报往期日期', () => assert.strictEqual(previousDay('20261130'), '20261129'));
check('日报往期跨月', () => assert.strictEqual(previousDay('20261201'), '20261130'));
check('日报往期跨年', () => assert.strictEqual(previousDay('20260101'), '20251231'));

const story = parseDailyStory(
  {
    title: '蝙蝠为什么只有一种？',
    image: 'https://pic1.zhimg.com/cover.jpg',
    body:
      '<div class="main-wrap"><div class="headline"><div class="img-place-holder"></div></div>' +
      '<div class="content-inner"><div class="meta"><img class="avatar" src="a.jpg">' +
      '<span class="author">阿尔萨斯肉丸，</span><span class="bio">简介</span></div>' +
      '<div class="content"><p>正文第一段。</p><img class="content-image" src="//picx.zhimg.com/b.jpg"></div></div>' +
      '<div class="view-more"><a href="https://www.zhihu.com/question/1">查看知乎讨论</a></div></div>'
  },
  'https://daily.zhihu.com/story/9794344'
);

check('日报正文标题', () => assert.strictEqual(story.title, '蝙蝠为什么只有一种？'));
check('日报正文作者去掉逗号', () => assert.strictEqual(story.author, '阿尔萨斯肉丸'));
check('日报正文补头图', () => assert.ok(story.content.includes('cover.jpg')));
check('日报正文保留段落', () => assert.ok(story.content.includes('正文第一段')));
check('日报正文图片补绝对地址', () => assert.ok(story.content.includes('https://picx.zhimg.com/b.jpg')));
check('日报正文去掉作者卡与跳转', () =>
  assert.ok(!/class="meta"|class="bio"|img-place-holder|查看知乎讨论/.test(story.content)));
check('日报正文没有回帖区', () => assert.strictEqual(story.noReplies, true) && assert.strictEqual(story.replies.length, 0));
check('日报正文没有下一页', () => assert.strictEqual(story.nextUrl, ''));

check('认得日报故事页', () => assert.strictEqual(isDailyStory('https://daily.zhihu.com/story/9794344'), true));
check('故事页不算日报列表', () => assert.strictEqual(isDailyList('https://daily.zhihu.com/story/9794344'), false));
check('认得日报列表', () => assert.strictEqual(isDailyList('https://daily.zhihu.com/?before=20261129'), true));
check('认得推荐列表', () => assert.strictEqual(isRecommend('https://www.zhihu.com/recommend?after=5'), true));
check('热榜不算推荐', () => assert.strictEqual(isRecommend('https://www.zhihu.com/hot'), false));

console.log(cases.join('\n'));
const failed = cases.filter((line) => line.startsWith('FAIL'));
console.log(`\n${cases.length - failed.length}/${cases.length} 通过`);
process.exit(failed.length ? 1 : 0);
