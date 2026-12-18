'use strict';

// 自动更新：不依赖任何服务器，也不需要 GitHub。
// 约定：把新版本的安装包（形如 ForumClient-1.1.25-x64.exe）放进「更新目录」，
// 老版本启动后自己发现、静默装、装完自动拉起新版本。
// 更新目录默认 %APPDATA%\forum-client\updates；也可以在 userData\update.json 里
// 写 {"feed": "D:\\Updates"} 或 {"feed": "https://example.com/forum"} 换源。

const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');
const { spawn } = require('child_process');

// 小于这个体积的一定不是安装包（防呆，避免把零碎文件当更新）
const MIN_INSTALLER_SIZE = 20 * 1024 * 1024;

function versionParts(text) {
  const m = String(text == null ? '' : text).match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

// 返回 1 / 0 / -1；解析不出来的按 0 处理
function compareVersion(a, b) {
  const x = versionParts(a);
  const y = versionParts(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  }
  return 0;
}

function updatesDir() {
  return path.join(app.getPath('userData'), 'updates');
}

function configPath() {
  return path.join(app.getPath('userData'), 'update.json');
}

function readConfig() {
  try {
    const data = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch (_) {
    return {};
  }
}

// 目录源：文件名里带版本号、体积够大的 exe 才算候选；portable 版不能用来自动更新
function scanDir(dir, options = {}) {
  const minSize = Number(options.minSize) || MIN_INSTALLER_SIZE;
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (_) {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (!/\.exe$/i.test(name)) continue;
    if (/portable/i.test(name)) continue;
    const parts = versionParts(name);
    if (!parts) continue;
    const file = path.join(dir, name);
    let size = 0;
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      size = stat.size;
    } catch (_) {
      continue;
    }
    if (size < minSize) continue;
    out.push({ file, version: parts.join('.'), size, feed: dir });
  }
  return out;
}

function httpGet(url, timeout = 8000) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = net.request(url);
    } catch (err) {
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      try {
        req.abort();
      } catch (_) {
        // 已经结束
      }
      reject(new Error('请求超时'));
    }, timeout);
    req.on('response', (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        clearTimeout(timer);
        resolve({ status: res.statusCode, body: Buffer.concat(chunks) });
      });
      res.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end();
  });
}

function httpDownload(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = net.request(url);
    } catch (err) {
      reject(err);
      return;
    }
    req.on('response', (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`下载失败（HTTP ${res.statusCode}）`));
        return;
      }
      const total = Number(res.headers['content-length'] || 0);
      const out = fs.createWriteStream(dest);
      let done = 0;
      res.on('data', (chunk) => {
        done += chunk.length;
        out.write(chunk);
        if (typeof onProgress === 'function') onProgress({ done, total });
      });
      res.on('end', () => {
        out.end(() => resolve({ file: dest, size: done }));
      });
      out.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

// http 源：读 <feed>/latest.json = {"version":"1.1.25","file":"ForumClient-1.1.25-x64.exe","notes":"..."}
async function checkHttp(feed) {
  const base = feed.replace(/\/+$/, '');
  const res = await httpGet(`${base}/latest.json`);
  if (res.status !== 200) return null;
  let meta;
  try {
    meta = JSON.parse(res.body.toString('utf8'));
  } catch (_) {
    return null;
  }
  const version = versionParts(meta.version);
  if (!version || !meta.file) return null;
  const fileName = path.basename(String(meta.file));
  return {
    version: version.join('.'),
    file: '',
    url: /^https?:/i.test(meta.file) ? meta.file : `${base}/${fileName}`,
    size: Number(meta.size || 0),
    notes: meta.notes || '',
    feed
  };
}

async function check(options = {}) {
  const current = options.current || app.getVersion();
  const config = readConfig();
  const feeds = [];
  if (options.feed) feeds.push(String(options.feed));
  else if (config.feed) feeds.push(String(config.feed));
  try {
    feeds.push(updatesDir());
  } catch (_) {
    // 没有 electron 的环境（单测）只跑显式给的 feed
  }

  const found = [];
  for (const feed of feeds) {
    if (/^https?:/i.test(feed)) {
      try {
        const remote = await checkHttp(feed);
        if (remote) found.push(remote);
      } catch (_) {
        // 单个源失败不影响其它源
      }
    } else {
      found.push(...scanDir(feed, { minSize: options.minSize }));
    }
  }

  const newer = found
    .filter((item) => compareVersion(item.version, current) > 0)
    .sort((a, b) => compareVersion(b.version, a.version));

  const best = newer[0] || null;
  let dir = '';
  try {
    dir = updatesDir();
  } catch (_) {
    // 单测环境
  }
  return {
    current,
    latest: best ? best.version : current,
    hasUpdate: Boolean(best),
    size: best ? best.size : 0,
    notes: best ? best.notes || '' : '',
    feed: best ? best.feed || '' : '',
    // file 为空表示要走 url 下载
    file: best ? best.file || '' : '',
    url: best ? best.url || '' : '',
    dir
  };
}

// 告诉安装器「这次该装到哪」：写进 HKCU，安装器的 customInit 会读它，
// 避免从 D 盘升级时被默认逻辑装到 C 盘去。
function rememberInstallDir() {
  return new Promise((resolve) => {
    let dir = '';
    try {
      dir = path.dirname(app.getPath('exe'));
    } catch (_) {
      resolve('');
      return;
    }
    try {
      const child = spawn('reg.exe', [
        'add',
        'HKCU\\Software\\forum-client',
        '/v',
        'InstallDir',
        '/t',
        'REG_SZ',
        '/d',
        dir,
        '/f'
      ], { windowsHide: true, stdio: 'ignore' });
      child.on('exit', () => resolve(dir));
      child.on('error', () => resolve(''));
    } catch (_) {
      resolve('');
    }
  });
}

// 静默安装：/S 全静默，--force-run 装完自动把新版本拉起来。
// 装在 Program Files 时要管理员权限，安装器自己会弹一次 UAC。
async function install(target) {
  if (!target || !/\.exe$/i.test(target)) throw new Error('更新包无效');
  const stat = fs.statSync(target);
  if (!stat.isFile() || stat.size < MIN_INSTALLER_SIZE) throw new Error('更新包不完整');

  await rememberInstallDir();

  const child = spawn(target, ['/S', '--force-run'], {
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
  return child.pid || 0;
}

// http 源才需要先下载；目录源直接返回本地文件
async function prepare(info, onProgress) {
  if (!info || !info.hasUpdate) return info;
  if (info.file) return info;
  if (!info.url) throw new Error('更新源没给出文件');
  const dir = updatesDir();
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `ForumClient-${info.latest}-x64.exe`);
  await httpDownload(info.url, dest, onProgress);
  return { ...info, file: dest };
}

module.exports = {
  compareVersion,
  versionParts,
  scanDir,
  check,
  prepare,
  install,
  rememberInstallDir,
  updatesDir,
  MIN_INSTALLER_SIZE
};
