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

// 默认从 GitHub Releases 查最新版：别人从 Release 下载安装后，也能收到后续更新。
// 旧的本地更新目录 / update.json 自定义源仍然保留，几路来源一起挑版本最高的。
const DEFAULT_REPO = 'wshhxx/forum-client-desktop';
const GITHUB_API = 'https://api.github.com';
const UA = 'Forum-Client';
const GITHUB_TTL = 30 * 1000;
let githubCache = { key: '', at: 0, value: null };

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

// tag_name 可能是 v1.1.31-manage 这类带后缀的格式，只取 x.y.z
function cleanTag(tag) {
  const m = String(tag == null ? '' : tag).match(/(\d+)\.(\d+)\.(\d+)/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : '';
}

// 从 Release 资产里挑 Windows 安装版：
// 排除 portable（不能自我覆盖升级）和 blockmap，优先标准命名 ForumClient-x.y.z-x64.exe
function pickReleaseAsset(assets) {
  const list = (Array.isArray(assets) ? assets : []).filter(
    (asset) => asset && asset.name && asset.browser_download_url
  );
  const installers = list.filter(
    (asset) => /\.exe$/i.test(asset.name) && !/portable/i.test(asset.name) && !/blockmap/i.test(asset.name)
  );
  const exact = installers.find((asset) => /^ForumClient-\d+\.\d+\.\d+-x64\.exe$/i.test(asset.name));
  if (exact) return exact;
  const x64 = installers.find((asset) => /(?:^|[-_.])x64(?:[-_.]|\.)\w*\.exe$/i.test(asset.name));
  return x64 || installers[0] || null;
}

// GitHub /releases/latest 的响应 → 更新候选；纯函数，方便单测
function parseRelease(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch (_) {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || data.draft || data.prerelease) return null;
  const version = cleanTag(data.tag_name || data.name);
  if (!version) return null;
  const asset = pickReleaseAsset(data.assets);
  if (!asset) return null;
  return {
    version,
    file: '',
    url: asset.browser_download_url,
    assetName: asset.name,
    size: Number(asset.size || 0),
    notes: String(data.body || '').trim(),
    htmlUrl: data.html_url || '',
    source: 'github',
    feed: 'github'
  };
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

function httpGet(url, timeout = 8000, headers = {}) {
  return new Promise((resolve, reject) => {
    let req;
    try {
      req = net.request(url);
    } catch (err) {
      reject(err);
      return;
    }
    try {
      req.setHeader('User-Agent', UA);
      for (const [key, value] of Object.entries(headers || {})) req.setHeader(key, value);
    } catch (_) {
      // 个别环境不允许改头，按默认请求继续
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
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      try {
        fs.rmSync(dest, { force: true });
      } catch (_) {
        // 清理半截文件失败不影响报错
      }
      reject(err);
    };
    let req;
    try {
      req = net.request(url);
    } catch (err) {
      fail(err);
      return;
    }
    try {
      req.setHeader('User-Agent', UA);
      req.setHeader('Accept', 'application/octet-stream');
    } catch (_) {
      // 忽略
    }
    req.on('response', (res) => {
      if (res.statusCode !== 200) {
        res.on('data', () => {});
        res.on('end', () => fail(new Error(`下载失败（HTTP ${res.statusCode}）`)));
        res.on('error', () => fail(new Error(`下载失败（HTTP ${res.statusCode}）`)));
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
        out.end(() => {
          if (settled) return;
          settled = true;
          resolve({ file: dest, size: done });
        });
      });
      res.on('error', fail);
      out.on('error', fail);
    });
    req.on('error', fail);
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
    source: 'http',
    feed
  };
}

// 备用通道：api.github.com 被限流（403/429）或所在网络访问不到时，
// 直接请求 github.com/<repo>/releases/latest，从 302 跳转地址里拿 tag。
// Release 资产按 CI 的固定命名拼出来（ForumClient-x.y.z-x64.exe）。
function parseLatestRedirect(location, repo) {
  const name = String(repo || DEFAULT_REPO);
  const m = String(location == null ? '' : location).match(/\/releases\/tag\/([^/?#]+)/i);
  if (!m) return null;
  let tag = m[1];
  try {
    tag = decodeURIComponent(tag);
  } catch (_) {
    // 保持原样
  }
  const version = cleanTag(tag);
  if (!version) return null;
  const assetName = `ForumClient-${version}-x64.exe`;
  return {
    version,
    file: '',
    url: `https://github.com/${name}/releases/download/${encodeURIComponent(tag)}/${assetName}`,
    assetName,
    size: 0,
    notes: '',
    htmlUrl: `https://github.com/${name}/releases/tag/${encodeURIComponent(tag)}`,
    source: 'github',
    feed: `github:${name}`
  };
}

function checkGitHubHtml(repo, options = {}) {
  const name = String(repo || DEFAULT_REPO);
  if (typeof net === 'undefined' || !net || typeof net.request !== 'function') return Promise.resolve(null);
  const timeout = Number(options.timeout) || 8000;
  return new Promise((resolve) => {
    let settled = false;
    let req;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    try {
      req = net.request({ url: `https://github.com/${name}/releases/latest`, redirect: 'manual' });
    } catch (_) {
      resolve(null);
      return;
    }
    try {
      req.setHeader('User-Agent', UA);
      req.setHeader('Accept', 'text/html');
    } catch (_) {
      // 忽略
    }
    const timer = setTimeout(() => {
      try {
        req.abort();
      } catch (_) {
        // 已经结束
      }
      done(null);
    }, timeout);
    req.on('redirect', (_statusCode, _method, redirectUrl) => {
      try {
        req.abort();
      } catch (_) {
        // 已经结束
      }
      done(parseLatestRedirect(redirectUrl, name));
    });
    req.on('response', (res) => {
      // 没发生跳转（例如被带到登录页/错误页）就不算数
      res.on('data', () => {});
      res.on('end', () => done(null));
      res.on('error', () => done(null));
    });
    req.on('error', () => done(null));
    req.end();
  });
}

// GitHub Releases 最新版：别人从 GitHub 下载安装后也能在应用里看到更新。
async function checkGitHub(repo, options = {}) {
  const name = String(repo || DEFAULT_REPO);
  if (typeof net === 'undefined' || !net || typeof net.request !== 'function') return null;
  const now = Date.now();
  if (!options.force && githubCache.key === name && now - githubCache.at < GITHUB_TTL) {
    return githubCache.value;
  }
  const base = String(options.apiBase || GITHUB_API).replace(/\/+$/, '');
  const url = `${base}/repos/${name}/releases/latest`;
  let parsed = null;
  try {
    const res = await httpGet(url, Number(options.timeout) || 8000, {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Cache-Control': 'no-cache'
    });
    if (res.status === 200) parsed = parseRelease(res.body.toString('utf8'));
  } catch (_) {
    parsed = null;
  }
  // 正式环境（没指定 apiBase）下 API 拿不到结果时改走 302 跳转通道
  if (!parsed && options.htmlFallback !== false && !options.apiBase) {
    try {
      parsed = await checkGitHubHtml(name, options);
    } catch (_) {
      parsed = null;
    }
  }
  if (parsed) parsed.feed = `github:${name}`;
  // 只缓存成功的结果；失败不缓存，留给下一次重试
  if (parsed) githubCache = { key: name, at: now, value: parsed };
  return parsed;
}

async function check(options = {}) {
  let current = options.current;
  if (!current) {
    try {
      current = app.getVersion();
    } catch (_) {
      current = '0.0.0';
    }
  }
  const config = readConfig();
  const feeds = [];
  if (options.feed) feeds.push(String(options.feed));
  else {
    if (config.feed) feeds.push(String(config.feed));
    try {
      feeds.push(updatesDir());
    } catch (_) {
      // 没有 electron 的环境（单测）只跑显式给的 feed
    }
    // 默认同时查 GitHub Releases；update.json 写 "github": false 可以关掉
    if (options.github !== false && config.github !== false) {
      feeds.push(`github:${String(config.repo || DEFAULT_REPO)}`);
    }
  }

  const found = [];
  // 远端源（http 更新源 / GitHub）这次是否尝试过、是否连上：
  // 主进程据此决定「没连上就退避重试」，本地目录源不受影响
  let remoteTried = false;
  let remoteOk = false;
  for (const feed of feeds) {
    if (/^https?:/i.test(feed)) {
      remoteTried = true;
      try {
        const remote = await checkHttp(feed);
        if (remote) {
          remoteOk = true;
          found.push(remote);
        }
      } catch (_) {
        // 单个源失败不影响其它源
      }
    } else if (/^github:/i.test(feed)) {
      remoteTried = true;
      try {
        const remote = await checkGitHub(feed.slice(7), {
          apiBase: options.apiBase,
          timeout: options.timeout,
          force: Boolean(options.force),
          htmlFallback: options.htmlFallback
        });
        if (remote) {
          remoteOk = true;
          found.push(remote);
        }
      } catch (_) {
        // GitHub 不通（被墙/限流）时静默跳过，本地目录源照常工作
      }
    } else {
      for (const item of scanDir(feed, { minSize: options.minSize })) {
        found.push({ ...item, source: 'dir' });
      }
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
    source: best ? best.source || '' : '',
    assetName: best ? best.assetName || '' : '',
    htmlUrl: best ? best.htmlUrl || '' : '',
    remoteTried,
    remoteOk,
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
  const got = await httpDownload(info.url, dest, onProgress);
  if (!got || got.size < MIN_INSTALLER_SIZE) {
    try {
      fs.rmSync(dest, { force: true });
    } catch (_) {
      // 忽略
    }
    throw new Error('更新包下载不完整，请稍后重试');
  }
  return { ...info, file: dest };
}

module.exports = {
  compareVersion,
  versionParts,
  cleanTag,
  pickReleaseAsset,
  parseRelease,
  parseLatestRedirect,
  checkGitHub,
  checkGitHubHtml,
  scanDir,
  check,
  prepare,
  install,
  rememberInstallDir,
  updatesDir,
  DEFAULT_REPO,
  MIN_INSTALLER_SIZE
};
