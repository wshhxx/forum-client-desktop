'use strict';
// 知乎数据源实机验证：热榜接口 + 问题页渲染解析
const { app } = require('electron');
const adapter = require('../src/adapters/zhihu');
const zhihu = require('../src/services/zhihu');

app.whenReady().then(async () => {
  try {
    const list = await zhihu.fetchList(adapter);
    console.log('热榜条数', list.items.length, 'nextUrl', JSON.stringify(list.nextUrl));
    console.log(JSON.stringify(list.items.slice(0, 3), null, 1));

    const url = process.argv[2] || list.items[0].url;
    const started = Date.now();
    const topic = await zhihu.fetchTopic(adapter, url);
    console.log('\n问题页耗时', Date.now() - started, 'ms');
    console.log('标题:', topic.title);
    console.log('话题:', topic.node);
    console.log('正文长度:', topic.content.length, '｜', topic.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120));
    console.log('回答数:', topic.replies.length);
    console.log(
      JSON.stringify(
        topic.replies.map((r) => ({
          author: r.author,
          votes: r.votes,
          comments: r.comments,
          time: r.time,
          len: r.content.length,
          head: r.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 50)
        })),
        null,
        1
      )
    );
  } catch (error) {
    console.log('失败:', error.message);
  }
  app.quit();
});
