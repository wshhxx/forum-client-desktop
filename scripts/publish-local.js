'use strict';

// 把刚打好的安装包丢进「更新目录」，老版本下次启动就能自己发现并升级。
// 用法：npm run dist && npm run publish

const fs = require('fs');
const os = require('os');
const path = require('path');
const pkg = require('../package.json');

const root = path.join(__dirname, '..');
const source = path.join(root, 'dist', `ForumClient-${pkg.version}-x64.exe`);
const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const updates = path.join(appData, 'forum-client', 'updates');

if (!fs.existsSync(source)) {
  console.error(`没找到安装包：${source}\n先跑 npm run dist`);
  process.exit(1);
}

fs.mkdirSync(updates, { recursive: true });

const dest = path.join(updates, path.basename(source));
fs.copyFileSync(source, dest);

// 只留最近三份，免得更新目录越攒越大
const all = fs
  .readdirSync(updates)
  .filter((name) => /^ForumClient-\d+\.\d+\.\d+.*\.exe$/i.test(name) && !/portable/i.test(name))
  .map((name) => ({ name, time: fs.statSync(path.join(updates, name)).mtimeMs }))
  .sort((a, b) => b.time - a.time);

for (const item of all.slice(3)) {
  fs.rmSync(path.join(updates, item.name), { force: true });
}

console.log(`已发布 ${pkg.version} → ${dest}`);
console.log('已安装的旧版本启动后会自动发现这个包。');
