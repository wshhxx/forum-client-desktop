// 看 4D4Y 列表里的帖子链接长什么样、两次抓取是否有变化（排查用）
const { request } = require('undici');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

async function get(url) {
  const res = await request(url, {
    method: 'GET',
    headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'zh-CN,zh;q=0.9' },
    maxRedirections: 3
  });
  return { status: res.statusCode, body: await res.body.text(), headers: res.headers };
}

(async () => {
  for (const round of [1, 2]) {
    try {
      const { status, body } = await get('https://www.4d4y.com/forum/forumdisplay.php?fid=7');
      const links = [...body.matchAll(/href="(viewthread\.php\?[^"]+)"/g)].map((m) => m[1]);
      const uniq = [...new Set(links)].slice(0, 6);
      console.log(`\n=== 第 ${round} 次抓取 status=${status} 帖子链接数=${uniq.length} ===`);
      uniq.forEach((l) => console.log(l.replace(/&amp;/g, '&')));
      const withSid = links.filter((l) => /sid=/.test(l)).length;
      console.log(`带 sid 的链接: ${withSid}/${links.length}`);
    } catch (e) {
      console.log('抓取失败:', e.message);
    }
  }
})();
