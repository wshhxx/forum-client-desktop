// 读 leveldb 里的 localStorage（只用来排查已读键长什么样，不参与打包）
const fs = require('fs');
const path = require('path');

const dir = path.join(process.env.APPDATA || '', 'forum-client', 'Local Storage', 'leveldb');
if (!fs.existsSync(dir)) {
  console.log('无 leveldb 目录:', dir);
  process.exit(0);
}

const files = fs
  .readdirSync(dir)
  .filter((n) => /\.(ldb|log)$/i.test(n))
  .map((n) => path.join(dir, n));

const chunks = [];
for (const f of files) {
  const buf = fs.readFileSync(f);
  // leveldb 里的 UTF-16 值按双字节存放，两种解码都扫一遍，只抓看得懂的片段
  chunks.push(buf.toString('utf8'));
  chunks.push(buf.slice(0, buf.length - (buf.length % 2)).toString('utf16le').replace(/\u0000/g, '\n'));
}
const text = chunks.join('\n');

const urls = new Set();
const re = /https?:\/\/[^\s"'\\\u0000-\u001f]{6,200}/g;
let m;
while ((m = re.exec(text))) urls.add(m[0]);
const list = [...urls];
console.log('总 URL 片段:', list.length);
console.log('--- 前 40 ---');
list.slice(0, 40).forEach((u) => console.log(u));
console.log('--- 带 # 或 ?p= / &page 的 ---');
list
  .filter((u) => u.includes('#') || /[?&](p|page)=\d/.test(u))
  .slice(0, 25)
  .forEach((u) => console.log(u));
console.log('--- 关键键名出现次数 ---');
for (const k of ['forum-client:read', 'forum-client:history', 'forum-client:bookmarks']) {
  console.log(k, text.split(k).length - 1);
}
