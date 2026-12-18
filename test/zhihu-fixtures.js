'use strict';
// 抓一份知乎的四个板块，落成预览页用的夹具（不参与打包）
// 用法：env -u ELECTRON_RUN_AS_NODE npx electron test/zhihu-fixtures.js [问题地址]
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const adapter = require('../src/adapters/zhihu');
const zhihu = require('../src/services/zhihu');

const save = (name, data) => {
  fs.writeFileSync(path.join(__dirname, name), JSON.stringify(data, null, 1), 'utf8');
};

app.whenReady().then(async () => {
  try {
    const hot = await zhihu.fetchList(adapter, 'https://www.zhihu.com/hot');
    save('zhihu-hot.json', hot);
    console.log('热榜已保存', hot.items.length, '条');

    const rec = await zhihu.fetchList(adapter, 'https://www.zhihu.com/recommend');
    save('zhihu-rec.json', rec);
    console.log('推荐已保存', rec.items.length, '条');

    const daily = await zhihu.fetchList(adapter, 'https://daily.zhihu.com/');
    save('zhihu-daily.json', daily);
    console.log('日报已保存', daily.items.length, '篇');

    const story = await zhihu.fetchTopic(adapter, daily.items[0].url);
    save('zhihu-daily-story.json', story);
    console.log('日报正文已保存:', story.title, '｜', story.content.length, '字符');

    const url = process.argv[2] || hot.items[0].url;
    const topic = await zhihu.fetchTopic(adapter, url);
    save('zhihu-topic.json', topic);
    console.log('问题页已保存:', topic.title, '｜回答', topic.replies.length, '条');
  } catch (error) {
    console.log('失败:', error.message);
  }
  app.quit();
});
