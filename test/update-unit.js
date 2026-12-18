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

// --- GitHub Releases 解析 ---
ok('tag 去前缀取版本', updater.cleanTag('v1.1.31-manage') === '1.1.31');
ok('tag 无版本返回空串', updater.cleanTag('nightly') === '');

const release = updater.parseRelease(
  JSON.stringify({
    tag_name: 'v1.2.0-customforum',
    draft: false,
    prerelease: false,
    html_url: 'https://github.com/wshhxx/forum-client-desktop/releases/tag/v1.2.0-customforum',
    body: '修复问题\n新增功能',
    assets: [
      { name: 'ForumClient-1.2.0-portable-x64.exe', browser_download_url: 'https://example.com/portable.exe', size: 10 },
      { name: 'ForumClient-1.2.0-x64.exe.blockmap', browser_download_url: 'https://example.com/x.blockmap', size: 5 },
      { name: 'ForumClient-1.2.0-x64.exe', browser_download_url: 'https://example.com/ForumClient-1.2.0-x64.exe', size: 100 }
    ]
  })
);
ok('解析 GitHub Release 版本', release && release.version === '1.2.0');
ok('只选非 portable 安装包', release && release.assetName === 'ForumClient-1.2.0-x64.exe' && /ForumClient-1\.2\.0-x64\.exe$/.test(release.url));
ok('带下来发布说明与来源', release && /修复问题/.test(release.notes) && release.source === 'github');
ok(
  'draft / prerelease 忽略',
  updater.parseRelease({ tag_name: 'v1.2.0', prerelease: true, assets: [] }) === null &&
    updater.parseRelease({ tag_name: 'v1.2.0', draft: true, assets: [] }) === null
);
ok(
  '没有可用的 exe 资产返回 null',
  updater.parseRelease({ tag_name: 'v1.2.0', assets: [{ name: 'source.zip', browser_download_url: 'u' }] }) === null
);
ok('非法 JSON 返回 null', updater.parseRelease('not-json') === null);
ok('候选资产兜底跳过 portable', (() => {
  const hit = updater.pickReleaseAsset([
    { name: 'ForumClient-1.2.0-portable-x64.exe', browser_download_url: 'p' },
    { name: 'ForumClient-setup-x64.exe', browser_download_url: 'x' }
  ]);
  return hit && hit.name === 'ForumClient-setup-x64.exe';
})());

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
  ok('目录源标记 source=dir', info.source === 'dir' && info.htmlUrl === '' && info.url === '');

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
