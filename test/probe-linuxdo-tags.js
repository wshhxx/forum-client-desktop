'use strict';
const { app, net, session } = require('electron');
const adapter = require('../src/adapters/linuxdo');

function get(url, ses) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, session: ses, useSessionCookies: true });
    req.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36');
    req.setHeader('Accept', 'application/json');
    let body = '';
    const timer = setTimeout(() => reject(new Error('timeout')), 30000);
    req.on('response', (res) => { res.on('data', (c) => (body += c.toString('utf8'))); res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, body }); }); });
    req.on('error', reject);
    req.end();
  });
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: adapter.doh.providers });
  const ses = session.fromPartition(adapter.partition || 'persist:forum-linuxdo');
  try {
    const r = await get('https://linux.do/tags.json?limit=400', ses);
    const data = JSON.parse(r.body);
    const groups = (data.extras && data.extras.tag_groups) || [];
    console.log('GROUP NAMES', groups.map((g) => `${g.id}:${g.name}(${g.tags.length})`).join(' | '));
    // 标签组里也找一遍
    const all = [];
    for (const g of groups) for (const t of g.tags || []) all.push({ group: g.name, ...t });
    console.log('GROUP TAGS', all.map((t) => `${t.group}/${t.name}`).join(' | '));

    // 试探中文 slug 的标签是否存在
    for (const name of ['精华神贴', '原创', '精华', '神贴']) {
      const u = `https://linux.do/tag/${encodeURIComponent(name)}.json`;
      try {
        const res = await get(u, ses);
        let info = '';
        try {
          const j = JSON.parse(res.body);
          info = `topics=${(j.topic_list && j.topic_list.topics || []).length}`;
        } catch (_) { info = res.body.slice(0, 80).replace(/\s+/g, ' '); }
        console.log('TAG', name, res.status, info);
      } catch (e) { console.log('TAG', name, 'ERR', e.message); }
    }
  } catch (error) { console.log('ERR', error.message); }
  app.exit(0);
});
