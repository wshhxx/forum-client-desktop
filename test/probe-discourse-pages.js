'use strict';
// 探测 Discourse 长帖的回复分页：/t/{id}.json?page=N 与 /t/{id}/posts.json?post_ids[]
const { app, net } = require('electron');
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
    const listRaw = await fetchPage(adapter, 'https://linux.do/latest.json');
    const list = JSON.parse(listRaw);
    const topics = (list.topic_list && list.topic_list.topics) || [];
    const hot = topics.slice().sort((a, b) => (b.posts_count || 0) - (a.posts_count || 0))[0];
    console.log('选中帖子', hot.id, 'posts_count', hot.posts_count, hot.title.slice(0, 30));
    const base = `https://linux.do/t/${hot.id}.json`;
    const first = JSON.parse(await fetchPage(adapter, base));
    const ps = first.post_stream || {};
    const stream = ps.stream || [];
    const posts = ps.posts || [];
    console.log('首拉: stream=', stream.length, 'posts=', posts.length, 'chunk_size=', first.chunk_size, 'post_stream keys=', Object.keys(ps).join(','));
    console.log('首拉 post_numbers=', posts.map((p) => p.post_number).join(','));
    // ?page=2
    try {
      const raw2 = await fetchPage(adapter, base + '?page=2');
      const j2 = JSON.parse(raw2);
      const p2 = (j2.post_stream && j2.post_stream.posts) || [];
      console.log('?page=2: posts=', p2.length, 'numbers=', p2.map((p) => p.post_number).join(','), 'stream=', (j2.post_stream && j2.post_stream.stream || []).length);
    } catch (e) { console.log('?page=2 失败', e.message); }
    // posts.json?post_ids[]=
    const nextIds = stream.filter((id) => !posts.some((p) => p.id === id)).slice(0, 20);
    const qs = nextIds.map((id) => `post_ids[]=${id}`).join('&');
    try {
      const raw3 = await fetchPage(adapter, `https://linux.do/t/${hot.id}/posts.json?${qs}`);
      const j3 = JSON.parse(raw3);
      const p3 = (j3.post_stream && j3.post_stream.posts) || j3.posts || [];
      console.log('posts.json: keys=', Object.keys(j3).join(','), 'posts=', p3.length, 'numbers=', p3.map((p) => p.post_number).join(','));
    } catch (e) { console.log('posts.json 失败', e.message); }
  } catch (e) {
    console.log('探测失败:', e.message);
  }
  app.exit(0);
});
