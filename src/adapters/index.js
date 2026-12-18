'use strict';

const fs = require('fs');
const path = require('path');
const settings = require('../services/settings');

const builtin = [
  require('./v2ex'),
  require('./4d4y'),
  require('./nga'),
  require('./hupu'),
  require('./linuxdo'),
  require('./zhihu')
];
const BUILTIN_IDS = new Set(builtin.map((item) => item.id));
let cache = null;

// 用户数据目录：Electron 里走 app.getPath('userData')；
// 单测等无 Electron 环境用 FC_USER_DATA 指定，避免依赖 app 模块。
function userDataDir() {
  return settings.userDataDir();
}

function userDir() {
  return path.join(userDataDir(), 'adapters');
}

// 首次启动时把示例配置放到用户目录，供“添加论坛”按钮直接打开。
function ensureUserAdaptersDir() {
  const dir = userDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'my-forum.json.example');
  if (!fs.existsSync(target)) {
    try {
      fs.copyFileSync(path.join(__dirname, '../../config/adapters/_template.json'), target);
    } catch (_) {
      // 示例文件复制失败不影响内置论坛使用
    }
  }
  // DoH 端点示例：改成自己网络可达的地址后重启客户端即可生效。
  const dohExample = path.join(dir, 'doh.json.example');
  if (!fs.existsSync(dohExample)) {
    try {
      fs.copyFileSync(path.join(__dirname, '../../config/doh.json.example'), dohExample);
    } catch (_) {
      // 忽略
    }
  }
  return dir;
}

