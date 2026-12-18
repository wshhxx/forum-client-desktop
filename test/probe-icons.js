'use strict';

// 实网验证：站点图标提取 + 下载为 data URL 的尺寸/类型
const discover = require('../src/services/discover');

const targets = [
  'https://meta.discourse.org',
  'https://community.openai.com',
  'https://www.4d4y.com/forum/forumdisplay.php?fid=7',
  'https://sspai.com/feed'
];

(async () => {
  for (const url of targets) {
    try {
      const res = await discover.discover(url);
      const icon = await discover.fetchIconDataUrl(res.iconUrls || [], { timeout: 6000 });
      const mime = icon ? icon.slice(0, icon.indexOf(';')) : '';
      console.log(
        JSON.stringify({
          input: url,
          kind: res.kind,
          name: res.name,
          color: res.adapter.color,
          iconUrls: res.iconUrls,
          icon: icon ? `${mime}, ${Math.round(icon.length / 1024)}KB` : 'NONE'
        })
      );
    } catch (error) {
      console.log(JSON.stringify({ input: url, error: error.message }));
    }
  }
})();
