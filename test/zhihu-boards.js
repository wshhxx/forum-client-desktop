'use strict';
// 实机验证：三个板块 + 日报正文 + 翻页
const { app } = require('electron');
const adapter = require('../src/adapters/zhihu');
const zhihu = require('../src/services/zhihu');

app.whenReady().then(async () => {
  const step = async (name, fn) => {
    const started = Date.now();
    try {
      const out = await fn();
      console.log(`== ${name} ${Date.now() - started}ms`);
      return out;
    } catch (error) {
      console.log(`== ${name} FAIL ${error.message}`);
      return null;
    }
  };

  const hot = await step('热榜', () => zhihu.fetchList(adapter, 'https://www.zhihu.com/hot'));
  if (hot) console.log(`   条数 ${hot.items.length} 首条 ${hot.items[0].title} | next=${hot.nextUrl || '无'}`);

  const rec = await step('推荐', () => zhihu.fetchList(adapter, 'https://www.zhihu.com/recommend'));
  if (rec) {
    console.log(`   条数 ${rec.items.length} 首条 ${rec.items[0].title.slice(0, 20)}`);
    console.log(`   下一页 ${rec.nextUrl}`);
    const rec2 = await step('推荐第2页', () => zhihu.fetchList(adapter, rec.nextUrl));
    if (rec2) {
      const dup = rec2.items.filter((i) => rec.items.some((j) => j.key === i.key)).length;
      console.log(`   条数 ${rec2.items.length} 与第1页重复 ${dup} | 首条 ${rec2.items[0].title.slice(0, 20)}`);
    }
  }

  const daily = await step('日报', () => zhihu.fetchList(adapter, 'https://daily.zhihu.com/'));
  if (daily) {
    console.log(`   条数 ${daily.items.length} 首条 ${daily.items[0].title.slice(0, 20)} | next=${daily.nextUrl}`);
    const before = await step('日报往期', () => zhihu.fetchList(adapter, daily.nextUrl));
    if (before) console.log(`   条数 ${before.items.length} 首条 ${before.items[0].title.slice(0, 20)} | next=${before.nextUrl}`);
    const story = await step('日报正文', () => zhihu.fetchTopic(adapter, daily.items[0].url));
    if (story) {
      console.log(`   标题 ${story.title.slice(0, 26)} | 作者 ${story.author} | ${story.time}`);
      console.log(`   正文 ${story.content.length} 字符 | 图 ${(story.content.match(/<img/g) || []).length} 张 | noReplies=${story.noReplies}`);
    }
  }

  app.quit();
});