function normalize(raw) {
  if (!raw || raw.enabled === false || !raw.id || !raw.name || !raw.homeUrl) return null;

  let hosts = Array.isArray(raw.hosts) ? raw.hosts : [];
  if (hosts.length === 0) {
    try {
      hosts = [new URL(raw.baseUrl || raw.homeUrl).hostname];
    } catch (_) {
      return null;
    }
  }

  return {
    id: String(raw.id),
    name: String(raw.name),
    // 可选：顶栏色点、大厅卡片、标签高亮用的签名色，留空则按 id 自动取
    color: typeof raw.color === 'string' ? raw.color : '',
    // 可选：大厅卡片上的一句话介绍
    desc: typeof raw.desc === 'string' ? raw.desc : '',
    // 可选：大厅卡片上的 logo（相对 renderer/ 的路径），留空回退成首字母方块
    logo: typeof raw.logo === 'string' ? raw.logo : '',
    baseUrl: raw.baseUrl || raw.homeUrl,
    homeUrl: raw.homeUrl,
    // 登录态下使用的首页，留空则沿用 homeUrl
    authHomeUrl: typeof raw.authHomeUrl === 'string' ? raw.authHomeUrl : '',
    homeRequiresAuth: Boolean(raw.homeRequiresAuth),
    topicPath: raw.topicPath || '/t/',
    userAgent: typeof raw.userAgent === 'string' ? raw.userAgent : '',
    format: raw.format || '',
    render: raw.render || '',
    // 抓取通道：'chromium' 走浏览器网络栈（支持 ECH），留空走 Node 请求器。
    // linux.do 这类明文 SNI 被重置的站点必须用它。
    network: raw.network === 'chromium' ? 'chromium' : '',
    hosts,
    doh:
      raw.doh && typeof raw.doh === 'object'
        ? {
            enabled: Boolean(raw.doh.enabled),
            provider: raw.doh.provider || '',
            // 多个备用端点：ECH 依赖 DoH，单个端点慢一次就连不上
            providers: Array.isArray(raw.doh.providers)
              ? raw.doh.providers.filter((item) => typeof item === 'string' && /^https:\/\//i.test(item))
              : [],
            hosts: Array.isArray(raw.doh.hosts) ? raw.doh.hosts : hosts
          }
        : null,
    tabs: Array.isArray(raw.tabs)
      ? raw.tabs.filter((tab) => tab && tab.label && tab.url)
      : [],
    list: raw.list && typeof raw.list === 'object' ? raw.list : null,
    topic: raw.topic && typeof raw.topic === 'object' ? raw.topic : null,
    // 接口型站点（Discourse）常常只返回分类 id，可在这里把 id 映射成显示名
    nodeNames:
      raw.nodeNames && typeof raw.nodeNames === 'object' ? raw.nodeNames : null,
    auth:
      raw.auth && typeof raw.auth === 'object'
        ? {
            enabled: Boolean(raw.auth.enabled),
            loginUrl: raw.auth.loginUrl || '',
            cookiePattern: raw.auth.cookiePattern || '',
            // Cookie 值命中该正则视为游客（如 NGA 的 guestXXXX）
            cookieReject: raw.auth.cookieReject || '',
            // 登录 Cookie 的最短长度（过滤空值/占位值）
            cookieMinLength: Number(raw.auth.cookieMinLength) || 0,
            // 登录态以页面为准：{ url, loggedIn, loggedOut } 均为正则字符串
            verify:
              raw.auth.verify && raw.auth.verify.url
                ? {
                    url: raw.auth.verify.url,
                    loggedIn: raw.auth.verify.loggedIn || '',
                    loggedOut: raw.auth.verify.loggedOut || '',
                    // 接口型探针通常校验来源，探测时带上 Referer
                    referer: raw.auth.verify.referer || '',
                    // 探测地址返回 401/403 直接视为未登录（接口型探针）
                    statusLoggedOut: Boolean(raw.auth.verify.statusLoggedOut)
                  }
                : null
          }
        : { enabled: false, loginUrl: '', cookiePattern: '', cookieReject: '', verify: null },
    profile:
      raw.profile && typeof raw.profile === 'object' && raw.profile.url
        ? {
            url: raw.profile.url,
            // json: true 表示 url 返回的是站内接口的 JSON，name/avatar/uid 写点号路径
            json: Boolean(raw.profile.json),
            name: raw.profile.name || '',
            avatar: raw.profile.avatar || '',
            uid: raw.profile.uid || '',
            uidCookie: raw.profile.uidCookie || ''
          }
        : null,
    authWallMessage: typeof raw.authWallMessage === 'string' ? raw.authWallMessage : '',
    loginSize:
      raw.loginSize && typeof raw.loginSize === 'object'
        ? { width: Number(raw.loginSize.width) || 0, height: Number(raw.loginSize.height) || 0 }
        : null,
    partition: raw.partition || `persist:forum-${raw.id}`
  };
}

function loadJsonAdapters(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      try {
        return normalize(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean);
}

// 按用户设置调整适配器：目前只影响 linux.do 是否走内置 DoH + ECH 通道。
// 关闭后 doh 置空，所有 `doh.configured(adapter)` 的判断自然失效：
// 不预热、不切 Chromium 安全 DNS、不挂 doh.json 里的代理，
// 但保留 network: 'chromium'，仍然用 Chromium 网络栈（跟随系统代理/VPN）和分区 Cookie。
function applyUserSettings(adapter) {
  if (adapter.id !== 'linuxdo') return adapter;
  if (!adapter.doh) return adapter;
  const state = settings.getAll();
  if (state.linuxdoBuiltinProxy) return adapter;
  return Object.assign({}, adapter, { doh: null });
}

function getAdapters() {
  if (cache) return cache;
  const hidden = new Set(settings.hiddenForums());
  const map = new Map();
  const userAdapters = loadJsonAdapters(userDir()).map((adapter) =>
    Object.assign(adapter, { custom: true })
  );
  const sources = [
    ...builtin,
    ...loadJsonAdapters(path.join(__dirname, '../../config/adapters')),
    ...userAdapters
  ];
  for (const adapter of sources) {
    if (!adapter || map.has(adapter.id)) continue;
    // 被用户从大厅移除的内置论坛：配置文件还在，只是不再出现；
    // 以后版本更新内置配置也不用担心把它“复活”。
    if (hidden.has(adapter.id) && isBuiltinId(adapter.id)) continue;
    map.set(adapter.id, applyUserSettings(adapter));
  }
  cache = Array.from(map.values());
  return cache;
}

function getAdapter(id) {
  return getAdapters().find((adapter) => adapter.id === id) || null;
}

// 保存/删除自定义论坛后清缓存，下一次 getAdapters 就会重新读用户目录。
function reloadAdapters() {
  cache = null;
}

function isBuiltinId(id) {
  return BUILTIN_IDS.has(String(id || ''));
}

// 保存一份自定义适配器到用户目录（同 id 覆盖）。内置论坛禁止覆盖。
function saveUserAdapter(raw) {
  const adapter = normalize(raw);
  if (!adapter) throw new Error('论坛配置不完整（至少需要 id、name、homeUrl）');
  if (isBuiltinId(adapter.id)) throw new Error('不能覆盖内置论坛');
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,48}$/.test(adapter.id)) throw new Error('论坛标识只能包含字母、数字、短横线和下划线');

  const dir = userDir();
  fs.mkdirSync(dir, { recursive: true });
  const out = Object.assign({}, adapter);
  delete out.custom;
  fs.writeFileSync(path.join(dir, `${adapter.id}.json`), `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  reloadAdapters();
  return adapter;
}

// 删除自定义适配器：按 id 扫描用户目录里的 JSON 文件（文件名不一定等于 id）。
function removeUserAdapter(id) {
  if (isBuiltinId(id)) throw new Error('内置论坛不能删除');
  const dir = userDir();
  if (!fs.existsSync(dir)) return false;
  let removed = false;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(dir, file);
    try {
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (raw && String(raw.id) === String(id)) {
        fs.unlinkSync(full);
        removed = true;
      }
    } catch (_) {
      // 损坏的配置跳过
    }
  }
  if (removed) reloadAdapters();
  return removed;
}

// 移除内置论坛：不删代码，只在 settings.json 里记一笔，下次加载时跳过它。
// 这样用户能把内置的六个也一起删干净，又不会因为版本升级而“复活”。
function hideBuiltinAdapter(id) {
  const key = String(id || '');
  if (!isBuiltinId(key)) throw new Error('只有内置论坛可以用隐藏方式移除');
  const changed = settings.hideForum(key);
  if (changed) reloadAdapters();
  return changed;
}

// 恢复被移除的内置论坛；不传 id 就全部恢复。返回被恢复的 id 列表。
function restoreBuiltinAdapters(ids) {
  const restored = settings.restoreForums(ids);
  if (restored.length) reloadAdapters();
  return restored;
}

// 被移除的内置论坛列表（供设置页展示“恢复”入口），带名称。
function hiddenAdapters() {
  const hidden = new Set(settings.hiddenForums());
  return builtin
    .filter((adapter) => hidden.has(adapter.id))
    .map((adapter) => ({ id: adapter.id, name: adapter.name, color: adapter.color || '' }));
}

// 全部内置论坛（id + 名称），设置页用来列出“已移除的内置论坛”。
function builtinAdapters() {
  return builtin.map((adapter) => ({ id: adapter.id, name: adapter.name, color: adapter.color || '' }));
}

module.exports = {
  getAdapters,
  getAdapter,
  ensureUserAdaptersDir,
  userDir,
  reloadAdapters,
  saveUserAdapter,
  removeUserAdapter,
  isBuiltinId,
  hideBuiltinAdapter,
  restoreBuiltinAdapters,
  hiddenAdapters,
  builtinAdapters
};
