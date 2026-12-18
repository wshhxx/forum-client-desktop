const ht = require('../src/services/hupu-topic');
const adapter = require('../src/adapters/hupu');
const UA = { 'User-Agent': adapter.userAgent };
const get = async (u) => (await fetch(u, { headers: UA })).text();
(async () => {
  const p1 = ht.parseTopic(await get('https://bbs.hupu.com/644135998.html'), adapter, 'https://bbs.hupu.com/644135998.html');
  const p2direct = ht.parseTopic(await get('https://bbs.hupu.com/644135998-2.html'), adapter, 'https://bbs.hupu.com/644135998-2.html');
  console.log('第1页 base', p1.floorBase, '楼层', p1.replies[0].floor, '→', p1.replies.at(-1).floor);
  console.log('第2页 base', p2direct.floorBase, '楼层', p2direct.replies[0].floor, '→', p2direct.replies.at(-1).floor);

  // 模拟渲染层追加：按 ts 合并 + 重排
  const more = ht.parseMore(await get('https://bbs.hupu.com/644135998-2.html'), adapter, 'https://bbs.hupu.com/644135998-2.html');
  const known = new Set(p1.replies.map((r) => String(r.key)));
  const fresh = more.replies.filter((r) => !known.has(String(r.key)));
  const merged = p1.replies.concat(fresh).sort((a, b) => a.ts - b.ts);
  const floorByKey = new Map();
  merged.forEach((r, i) => { r.floor = String(2 + i); floorByKey.set(String(r.key), r.floor); });
  const badTo = merged.filter((r) => r.parentKey && !floorByKey.has(String(r.parentKey))).length;

  let asc = true;
  for (let i = 1; i < merged.length; i++) if (merged[i].ts < merged[i - 1].ts) { asc = false; break; }
  const dup = merged.length !== new Set(merged.map((r) => r.key)).size;
  console.log('合并后', merged.length, '条 | 时间递增', asc, '| 有重复', dup, '| 孤儿父层', badTo);
  console.log('新加进来的第一条原属第2页，现在落在', merged.find((r) => fresh.includes(r))?.floor, '楼');
})();
