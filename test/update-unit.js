'use strict';

// 更新器纯逻辑单测：版本比较 + 更新目录扫描。
// 不碰 electron（只 require 模块，不用 app/net）。

const fs = require('fs');
const os = require('os');
const path = require('path');
const updater = require('../src/services/updater');

let pass = 0;
let fail = 0;
function ok(name, cond) {
  if (cond) {
    pass += 1;
  } else {
    fail += 1;
    console.log('FAIL ' + name);
  }
}

// --- 版本解析 ---
ok('从文件名取版本', String(updater.versionParts('ForumClient-1.1.25-x64.exe')) === '1,1,25');
ok('从裸版本取', String(updater.versionParts('1.2.3')) === '1,2,3');
ok('无版本返回 null', updater.versionParts('ForumClient-x64.exe') === null);
ok('空值不炸', updater.versionParts(null) === null);

// --- 版本比较（关键在于按数字比，不是按字符串） ---
ok('24 > 9', updater.compareVersion('1.1.24', '1.1.9') === 1);
ok('相同为 0', updater.compareVersion('1.1.25', '1.1.25') === 0);
ok('旧版为 -1', updater.compareVersion('1.1.9', '1.1.10') === -1);
ok('主版本优先', updater.compareVersion('2.0.0', '1.9.9') === 1);
ok('解析失败按相等', updater.compareVersion('abc', '1.0.0') === 0);

// --- 目录扫描 ---
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-update-'));
const big = 1024; // 用 minSize 缩小体积门槛，避免真的写 100MB
fs.writeFileSync(path.join(dir, 'ForumClient-1.1.24-x64.exe'), Buffer.alloc(big));
fs.writeFileSync(path.join(dir, 'ForumClient-1.1.25-installer-fix.exe'), Buffer.alloc(big));
fs.writeFileSync(path.join(dir, 'ForumClient-1.1.26-portable.exe'), Buffer.alloc(big));
fs.writeFileSync(path.join(dir, 'ForumClient-1.1.27-x64.exe'), Buffer.alloc(10)); // 太小，不算
fs.writeFileSync(path.join(dir, 'readme.txt'), Buffer.alloc(big));
fs.mkdirSync(path.join(dir, 'ForumClient-1.1.28-x64.exe')); // 目录，不算

const found = updater.scanDir(dir, { minSize: 100 });
ok('扫到两个安装包', found.length === 2);
ok('排除 portable', !found.some((item) => /portable/i.test(item.file)));
ok('排除过小文件', !found.some((item) => item.version === '1.1.27'));
ok('排除同名目录', !found.some((item) => item.version === '1.1.28'));
ok('版本解析正确', found.map((item) => item.version).sort().join(',') === '1.1.24,1.1.25');

const sorted = found.sort((a, b) => updater.compareVersion(b.version, a.version));
ok('最高版本排最前', sorted[0].version === '1.1.25');

ok('目录不存在返回空', updater.scanDir(path.join(dir, 'nope')).length === 0);

// --- check()：挑最高版本、且必须高于当前版本 ---
(async () => {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-update2-'));
  fs.writeFileSync(path.join(dir2, 'ForumClient-1.1.24-x64.exe'), Buffer.alloc(200));
  fs.writeFileSync(path.join(dir2, 'ForumClient-1.1.26-x64.exe'), Buffer.alloc(200));
  fs.writeFileSync(path.join(dir2, 'ForumClient-1.1.30-portable.exe'), Buffer.alloc(200));

  // 单测里没有 electron：check 用 options.current 顶替 app.getVersion()
  const info = await updater.check({ current: '1.1.24', feed: dir2, minSize: 100 });
  ok('挑出最高版本', info.latest === '1.1.26');
  ok('认得出有更新', info.hasUpdate === true);
  ok('给出本地文件', /ForumClient-1\.1\.26-x64\.exe$/.test(info.file));

  const same = await updater.check({ current: '1.1.26', feed: dir2, minSize: 100 });
  ok('同版本不算更新', same.hasUpdate === false);
  ok('同版本 latest 等于当前', same.latest === '1.1.26');

  const newer = await updater.check({ current: '1.1.40', feed: dir2, minSize: 100 });
  ok('比源里都新就不更新', newer.hasUpdate === false);

  fs.rmSync(dir2, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });

  console.log(`\n${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
