'use strict';
// 实网验证：Discourse 首页 + 下一页追加是否衔接、无重复
const { app } = require('electron');
const adapter = require('../src/adapters/linuxdo');
const { fetchPage } = require('../src/services/fetcher');
const discourse = require('../src/services/discourse');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('no-sandbox');

app.whenReady().then(async () => {
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: adapter.doh.providers });
  try {
    const list = JSON.parse(await fetchPage(adapter, 'https://linux.do/latest.json'));
    const topics = (list.topic_list && list.topic_list.topics) || [];
    const hot = topics.slice().sort((a, b) => (b.posts_count || 0) - (a.posts_count || 0))[0];
    console.log('帖子', hot.id, 'posts_count', hot.posts_count);
    const url1 = `https://linux.do/t/${hot.id}`;
    const t1 = discourse.parseTopic(await fetchPage(adapter, discourse.toApiUrl(url1, 'topic')), adapter, url1);
    console.log('首页 replies=', t1.replies.length, '总回复=', t1.replyTotal, 'next=', t1.nextUrl);
    if (t1.nextUrl) {
      const t2 = discourse.parseMore(await fetchPage(adapter, discourse.toApiUrl(t1.nextUrl, 'topic')), adapter, t1.nextUrl);
      console.log('第2页 replies=', t2.replies.length, '首楼=', t2.replies[0] && t2.replies[0].floor, '末楼=', t2.replies[t2.replies.length - 1] && t2.replies[t2.replies.length - 1].floor, 'next=', t2.nextUrl);
      const seen = new Set(t1.replies.map((r) => r.floor));
      const dup = t2.replies.filter((r) => seen.has(r.floor)).length;
      console.log('重复楼层=', dup);
    }
  } catch (e) {
    console.log('失败:', e.message);
  }
  app.exit(0);
});
