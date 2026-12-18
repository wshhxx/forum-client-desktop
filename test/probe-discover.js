'use strict';

// 实网验证自定义论坛识别：运行 node test/probe-discover.js
const discover = require('../src/services/discover');
const discourse = require('../src/services/discourse');
const feed = require('../src/services/feed');
const { parseList, parseTopic } = require('../src/services/parser');
const { fetchPage } = require('../src/services/fetcher');

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const short = (url) => String(url || '').replace(/^https?:\/\/[^/]+/, '');

(async () => {
  // 1) Discuz：4D4Y 奇客怪谈
  try {
    const dz = await discover.discover('https://www.4d4y.com/forum/forumdisplay.php?fid=7');
    const a = dz.adapter;
    console.log('4D4Y kind:', dz.kind, '| name:', dz.name, '| login:', a.auth.loginUrl);
    console.log('4D4Y tabs:', a.tabs.map((t) => `${t.label}:${short(t.url)}`).join(' | '));
    if (a.userAgent !== CHROME_UA) a.userAgent = CHROME_UA;
    const html = await fetchPage(a, a.homeUrl);
    const list = parseList(html, a, a.homeUrl);
    console.log('4D4Y list items:', list.items.length, '| next:', short(list.nextUrl));
    const first = list.items.find((item) => !item.pinned) || list.items[0];
    if (first) {
      console.log('4D4Y first item:', JSON.stringify({ title: first.title, author: first.author, time: first.time, replies: first.replies, url: short(first.url) }));
      const topicHtml = await fetchPage(a, first.url);
      const topic = parseTopic(topicHtml, a, first.url);
      console.log('4D4Y topic:', JSON.stringify({ title: topic.title, author: topic.author, contentLen: topic.content.length, replies: topic.replies.length, next: short(topic.nextUrl) }));
    }
  } catch (error) {
    console.log('4D4Y FAIL:', error.message);
  }

  // 2) Discourse：meta.discourse.org
  try {
    const dc = await discover.discover('https://meta.discourse.org');
    const a = dc.adapter;
    console.log('meta kind:', dc.kind, '| name:', dc.name, '| tabs:', a.tabs.map((t) => t.label).join(','));
    const data = await fetchPage(a, discourse.toApiUrl(a.homeUrl, 'list'));
    const list = discourse.parseList(data, a, a.homeUrl);
    console.log('meta list items:', list.items.length, '| next:', short(list.nextUrl));
    const first = list.items[0];
    if (first) {
      console.log('meta first item:', JSON.stringify({ title: first.title, node: first.node, author: first.author, replies: first.replies }));
      const topicData = await fetchPage(a, discourse.toApiUrl(first.url, 'topic'));
      const topic = discourse.parseTopic(topicData, a, first.url);
      console.log('meta topic:', JSON.stringify({ title: topic.title, author: topic.author, contentLen: topic.content.length, replies: topic.replies.length }));
    }
  } catch (error) {
    console.log('meta FAIL:', error.message);
  }

  // 3) RSS：少数派
  try {
    const fd = await discover.discover('https://sspai.com/feed');
    const a = fd.adapter;
    console.log('sspai kind:', fd.kind, '| name:', fd.name);
    const xml = await fetchPage(a, a.homeUrl);
    const list = feed.parseFeed(xml, a, a.homeUrl);
    console.log('sspai items:', list.items.length);
    const first = list.items[0];
    if (first) {
      console.log('sspai first:', JSON.stringify({ title: first.title, author: first.author, time: first.time }));
      const topic = feed.parseTopic(xml, a, first.url);
      console.log('sspai topic:', JSON.stringify({ title: topic.title, contentLen: topic.content.length }));
    }
  } catch (error) {
    console.log('sspai FAIL:', error.message);
  }
})();
