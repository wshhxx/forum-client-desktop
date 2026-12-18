// 把 localStorage 里 read / history 的 JSON 原文抓出来对照（排查用）
const fs = require('fs');
const path = require('path');

const dir = path.join(process.env.APPDATA || '', 'forum-client', 'Local Storage', 'leveldb');
const files = fs
  .readdirSync(dir)
  .filter((n) => /\.(ldb|log)$/i.test(n))
  .map((n) => path.join(dir, n));

let text = '';
for (const f of files) {
  const buf = fs.readFileSync(f);
  text += buf.toString('utf8') + '\n';
  text += buf.slice(0, buf.length - (buf.length % 2)).toString('utf16le') + '\n';
}

for (const key of ['forum-client:read', 'forum-client:history', 'forum-client:bookmarks']) {
  let i = text.indexOf(key);
  let n = 0;
  while (i >= 0 && n < 3) {
    const slice = text.slice(i, i + 700).replace(/\u0000/g, '·').replace(/[\u0001-\u0008]/g, '');
    console.log(`\n=== ${key} #${n} ===\n${slice}`);
    i = text.indexOf(key, i + 1);
    n += 1;
  }
}
