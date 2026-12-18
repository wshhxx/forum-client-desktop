// 看 4D4Y / V2EX 详情页底部分页控件长什么样，决定 topic.next 规则
const { request } = require('undici');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
async function get(url) {
  const res = await request(url, { headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(12000) });
  return { status: res.statusCode, body: await res.body.text() };
}
function showPager(label, body) {
  console.log(`\n=== ${label} ===`);
  const pages = body.match(/<div class="pages"[\s\S]{0,1500}?<\/div>/i);
  console.log(pages ? pages[0].slice(0, 800) : '(无 .pages)');
  const anyNext = [...body.matchAll(/<a[^>]*>[^<]{0,4}(?:下一页|›|»|&gt;)[^<]{0,4}<\/a>/gi)].map((m) => m[0]).slice(0, 5);
  console.log('含下一页的链接:', anyNext.join(' | ') || '(无)');
  const input = body.match(/<input[^>]*page[^>]*>/i);
  console.log('page input:', input ? input[0] : '(无)');
}
(async () => {
  try {
    const list = await get('https://www.4d4y.com/forum/forumdisplay.php?fid=7');
    const links = [...list.body.matchAll(/href="(viewthread\.php\?[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    console.log('4D4Y 列表状态', list.status, '首帖链接:', links[0]);
    if (links[0]) {
      const page1 = await get('https://www.4d4y.com/forum/' + links[0]);
      showPager('4D4Y 详情页 1', page1.body);
      const name = links[0].match(/tid=(\d+)/);
      if (name) {
        const page2 = await get(`https://www.4d4y.com/forum/viewthread.php?tid=${name[1]}&page=2`);
        console.log('page2 status', page2.status, '回复行数', (page2.body.match(/<table id="pid/g) || []).length);
        showPager('4D4Y 详情页 2', page2.body);
      }
    }
  } catch (e) { console.log('4D4Y 失败:', e.message); }
  try {
    const home = await get('https://global.v2ex.co/recent?p=1');
    const t = [...home.body.matchAll(/href="(\/t\/\d+[^"]*)"/g)].map((m) => m[1]);
    console.log('\nV2EX 列表状态', home.status, '首个主题:', t[0]);
    if (t[0]) {
      const p1 = await get('https://global.v2ex.co' + t[0]);
      showPager('V2EX 详情页', p1.body);
    }
  } catch (e) { console.log('V2EX 失败:', e.message); }
})();
