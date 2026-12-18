'use strict';

const { fetchPage } = require('../src/services/fetcher');
const { parseList, parseTopic } = require('../src/services/parser');
const adapters = [
  require('../src/adapters/v2ex'),
  require('../src/adapters/4d4y'),
  require('../src/adapters/hupu')
];

async function check(adapter) {
  const list = parseList(await fetchPage(adapter, adapter.homeUrl), adapter, adapter.homeUrl);
  const firstTopic = list.items.find((item) => item.url && item.url.includes(adapter.topicPath));
  let topic = null;
  if (firstTopic) {
    const html = await fetchPage(adapter, firstTopic.url);
    topic = parseTopic(html, adapter, firstTopic.url);
  }
  return {
    id: adapter.id,
    listCount: list.items.length,
    firstTitle: list.items[0] && list.items[0].title,
    topicTitle: topic && topic.title,
    topicReplies: topic ? topic.replies.length : 0,
    topicContentLength: topic ? topic.content.length : 0
  };
}

async function main() {
  const results = [];
  for (const adapter of adapters) {
    try {
      results.push(await check(adapter));
    } catch (error) {
      results.push({ id: adapter.id, error: error.message });
    }
  }
  console.log(JSON.stringify(results, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
