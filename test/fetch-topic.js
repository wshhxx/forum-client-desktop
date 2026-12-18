'use strict';

// 把真实话题抓下来并跑真实解析，落成预览页可直接吃的 JSON。
//   electron test/fetch-topic.js 3248658
const fs = require('fs');
const path = require('path');
const { app, net, session } = require('electron');

const adapter = require('../src/adapters/linuxdo');
const discourse = require('../src/services/discourse');

const id = process.argv.find((a) => /^\d+$/.test(a)) || '3248658';
const OUT = path.join(__dirname, 'topic-real.json');

function get(url, ses) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, session: ses, useSessionCookies: true });
    req.setHeader('User-Agent', adapter.userAgent || 'Mozilla/5.0 Chrome/138.0.0.0');
    req.setHeader('Accept', 'application/json');
    let body = '';
    const timer = setTimeout(() => reject(new Error('timeout')), 30000);
    req.on('response', (res) => {
      res.on('data', (c) => (body += c.toString('utf8')));
      res.on('end', () => {
        clearTimeout(timer);
        resolve(body);
      });
    });
    req.on('error', reject);
    req.end();
  });
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: adapter.doh.providers });
  const forum = session.fromPartition(adapter.partition || 'persist:forum-linuxdo');
  try {
    const url = `https://linux.do/t/${id}`;
    const raw = await get(`${url}.json`, forum);
    const topic = discourse.parseTopic(raw, adapter, url);
    const payload = {
      title: topic.title,
      node: topic.node || '开发调优',
      author: topic.author,
      time: topic.time,
      content: topic.content,
      replies: topic.replies.slice(0, 8)
    };
    fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
    console.log('OK', topic.title, 'contentLen', topic.content.length, 'imgs', (topic.content.match(/<img/g) || []).length);
  } catch (error) {
    console.log('ERR', error.message);
  }
  app.exit(0);
});
