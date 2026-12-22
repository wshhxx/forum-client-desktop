'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, ipcMain, shell, Menu, clipboard, session, screen, net, Tray, nativeImage, dialog } = require('electron');
const {
  getAdapters,
  getAdapter,
  ensureUserAdaptersDir,
  saveUserAdapter,
  removeUserAdapter,
  reloadAdapters,
  hideBuiltinAdapter,
  restoreBuiltinAdapters,
  hiddenAdapters,
  builtinAdapters
} = require('./adapters');
const settings = require('./services/settings');
const { fetchPage, setCookies } = require('./services/fetcher');
const { parseList, parseTopic, detectAuthWall } = require('./services/parser');
const discourse = require('./services/discourse');
const feed = require('./services/feed');
const discover = require('./services/discover');
const browserRender = require('./services/browser-render');
const {
  determineLoggedIn,
  cookieSignature,
  cookieLooksLoggedIn,
  resolveAuthState
} = require('./services/auth');
const { resolveProfile } = require('./services/profile');
const { buildContextMenu } = require('./services/context-menu');
const doh = require('./services/doh');
const secureDns = require('./services/secure-dns');
const nga = require('./services/nga');
const hupu = require('./services/hupu');
const hupuTopic = require('./services/hupu-topic');
const zhihu = require('./services/zhihu');
const updater = require('./services/updater');

// 固定用户数据目录。
// Electron 默认用 package.json 的 productName/name 作为目录名，开发模式与安装版
// 一旦解析出不同的名字，Cookie 就会落在两个目录里——换个方式启动就等于“全部重新登录”。
// 这里钉死成同一个目录，和现有数据完全一致，升级/换 exe 都不会丢登录态。
// FC_USER_DATA 用于端到端测试隔离数据，日常启动不设置。
try {
  app.setPath('userData', process.env.FC_USER_DATA || path.join(app.getPath('appData'), 'forum-client'));
} catch (_) {
  // 设置失败时退回默认目录
}

// DoH 只对配置了 doh.enabled 的论坛生效。
// 绝不能全局开启 Chromium 的“安全 DNS”，否则会把所有论坛的解析都改掉，
// 导致本来稳定的 V2EX / 4D4Y 出现连接中断。旧版本写入的全局设置在这里清掉。
try {
  const userData = app.getPath('userData');
  const prefsPath = path.join(userData, 'Preferences');
  if (fs.existsSync(prefsPath)) {
    const prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) || {};
    if (prefs.dns_over_https) {
      delete prefs.dns_over_https;
      fs.writeFileSync(prefsPath, JSON.stringify(prefs));
    }
  }
} catch (_) {
  // 配置不可读写不影响主流程
}

// 只把需要 DoH 的站点域名映射到 DoH 解析出的 IP，
// 其它域名仍走系统 DNS，互不影响（保留原域名做 TLS 校验）。
async function prepareDnsRules() {
  // 配置了单独代理时由代理解析域名，不再做 IP 映射。
  if (doh.userProxy()) return;

  const tasks = [];
  for (const adapter of getAdapters()) {
    if (!doh.configured(adapter)) continue;
    // 走 Chromium 网络栈的站点（linux.do）不钉 IP：
    // 它的访问依赖 DoH 返回的 HTTPS 记录里的 ECH 配置，钉死 A 记录反而多一层不确定。
    if (adapter.network === 'chromium') continue;
    for (const host of doh.targetHosts(adapter)) {
      tasks.push(
        doh
          .resolve(host, { providers: doh.providersOf(adapter), timeout: 4000 })
          .then((ip) => (ip ? `MAP ${host} ${ip}` : ''))
      );
    }
  }
  if (!tasks.length) return;

  // 串行解析时每个 host 各超时 4s，几个 host 就能把窗口出现拖到 5s 上限；
  // 并发发出去后，最坏情况只等其中一个超时。
  const rules = (await Promise.all(tasks)).filter(Boolean);
  if (rules.length) app.commandLine.appendSwitch('host-resolver-rules', rules.join(','));
}

// 安全 DNS 只服务于必须走 ECH 的站点（当前就是 linux.do）。
// 老版本曾经全局开过一次并被回退：那时所有论坛都被强制走 DoH，端点一旦变慢就一起遭殃。
// 这次的前提不同：
//   1. linux.do 的明文 SNI 被针对性重置，只有 ECH 能直连，而 ECH 配置只能由 DoH 拿到；
//   2. 必须用 secure：automatic 会在 DoH 稍慢时回退到被污染的系统 DNS，
//      拿到错误 IP 后依然连不上（实测只有 secure 稳定，sni=encrypted）；
//   3. Chromium 的解析器是 app 全局的，没有「只对某域名生效」的开关，
//      所以交给 services/secure-dns 做「按需开关」：进 linux.do 才切 secure，
//      切到别的论坛立刻退回系统 DNS，其余五个站点完全不吃这层延迟。
function initSecureDns() {
  const servers = [];
  for (const adapter of getAdapters()) {
    if (adapter.network !== 'chromium' || !doh.configured(adapter)) continue;
    for (const provider of doh.secureServers(adapter)) {
      if (!servers.includes(provider)) servers.push(provider);
    }
  }
  // 只登记端点、不立刻切模式：开机停在大厅，谁都不该先吃一轮境外 DoH
  // 用户把 linux.do 的内置代理关了之后 servers 为空，这里要清掉上次登记的端点
  secureDns.configure(servers);
}

// 渲染层每次要某个站的数据前，先把解析器调到该站需要的模式
function scopeSecureDns(adapter) {
  if (!adapter) return;
  if (adapter.network === 'chromium' && doh.configured(adapter)) secureDns.enter();
  else secureDns.leave();
}

// 后台的一次性请求（登录态核验之类）：只在这一次请求期间开着，
// 别因为要顺手核验一下账号就把全局解析器长期钉在 DoH 上。
async function withSecureDns(adapter, fn) {
  const needed = Boolean(adapter && adapter.network === 'chromium' && doh.configured(adapter));
  if (needed) secureDns.hold();
  try {
    return await fn();
  } finally {
    if (needed) secureDns.drop();
  }
}

// 需要 ECH 的站点，首次访问要先走一次境外 DoH 取 HTTPS 记录（实测 0.3～8 秒不等），
// 用户点进去时才查就会先白等几秒。窗口出来后空闲时先打一次 HEAD，
// 把 DNS 记录、ECH 配置和 TLS 连接都建好，之后的点击基本即时。
function warmChromiumSites() {
  if (!secureDns.available() || doh.userProxy()) return;
  for (const adapter of getAdapters()) {
    // 只有需要走 DoH + ECH 的站点才预热；用户关掉 linux.do 内置代理后它不再需要
    if (adapter.network !== 'chromium' || !doh.configured(adapter)) continue;
    // 两个 session 都要预热：抓取走论坛自己的分区，正文图片走主窗口（默认分区）
    const sessions = [session.fromPartition(adapter.partition || `persist:forum-${adapter.id}`)];
    try {
      sessions.push(session.defaultSession);
    } catch (_) {
      // 默认分区取不到就只预热论坛分区
    }
    for (const ses of sessions) {
      secureDns.hold();
      try {
        const request = net.request({ url: adapter.homeUrl, method: 'HEAD', session: ses, useSessionCookies: true });
        request.setHeader(
          'User-Agent',
          adapter.userAgent ||
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36'
        );
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          secureDns.drop();
        };
        // 预热是「顺手帮忙」，不能因为连不上就一直占着 DoH：最多等 8 秒就放手，
        // 否则这段时间里其它论坛的 Chromium 请求会跟着绕一圈境外 DoH。
        const timer = setTimeout(() => {
          try {
            request.abort();
          } catch (_) {
            // 已经结束就无所谓
          }
          release();
        }, 8000);
        request.on('error', () => {
          clearTimeout(timer);
          release();
        });
        request.on('response', (response) => {
          // HEAD 没有正文，把流读完即可释放
          response.on('data', () => {});
          response.on('end', () => {
            clearTimeout(timer);
            release();
          });
          response.on('error', () => {
            clearTimeout(timer);
            release();
          });
        });
        request.end();
      } catch (_) {
        // 预热失败不影响正常使用
        secureDns.drop();
      }
    }
  }
}

let mainWindow = null;
let loginWindow = null;
let adapters = [];
// 托盘与「关闭即最小化」：点右上角关闭默认隐藏到托盘，托盘菜单里才真正退出
let tray = null;
let isQuitting = false;
// 单实例：主窗口还没建好时又被启动了一次，等窗口出来后再把它叫到前台
let pendingFocus = false;

/* --------------------------------------------------------------------------
   窗口状态：记住大小 / 位置 / 最大化，以及上次用的背景主题。
   主题同时决定窗口底色，缩放窗口时不会露出白边。
   -------------------------------------------------------------------------- */
const THEME_BG = {
  apple: '#f5f5f7',
  night: '#161618',
  mint: '#e6efe1',
  sepia: '#efe5d0',
  // 旧版本可能还记得 paper / snow，统一回落到 Apple 浅色的窗口底色
  paper: '#f5f5f7',
  snow: '#f5f5f7'
};

// 一体式标题栏（Windows titleBarOverlay）：按钮区颜色随主题走，工具栏高度 48
const TITLEBAR_HEIGHT = 48;
const THEME_TITLEBAR = {
  apple: { color: '#f5f5f7', symbolColor: '#1d1d1f' },
  night: { color: '#161618', symbolColor: '#f5f5f7' },
  mint: { color: '#e6efe1', symbolColor: '#1f2c1c' },
  sepia: { color: '#efe5d0', symbolColor: '#2b2416' },
  paper: { color: '#f5f5f7', symbolColor: '#1d1d1f' },
  snow: { color: '#f5f5f7', symbolColor: '#1d1d1f' }
};

function titleBarOverlayFor(theme) {
  const theme_ = THEME_TITLEBAR[theme] || THEME_TITLEBAR.apple;
  return { color: theme_.color, symbolColor: theme_.symbolColor, height: TITLEBAR_HEIGHT };
}

function applyTitleBarOverlay(theme) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (typeof mainWindow.setTitleBarOverlay !== 'function') return;
  try {
    mainWindow.setTitleBarOverlay(titleBarOverlayFor(theme));
  } catch (_) {
    // 非 Windows 或系统不支持时忽略
  }
}

function statePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function readState() {
  try {
    const data = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch (_) {
    return {};
  }
}

function writeState(patch) {
  const next = Object.assign(readState(), patch);
  try {
    fs.writeFileSync(statePath(), JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {
    // 配置目录不可写时只是记不住窗口位置，不影响使用
  }
  return next;
}

// 换过显示器或改过分辨率后，旧坐标可能落在屏幕外，这时丢弃位置只用尺寸。
function insideSomeDisplay(bounds) {
  try {
    return screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      return (
        bounds.x < area.x + area.width - 80 &&
        bounds.x + bounds.width > area.x + 80 &&
        bounds.y < area.y + area.height - 60 &&
        bounds.y + bounds.height > area.y + 60
      );
    });
  } catch (_) {
    return true;
  }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  let bounds;
  try {
    bounds = mainWindow.getNormalBounds();
  } catch (_) {
    bounds = mainWindow.getBounds();
  }
  writeState({
    window: {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
      maximized: mainWindow.isMaximized()
    }
  });
}

let boundsTimer = null;
function scheduleSaveBounds() {
  if (boundsTimer) clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    boundsTimer = null;
    saveWindowState();
  }, 400);
}

function authFlagsPath() {
  return path.join(app.getPath('userData'), 'auth.json');
}

function readAuthFlags() {
  try {
    return JSON.parse(fs.readFileSync(authFlagsPath(), 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

function writeAuthFlags(flags) {
  try {
    fs.writeFileSync(authFlagsPath(), JSON.stringify(flags, null, 2), 'utf8');
  } catch (_) {
    // 配置不可写时仅影响状态记忆
  }
}

/* --------------------------------------------------------------------------
   登录记忆
   旧格式是 { "4d4y": true }，只有“在/不在”。
   新格式是 { "4d4y": { on: true, sig: "登录 Cookie 指纹", at: 时间 } }：

   sig 记录登录 Cookie 的指纹。Cookie 没变就直接沿用上次结论、不再联网核验，
   这样早上开机不会因为一次网络抖动 / Cloudflare 挑战页把已登录账号判成未登录。
   浏览器也是靠 Cookie 持久化保持登录的，不会每次启动都重问服务器。
   -------------------------------------------------------------------------- */
function normalizeAuth(value) {
  if (value && typeof value === 'object') {
    return { on: Boolean(value.on), sig: String(value.sig || ''), at: Number(value.at) || 0 };
  }
  return { on: Boolean(value), sig: '', at: 0 };
}

function authState(id) {
  return normalizeAuth(readAuthFlags()[id]);
}

function isLoggedIn(id) {
  return authState(id).on;
}

// 写入登录记忆；返回“界面显示是否需要刷新”（只有 on 变了才需要）。
function setAuthState(id, next) {
  const flags = readAuthFlags();
  const current = normalizeAuth(flags[id]);
  const value = {
    on: Boolean(next.on),
    sig: typeof next.sig === 'string' ? next.sig : current.sig,
    at: Number(next.at) || Date.now()
  };
  const changed = current.on !== value.on;
  if (!changed && current.sig === value.sig) return false;
  flags[id] = value;
  writeAuthFlags(flags);
  return changed;
}

function setAuthFlag(id, value) {
  const current = authState(id);
  if (current.on === Boolean(value)) return false;
  return setAuthState(id, { on: value });
}

// NGA 的板块完全来自当前账号的收藏；未登录时只给一个登录入口。
async function dynamicView(adapter) {
  if (!adapter) return { tabs: [], homeUrl: '' };
  const view = {
    tabs: Array.isArray(adapter.tabs) ? adapter.tabs.slice() : [],
    homeUrl: adapter.homeUrl
  };
  // 登录后使用该论坛自己的偏好首页（例如 4D4Y 登录后直接进 Discovery）
  if (adapter.authHomeUrl && isLoggedIn(adapter.id)) view.homeUrl = adapter.authHomeUrl;

  // 虎扑：登录后顶部标签换成「我的关注」，并直接落在关注里的第一个贴吧
  if (adapter.id === 'hupu') {
    if (isLoggedIn('hupu')) {
      const follows = await hupu.loadFollows(adapter);
      if (follows.length) {
        view.tabs = follows;
        view.homeUrl = follows[0].url;
      } else if (hupu.isUnauthorized('hupu')) {
        // 关注接口说未登录：纠正记忆中的状态，界面回到登录按钮
        setAuthFlag('hupu', false);
      }
    }
    return view;
  }

  if (adapter.id !== 'nga') return view;

  if (isLoggedIn('nga')) {
    // 有上次的收藏就先用它把界面交出去，接口结果在后台补。
    // 启动不必等 NGA，也不会因为今天接口超时就把标签栏清空。
    const cached = nga.cachedTabs('nga');
    if (cached.length) {
      view.tabs = cached;
      view.homeUrl = cached[0].url;
      return view;
    }

    const favorites = await nga.loadFavorites(adapter);
    if (favorites.length) {
      view.tabs = favorites;
      view.homeUrl = favorites[0].url;
    } else if (nga.isUnauthorized('nga')) {
      // 收藏接口明确说未登录：纠正记忆中的状态，界面回到“登录”按钮
      setAuthFlag('nga', false);
      view.tabs = [{ id: 'login', label: '登录后显示收藏', action: 'login' }];
    } else {
      view.tabs = [];
    }
  } else {
    view.tabs = [{ id: 'login', label: '登录后显示收藏', action: 'login' }];
  }
  return view;
}

// 渲染层还在加载时先暂存，等 did-finish-load 再补发，避免首次加载丢失登录态校正。
const pendingAuthIds = new Set();

async function notifyAuth(id) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.isLoading()) {
    pendingAuthIds.add(id);
    return;
  }
  const adapter = getAdapter(id);
  const view = adapter ? await dynamicView(adapter) : { tabs: [], homeUrl: '' };
  mainWindow.webContents.send('forum:auth-changed', {
    id,
    loggedIn: isLoggedIn(id),
    tabs: view.tabs,
    homeUrl: view.homeUrl
  });
}

function adapterSession(adapter) {
  return session.fromPartition(adapter.partition || `persist:forum-${adapter.id}`);
}

// 登录窗口中用户手动完成验证/登录，关闭后把 Cookie 同步给主进程请求器。
async function syncCookies(adapter) {
  const cookies = await adapterSession(adapter).cookies.get({});
  setCookies(adapter.id, cookies.map((cookie) => `${cookie.name}=${cookie.value}`));
  return cookies;
}

// 登录态判定逻辑见 services/auth.js（Cookie 初判 + 页面为准 + 排除 guest 值）。

function openLogin(adapter) {
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.focus();
    return;
  }

  // 登录页版式差别很大：Discuz 的登录框 520 宽正好，知乎的扫码/短信是两栏，
  // 挤在 520 里会横向滚。适配器可以用 loginSize 单独声明。
  const size = adapter.loginSize || {};
  loginWindow = new BrowserWindow({
    width: Number(size.width) || 520,
    height: Number(size.height) || 680,
    title: `登录 ${adapter.name}`,
    icon: path.join(__dirname, '../build/icon.ico'),
    webPreferences: {
      partition: adapter.partition || `persist:forum-${adapter.id}`,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  Menu.setApplicationMenu(null);

  // 登录窗口与主进程请求器必须用同一个 UA。
  // Cloudflare 的 cf_clearance 是跟 UA 绑定的：登录窗口用 Electron 自带 UA，
  // 请求器却报 Chrome UA，4D4Y 就会一直被要求“安全验证”，
  // 列表解析不到内容、登录态校验也跟着失败，表现就是“刚登录又掉了”。
  const loginUa =
    adapter.userAgent ||
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
  try {
    adapterSession(adapter).setUserAgent(loginUa);
    loginWindow.webContents.setUserAgent(loginUa);
  } catch (_) {
    // 设置失败时沿用默认 UA，不影响登录
  }

  loginWindow.loadURL(adapter.auth.loginUrl);

  // 登录页面每次加载都补勾“记住我的登录状态”，延长 Cookie 有效期。
  loginWindow.webContents.on('did-finish-load', () => injectRememberMe(loginWindow));

  loginWindow.on('closed', async () => {
    loginWindow = null;
    nga.clearCache(adapter.id);
    hupu.clearCache(adapter.id);
    clearPageCache(adapter.id);
    profileCache.delete(adapter.id);
    const cookies = await syncCookies(adapter);
    const verdict = await withSecureDns(adapter, () => determineLoggedIn(adapter, cookies));
    // 刚登录完：以新拿到的 Cookie 为准
    setAuthState(adapter.id, resolveAuthState(adapter, cookies, { on: false, sig: '', at: 0 }, verdict));
    // Cookie 落盘，异常退出也不会丢
    try {
      await adapterSession(adapter).cookies.flushStore();
    } catch (_) {
      // 忽略
    }
    notifyAuth(adapter.id);
  });
}

async function logout(adapter) {
  const ses = adapterSession(adapter);
  await ses.clearStorageData({ storages: ['cookies'] });
  setCookies(adapter.id, []);
  // 主动退出：连磁盘上的关注快照一起清掉，避免下次开机还显示上一个账号的板块
  nga.clearCache(adapter.id, true);
  hupu.clearCache(adapter.id, true);
  clearPageCache(adapter.id);
  profileCache.delete(adapter.id);
  setAuthState(adapter.id, { on: false, sig: '', at: Date.now() });
  notifyAuth(adapter.id);
}

// 页面明确告知“未登录”时，把记忆中的登录态一并纠正，
// 否则按钮显示已登录、内容却是权限页，用户无从判断。
function markLoggedOut(adapter) {
  profileCache.delete(adapter.id);
  // 登录态变了，之前缓存的页面可能都是权限提示页，一并丢掉
  clearPageCache(adapter.id);
  if (!adapter.auth || !adapter.auth.enabled) return;
  if (setAuthFlag(adapter.id, false)) notifyAuth(adapter.id);
}

// 反向纠正：页面能正常解析，说明权限没问题，把之前被误判掉的登录态恢复回来。
// 只在“曾经登录过”的情况下恢复（sig 仍在），主动退出过的不会误判成已登录。
function markLoggedIn(adapter) {
  if (!adapter.auth || !adapter.auth.enabled) return;
  const state = authState(adapter.id);
  if (state.on || !state.sig) return;
  if (setAuthState(adapter.id, { on: true })) {
    profileCache.delete(adapter.id);
    notifyAuth(adapter.id);
  }
}

/* --------------------------------------------------------------------------
   登录用户信息
   Discuz 会把用户名写进 cUserAuth / cKholder，先读 Cookie（零请求、最快）；
   读不到再抓一次个人页面，顺带取头像。
   -------------------------------------------------------------------------- */
const profileCache = new Map();
const PROFILE_TTL = 10 * 60 * 1000;

async function loadProfile(adapter) {
  if (!adapter || !adapter.auth || !adapter.auth.enabled) return null;
  if (!isLoggedIn(adapter.id)) return null;

  const hit = profileCache.get(adapter.id);
  if (hit && hit.expires > Date.now()) return hit.value;

  // 具体怎么问各站要昵称，见 services/profile.js
  const profile = await resolveProfile(adapter);
  if (!profile || !profile.name) return null;
  profileCache.set(adapter.id, { value: profile, expires: Date.now() + PROFILE_TTL });
  return profile;
}

// Discuz 勾选“记住我的登录状态”后 Cookie 有效期才会延长到 30 天，
// 否则在线会话约 15 分钟过期，需要权限的版块就会重新变成“无权访问”。
const REMEMBER_ME_SCRIPT = `(function () {
  try {
    var boxes = document.querySelectorAll('input[type=checkbox]');
    for (var i = 0; i < boxes.length; i++) {
      var box = boxes[i];
      var hit = /cookietime|remember/i.test(box.name || '') || /cookietime|remember/i.test(box.id || '');
      if (!hit && box.parentNode) {
        hit = /记住|自动登录|下次自动/.test(box.parentNode.textContent || '');
      }
      if (hit && !box.checked) {
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    return true;
  } catch (error) {
    return false;
  }
})();`;

async function injectRememberMe(win) {
  if (!win || win.isDestroyed()) return;
  try {
    await win.webContents.executeJavaScript(REMEMBER_ME_SCRIPT);
  } catch (_) {
    // 页面结构差异时静默忽略，不影响正常登录
  }
}

function safeExternal(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      shell.openExternal(parsed.href);
    }
  } catch (_) {
    // 忽略无效链接
  }
}

// 右键菜单：Electron 默认不提供，应用菜单又被 setApplicationMenu(null) 拿掉了，
// 于是选中正文后只能用键盘 Ctrl+C —— 鼠标用户找不到“复制”。
// 菜单项的内容由 services/context-menu.js 决定（纯数据，可单测），这里只负责取上下文和弹出。
async function readArticleForMenu(win, x, y) {
  try {
    return await win.webContents.executeJavaScript(
      `(() => {
        const detail = document.getElementById('detail');
        if (!detail || detail.classList.contains('hidden')) return null;
        // 右键落点必须在正文区里：点顶栏、点列表时不该冒出「复制整篇正文」
        const hit = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0});
        if (!hit || !detail.contains(hit)) return null;
        const body = detail.querySelector('.article');
        if (!body) return null;
        const text = body.innerText.trim();
        if (!text) return null;
        const titleNode = detail.querySelector('.detail-head h1') || detail.querySelector('h1');
        const replyNode = hit.closest('.reply-content');
        let url = '';
        try {
          url = (typeof current !== 'undefined' && current && current.url) || '';
        } catch (_) {
          url = '';
        }
        return {
          title: titleNode ? titleNode.textContent.trim() : '',
          text,
          url,
          reply: replyNode ? replyNode.innerText.trim() : ''
        };
      })()`,
      true
    );
  } catch (_) {
    return null;
  }
}

function attachContextMenu(win) {
  win.webContents.on('context-menu', async (_event, params) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    // 只有“什么都没选中、又是在看帖子”时才需要去问渲染进程要正文
    const selected = String(params.selectionText || '').trim();
    const article = params.isEditable || selected ? null : await readArticleForMenu(win, params.x, params.y);
    const template = buildContextMenu(params, {
      article,
      copy: (text) => clipboard.writeText(text),
      openExternal: safeExternal
    });
    if (!template.length) return;
    Menu.buildFromTemplate(template).popup({ window: win });
  });
}

// 应用只有 index.html 一个页面，内容全是主进程取回来渲染的。
// 万一有漏网的 <a>（正文链接被选中时不再拦截的那种）、页面里的 location 跳转，
// 或者窗口里被拖进一个文件，主窗口都不能自己跳走 —— 一跳 window.forumApi 就没了，
// 界面会变成一张连返回都没有的网页。统一改成“拦下来，交给系统浏览器”。
function attachNavigationGuard(win) {
  const appUrl = pathToFileURL(path.join(__dirname, '../renderer/index.html')).href;
  win.webContents.on('will-navigate', (event, url) => {
    // 自己的页面（刷新、带 hash 的原地跳）放行
    if (String(url).split('#')[0] === appUrl.split('#')[0]) return;
    event.preventDefault();
    safeExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    safeExternal(url);
    return { action: 'deny' };
  });
}

// 虎扑的关注列表要走「接口 → 首页 → 渲染」三步，放在启动路径上会让界面空等。
// 这里先用已有缓存（没有就用默认板块）把界面交出去，再后台补齐。
function hupuStaticView(adapter) {
  const cached = hupu.cachedTabs(adapter.id);
  if (cached.length) return { tabs: cached, homeUrl: cached[0].url };
  return { tabs: Array.isArray(adapter.tabs) ? adapter.tabs.slice() : [], homeUrl: adapter.homeUrl };
}

let hupuRefresh = null;
function refreshHupuFollows() {
  if (hupuRefresh) return hupuRefresh;
  const adapter = getAdapter('hupu');
  if (!adapter || !isLoggedIn('hupu')) return Promise.resolve();
  hupuRefresh = (async () => {
    try {
      const follows = await hupu.loadFollows(adapter);
      if (follows.length) {
        notifyAuth('hupu');
      } else if (hupu.isUnauthorized('hupu')) {
        setAuthFlag('hupu', false);
        notifyAuth('hupu');
      }
    } catch (_) {
      // 取不到就保持默认板块，不影响浏览
    } finally {
      hupuRefresh = null;
    }
  })();
  return hupuRefresh;
}

// NGA 同理：先用磁盘快照把界面交出去，收藏接口在后台刷新。
let ngaRefresh = null;
function refreshNgaFavorites() {
  if (ngaRefresh) return ngaRefresh;
  const adapter = getAdapter('nga');
  if (!adapter || !isLoggedIn('nga')) return Promise.resolve();
  ngaRefresh = (async () => {
    try {
      const favorites = await nga.loadFavorites(adapter);
      if (favorites.length) {
        notifyAuth('nga');
      } else if (nga.isUnauthorized('nga')) {
        setAuthFlag('nga', false);
        notifyAuth('nga');
      }
    } catch (_) {
      // 接口失败时保留已有收藏
    } finally {
      ngaRefresh = null;
    }
  })();
  return ngaRefresh;
}

/* --------------------------------------------------------------------------
   页面缓存
   「返回上一页」「重进刚看过的帖子」都不该再等一次网络往返。
   列表 90 秒、帖子 3 分钟；过期后还有 5 分钟「宽容期」：
   先把旧内容直接显示出来，后台悄悄更新，绝不让人对着空屏等。
   手动刷新（R）和重试带 fresh 跳过缓存。
   同一个地址的请求会合并：悬停预热和真正点击共用一次网络往返。
   -------------------------------------------------------------------------- */
const pageCache = new Map();
const pageInFlight = new Map();
// 楼中楼评论：一层楼点一次就存两分钟，收起再展开不重复请求
const commentCache = new Map();
const PAGE_TTL = { list: 90 * 1000, topic: 180 * 1000 };
const PAGE_STALE = 5 * 60 * 1000;
const PAGE_CACHE_MAX = 80;

function cacheKey(id, kind, url) {
  return `${id}|${kind}|${url}`;
}

function cacheLookup(id, kind, url) {
  const key = cacheKey(id, kind, url);
  const hit = pageCache.get(key);
  if (!hit) return null;
  const now = Date.now();
  const stale = hit.expires < now;
  if (stale && hit.staleUntil < now) {
    pageCache.delete(key);
    return null;
  }
  // 命中后挪到末尾，淘汰时先丢最久没用的
  pageCache.delete(key);
  pageCache.set(key, hit);
  return { value: hit.value, stale };
}

function cacheSet(id, kind, url, value) {
  const key = cacheKey(id, kind, url);
  const ttl = PAGE_TTL[kind] || PAGE_TTL.list;
  pageCache.delete(key);
  pageCache.set(key, {
    value,
    expires: Date.now() + ttl,
    staleUntil: Date.now() + ttl + PAGE_STALE,
    revalidatedAt: Date.now()
  });
  while (pageCache.size > PAGE_CACHE_MAX) {
    pageCache.delete(pageCache.keys().next().value);
  }
}

function clearPageCache(id) {
  if (!id) {
    pageCache.clear();
    return;
  }
  const prefix = `${id}|`;
  for (const key of Array.from(pageCache.keys())) {
    if (key.startsWith(prefix)) pageCache.delete(key);
  }
}

// 真正取数据的那一段：抓取 → 解析 → 权限墙判定 → 写缓存
async function fetchAndParse(adapter, requested, kind, pageKind) {
  const isDiscourse = adapter.format === 'discourse';
  const isTopic = pageKind === 'topic';
  const target = isDiscourse ? discourse.toApiUrl(requested, kind) : requested;

  // RSS / Atom 订阅源：列表是 feed 条目，详情是条目自带的正文
  if (adapter.format === 'feed') {
    const xml = await fetchPage(adapter, requested);
    const parsed = isTopic
      ? feed.parseTopic(xml, adapter, requested)
      : feed.parseFeed(xml, adapter, requested);
    cacheSet(adapter.id, pageKind, requested, parsed);
    return parsed;
  }

  // 知乎：热榜走站内接口（网页里没有榜单），问题页要在隐藏窗口里过 JS 挑战再取 DOM。
  // 两条路都不走下面的通用抓取/解析。
  if (adapter.id === 'zhihu') {
    const parsed = isTopic ? await zhihu.fetchTopic(adapter, requested) : await zhihu.fetchList(adapter, requested);
    cacheSet(adapter.id, pageKind, requested, parsed);
    markLoggedIn(adapter);
    return parsed;
  }

  // 需要真实浏览器渲染的站点（如 NGA 的 JS 挑战）走隐藏窗口取 DOM。
  const data =
    adapter.render === 'browser'
      ? await browserRender.renderPage(adapter, requested, pageKind)
      : await fetchPage(adapter, target);

  if (isDiscourse) {
    const parsed = isTopic
      ? discourse.parseTopic(data, adapter, requested)
      : discourse.parseList(data, adapter, requested);
    cacheSet(adapter.id, pageKind, requested, parsed);
    markLoggedIn(adapter);
    return parsed;
  }

  // 虎扑详情走站点自己的 __NEXT_DATA__：楼层带 pid、引用带 quote.pid、
  // 还能拿到「这层有几条评论」。DOM 里两套列表会重复、楼号会顶偏，这里以数据为准。
  const parsed =
    isTopic && adapter.id === 'hupu'
      ? hupuTopic.parseTopic(data, adapter, requested) || parseTopic(data, adapter, requested)
      : isTopic
        ? parseTopic(data, adapter, requested)
        : parseList(data, adapter, requested);

  // 只在“确实没解析出内容”时才判定为权限页，
  // 避免帖子里恰好讨论到相关措辞时被误判。
  const isEmpty = isTopic ? !parsed.content : !(parsed.items && parsed.items.length);
  if (isEmpty) {
    const wall = detectAuthWall(data);
    if (wall) {
      if (wall.needLogin) markLoggedOut(adapter);
      throw new Error(
        adapter.authWallMessage ||
          `该板块需要登录后才能访问（${wall.message}）。请点击右上角头像登录，登录时勾选“记住我的登录状态”，否则在线会话约 15 分钟就会失效。`
      );
    }
  }

  cacheSet(adapter.id, pageKind, requested, parsed);
  markLoggedIn(adapter);
  return parsed;
}

// 同地址只跑一次；预热与点击共用同一个 Promise。
function startLoad(adapter, requested, kind, pageKind) {
  const key = cacheKey(adapter.id, pageKind, requested);
  const running = pageInFlight.get(key);
  if (running) return running;

  const task = fetchAndParse(adapter, requested, kind, pageKind);
  pageInFlight.set(key, task);
  task
    .catch(() => {})
    .then(() => pageInFlight.delete(key));
  return task;
}

async function loadPage(adapter, url, kind, options = {}) {
  const requested = url || adapter.homeUrl;
  const isTopic =
    kind === 'topic' ||
    (!kind && Boolean(adapter.topicPath) && requested.includes(adapter.topicPath)) ||
    // 知乎日报挂在另一个域名上（daily.zhihu.com/story/xxx），没有 kind 时也得认成详情页
    (kind !== 'list' && adapter.id === 'zhihu' && zhihu.isDailyStory(requested));
  const pageKind = isTopic ? 'topic' : 'list';

  if (!options.fresh) {
    const hit = cacheLookup(adapter.id, pageKind, requested);
    if (hit && !hit.stale) return hit.value;
    if (hit && hit.stale) {
      // 宽容期：先给旧内容，后台更新，下次进来就是新的
      startLoad(adapter, requested, kind, pageKind).catch(() => {});
      return hit.value;
    }
  }

  return startLoad(adapter, requested, kind, pageKind);
}

/* --------------------------------------------------------------------------
   托盘：关闭按钮默认最小化到托盘，而不是退出
   -------------------------------------------------------------------------- */
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

// 托盘图标：通知区只显示 16×DPI 的物理像素（100%=16 … 200%=32 … 300%=48）。
// Windows 上 Electron 的 Tray 把 NativeImage 转成 HICON 时调用
// NativeImage::GetHICON(GetSystemMetrics(SM_CXSMICON))：只有由 .ico 文件路径创建的
// NativeImage 才会走 ReadICOFromPath(size) → LoadImage(..., size, size)，按通知区实际像素
// 从 ICO 里取对应条目；而 addRepresentation 拼出来的 NativeImage 会落到 AsBitmap() 的
// 1x 小图（16px），系统再把 16px 拉到 32px 显示，在高缩放下一直发虚。
// 所以 Windows 直接交给系统多尺寸 tray.ico（16~64 为未压缩 32 位 BMP 条目），
// 其余平台/缺文件时再退回多倍率 PNG 表示。
function trayImage() {
  const dir = path.join(__dirname, '../build');
  if (process.platform === 'win32') {
    const ico = path.join(dir, 'tray.ico');
    if (fs.existsSync(ico)) {
      const fromIco = nativeImage.createFromPath(ico);
      if (fromIco && !fromIco.isEmpty()) return fromIco;
    }
  }
  const reps = [
    [1, 16],
    [1.25, 20],
    [1.5, 24],
    [2, 32],
    [2.5, 40],
    [3, 48]
  ];
  const image = nativeImage.createEmpty();
  let added = 0;
  for (const [scaleFactor, size] of reps) {
    try {
      const file = path.join(dir, `tray-${size}.png`);
      if (!fs.existsSync(file)) continue;
      image.addRepresentation({ scaleFactor, width: size, height: size, buffer: fs.readFileSync(file) });
      added += 1;
    } catch (_) {
      // 单张缺失时继续尝试其它档位
    }
  }
  if (added) return image;
  // 兜底：老版本资源或开发环境缺文件时，仍保证托盘能显示
  let fallback = nativeImage.createFromPath(path.join(dir, 'tray.ico'));
  if (!fallback || fallback.isEmpty()) fallback = nativeImage.createFromPath(path.join(dir, 'icon.png'));
  if (fallback && !fallback.isEmpty()) {
    try {
      const small = fallback.resize({ width: 16, height: 16 });
      if (small && !small.isEmpty()) fallback = small;
    } catch (_) {
      // 原图直接用也可以
    }
  }
  return fallback;
}

function createTray() {
  if (tray) return true;
  try {
    const image = trayImage();
    if (!image || image.isEmpty()) return false;
    tray = new Tray(image);
    tray.setToolTip('Forum Client');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '显示主窗口', click: () => showMainWindow() },
        { type: 'separator' },
        {
          label: '退出 Forum Client',
          click: () => {
            isQuitting = true;
            app.quit();
          }
        }
      ])
    );
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    return true;
  } catch (_) {
    tray = null;
    return false;
  }
}

// 站点图标的兜底候选：页面里没声明 rel=icon 时直接试根目录的大图标，再退 favicon.ico
function originIconCandidates(pageUrl) {
  const list = [];
  try {
    const origin = new URL(pageUrl).origin;
    list.push(
      `${origin}/apple-touch-icon.png`,
      `${origin}/apple-touch-icon-precomposed.png`,
      `${origin}/favicon.ico`
    );
  } catch (_) {
    // 地址不合法时留空
  }
  return list;
}

// 抓一个自定义论坛的站点图标：先按页面声明（apple-touch-icon 优先、通常 180×180 最清晰），
// 再退站点根目录候选。返回 data URL（断网也能显示）与站点主题色。
async function fetchCustomLogo(adapter) {
  const pageUrl = adapter.baseUrl || adapter.homeUrl;
  const candidates = [];
  let color = '';
  try {
    const info = await discover.discover(pageUrl);
    if (info && Array.isArray(info.iconUrls)) candidates.push(...info.iconUrls);
    if (info && info.adapter && info.adapter.color) color = info.adapter.color;
  } catch (_) {
    // 页面打不开也还能试根目录图标
  }
  candidates.push(...originIconCandidates(pageUrl));
  const logo = await discover.fetchIconDataUrl(candidates, { timeout: 5000 });
  return { logo: logo || '', color };
}

function adapterIconPayload(id) {
  const next = getAdapter(id);
  return { id: next.id, logo: next.logo || '', color: next.color || '' };
}

// 把新图标写回自定义论坛配置，并通知界面就地换图（不重载整页）
function saveCustomLogo(id, patch) {
  const adapter = getAdapter(id);
  if (!adapter || !adapter.custom) throw new Error('只有自定义论坛可以更换图标');
  const raw = Object.assign({}, adapter, patch);
  delete raw.custom;
  saveUserAdapter(raw);
  adapters = getAdapters();
  const payload = adapterIconPayload(id);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('forum:adapter-updated', payload);
  }
  return payload;
}

// 旧版本添加的自定义论坛配置里没有图标：启动后在后台补抓一次。
// 放在窗口显示之后异步执行，不挡首屏，抓不到就保持首字母方块。
let logoBackfillStarted = false;
async function backfillCustomLogos() {
  if (logoBackfillStarted) return;
  logoBackfillStarted = true;
  const pending = (adapters || []).filter((item) => item.custom && !item.logo);
  for (const item of pending) {
    try {
      const { logo, color } = await fetchCustomLogo(item);
      if (!logo || !getAdapter(item.id)) continue;
      saveCustomLogo(item.id, color ? { logo, color } : { logo });
    } catch (_) {
      // 单个论坛失败不影响其它论坛
    }
  }
}

// 大厅卡片需要的一份视图数据（forum:list 与添加成功后的回包共用）
async function adapterEntry(adapter) {
  const view = adapter.id === 'hupu' ? hupuStaticView(adapter) : await dynamicView(adapter);
  return {
    id: adapter.id,
    name: adapter.name,
    color: adapter.color || '',
    desc: adapter.desc || '',
    logo: adapter.logo || '',
    homeUrl: view.homeUrl,
    topicPath: adapter.topicPath,
    tabs: view.tabs,
    homeRequiresAuth: Boolean(adapter.homeRequiresAuth),
    authEnabled: Boolean(adapter.auth && adapter.auth.enabled),
    loggedIn: isLoggedIn(adapter.id),
    custom: Boolean(adapter.custom)
  };
}

// 更新检查去重：启动定时器、界面初始化、点击安装共用同一次请求
let updateCheckPromise = null;
function checkUpdates(force) {
  if (!updateCheckPromise) {
    const run = updater.check(force ? { force: true } : {}).finally(() => {
      if (updateCheckPromise === run) updateCheckPromise = null;
    });
    updateCheckPromise = run;
  }
  return updateCheckPromise;
}

// 自动检查更新：全部在窗口显示之后于后台进行（异步网络请求），不阻塞首屏。
// 启动后先等 1.5 秒让界面渲染完再查；GitHub 没连上（超时 / 限流 / 被挡）时退避重试，
// 最多 3 次；之后每 30 分钟复查；从托盘/后台切回窗口时也会顺手复查（10 分钟节流）。
// 设置 → 更新 里可以整个关掉。
const UPDATE_FIRST_DELAY = 1500;
const UPDATE_RETRY_MS = 30 * 1000;
const UPDATE_INTERVAL_MS = 30 * 60 * 1000;
const UPDATE_REFRESH_MS = 10 * 60 * 1000;
const UPDATE_MAX_RETRIES = 3;
let updateAutoTimer = null;
let updateRetries = 0;
let lastAutoCheckAt = 0;

function autoUpdateEnabled() {
  try {
    return settings.getAll().autoCheckUpdate !== false;
  } catch (_) {
    return true;
  }
}

function pushUpdateFound(info) {
  if (!info || !info.hasUpdate) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('forum:update-found', info);
  }
}

function cancelAutoUpdate() {
  if (updateAutoTimer) {
    clearTimeout(updateAutoTimer);
    updateAutoTimer = null;
  }
}

function scheduleAutoUpdate(delay) {
  cancelAutoUpdate();
  if (!autoUpdateEnabled()) return;
  updateAutoTimer = setTimeout(() => {
    updateAutoTimer = null;
    runAutoUpdateCheck();
  }, delay);
}

function runAutoUpdateCheck() {
  if (!autoUpdateEnabled()) return Promise.resolve(null);
  cancelAutoUpdate();
  lastAutoCheckAt = Date.now();
  return checkUpdates()
    .then((info) => {
      if (info && info.hasUpdate) {
        updateRetries = 0;
        pushUpdateFound(info);
        scheduleAutoUpdate(UPDATE_INTERVAL_MS);
        return info;
      }
      // 远端源这次没连上就退避重试；查通了（哪怕暂无新版）就按常规间隔复查
      if (info && info.remoteTried && !info.remoteOk && updateRetries < UPDATE_MAX_RETRIES) {
        updateRetries += 1;
        scheduleAutoUpdate(UPDATE_RETRY_MS * updateRetries);
      } else {
        updateRetries = 0;
        scheduleAutoUpdate(UPDATE_INTERVAL_MS);
      }
      return info;
    })
    .catch(() => {
      if (updateRetries < UPDATE_MAX_RETRIES) {
        updateRetries += 1;
        scheduleAutoUpdate(UPDATE_RETRY_MS * updateRetries);
      } else {
        updateRetries = 0;
        scheduleAutoUpdate(UPDATE_INTERVAL_MS);
      }
      return null;
    });
}

function registerIpc() {
  ipcMain.handle('forum:list', async () => {
    // 大厅不属于任何一个论坛：没人需要 ECH，解析器回到系统 DNS
    secureDns.leave();
    const result = [];
    for (const adapter of adapters) {
      result.push(await adapterEntry(adapter));
    }
    setImmediate(() => {
      refreshHupuFollows();
      refreshNgaFavorites();
    });
    return result;
  });

  // 自定义论坛：探测网址 → 生成候选配置。真正的保存由 forum:add-adapter 完成。
  ipcMain.handle('forum:discover', async (_event, url) => {
    secureDns.leave();
    return discover.discover(url);
  });

  ipcMain.handle('forum:add-adapter', async (_event, payload) => {
    const draft = payload && payload.adapter;
    if (!draft || typeof draft !== 'object') throw new Error('缺少论坛配置');
    const next = JSON.parse(JSON.stringify(draft));
    const name = payload && typeof payload.name === 'string' ? payload.name.trim() : '';
    if (name) next.name = name;
    if (!next.name) throw new Error('请填写论坛名称');

    // 同一网址已经添加过：直接返回已有的那张卡，不重复建
    const existing = getAdapters().find(
      (item) => item.custom && item.homeUrl && item.homeUrl === next.homeUrl
    );
    if (existing) {
      // 之前添加过但没图标的，顺手把图标补上
      if (!existing.logo) {
        try {
          const { logo, color } = await fetchCustomLogo(existing);
          if (logo) saveCustomLogo(existing.id, color ? { logo, color } : { logo });
        } catch (_) {
          // 补不到不影响“已存在”的返回
        }
      }
      return { ok: true, existed: true, entry: await adapterEntry(getAdapter(existing.id) || existing) };
    }

    let id = String(next.id || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,48}$/.test(id)) {
      try {
        id = discover.makeId(new URL(next.homeUrl).hostname);
      } catch (_) {
        id = 'custom-forum';
      }
    }
    if (getAdapter(id)) {
      let n = 2;
      while (getAdapter(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    next.id = id;
    // 分区名跟随新 id（草稿里的分区名可能是按旧 id 算的）
    delete next.partition;

    // 站点图标：探测阶段拿到的候选地址，这里下载并转成 data URL 存进配置，
    // 之后断网也能显示；抓不到就留空，卡片回退成首字母方块。
    if (!next.logo || !/^data:/i.test(String(next.logo))) {
      const candidates = [];
      if (Array.isArray(payload.iconUrls)) candidates.push(...payload.iconUrls);
      if (typeof payload.iconUrl === 'string' && payload.iconUrl) candidates.push(payload.iconUrl);
      if (next.homeUrl) candidates.push(...originIconCandidates(next.homeUrl));
      const logo = candidates.length
        ? await discover.fetchIconDataUrl(candidates, { timeout: 5000 })
        : '';
      next.logo = logo || '';
    }

    saveUserAdapter(next);
    adapters = getAdapters();
    const adapter = getAdapter(id);
    clearPageCache(adapter.id);
    profileCache.delete(adapter.id);
    return { ok: true, existed: false, entry: await adapterEntry(adapter) };
  });

  // 重新抓取自定义论坛的站点图标（手动）：抓不到时保留原来的图标
  ipcMain.handle('forum:refresh-icon', async (_event, id) => {
    const adapter = getAdapter(id);
    if (!adapter || !adapter.custom) throw new Error('只有自定义论坛可以更换图标');
    const { logo, color } = await fetchCustomLogo(adapter);
    if (!logo) throw new Error('没找到这个站点的图标，可以点「选择图片」手动换一张');
    const payload = saveCustomLogo(id, color ? { logo, color } : { logo });
    return { ok: true, ...payload };
  });

  // 从本地选一张图片当图标：缩成 128px PNG 存进配置，各种尺寸下都清晰
  ipcMain.handle('forum:choose-icon', async (_event, id) => {
    const adapter = getAdapter(id);
    if (!adapter || !adapter.custom) throw new Error('只有自定义论坛可以更换图标');
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: `选择「${adapter.name}」的图标`,
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'ico', 'svg'] }]
    });
    if (!picked || picked.canceled || !picked.filePaths || !picked.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const file = picked.filePaths[0];
    const stat = fs.statSync(file);
    if (stat.size > 4 * 1024 * 1024) throw new Error('图片太大了，请选 4 MB 以内的图片');
    const bytes = fs.readFileSync(file);
    let logo = '';
    if (/\.svg$/i.test(file)) {
      if (bytes.length > 200 * 1024) throw new Error('SVG 文件太大了，请换一张小一点的');
      logo = `data:image/svg+xml;base64,${bytes.toString('base64')}`;
    } else {
      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) throw new Error('读不出这张图片，请换一张 PNG / JPG / ICO 图片');
      const size = image.getSize();
      const longest = Math.max(size.width, size.height);
      const resized =
        longest > 128
          ? image.resize(
              size.width >= size.height
                ? { width: 128, quality: 'best' }
                : { height: 128, quality: 'best' }
            )
          : image;
      logo = `data:image/png;base64,${resized.toPNG().toString('base64')}`;
    }
    const payload = saveCustomLogo(id, { logo });
    return { ok: true, ...payload };
  });

  // 移除论坛：自定义的删配置文件，内置的记到 settings.hiddenForums（不删内置代码，可恢复）。
  // 两种都把这个站点的缓存、登录状态和 Cookie 清干净，避免“删了还在后台登录着”。
  ipcMain.handle('forum:remove-adapter', async (_event, id) => {
    const adapter = getAdapter(id);
    if (!adapter) throw new Error('论坛不存在');
    if (adapter.custom) removeUserAdapter(id);
    else hideBuiltinAdapter(id);
    adapters = getAdapters();
    clearPageCache(id);
    profileCache.delete(id);
    const flags = readAuthFlags();
    if (flags[id]) {
      delete flags[id];
      writeAuthFlags(flags);
    }
    try {
      await adapterSession(adapter).clearStorageData({ storages: ['cookies'] });
    } catch (_) {
      // 清理失败不影响移除
    }
    return { ok: true };
  });

  // 恢复被移除的内置论坛（不传 ids 即全部恢复）
  ipcMain.handle('forum:restore-forums', async (_event, ids) => {
    const restored = restoreBuiltinAdapters(Array.isArray(ids) ? ids : undefined);
    adapters = getAdapters();
    return { ok: true, restored };
  });

  // 设置弹窗：linux.do 内置代理开关、关闭最小化、阅读比例、被移除的内置论坛
  const settingsPayload = () => {
    const state = settings.getAll();
    return {
      linuxdoBuiltinProxy: state.linuxdoBuiltinProxy,
      closeToTray: state.closeToTray,
      readWidth: state.readWidth,
      readFont: state.readFont,
      autoCheckUpdate: state.autoCheckUpdate,
      hidden: hiddenAdapters(),
      builtins: builtinAdapters()
    };
  };

  ipcMain.handle('forum:get-settings', async () => settingsPayload());

  // 运行时可改的设置项
  ipcMain.handle('forum:set-setting', async (_event, payload) => {
    const key = payload && payload.key;
    const allowed = ['linuxdoBuiltinProxy', 'closeToTray', 'readWidth', 'readFont', 'autoCheckUpdate'];
    if (!allowed.includes(key)) throw new Error('不支持的设置项');
    let value = payload.value;
    if (key === 'linuxdoBuiltinProxy' || key === 'closeToTray' || key === 'autoCheckUpdate') value = Boolean(value);
    else if (key === 'readWidth') value = settings.clampNumber(value, 100, 60, 140);
    else if (key === 'readFont') value = settings.clampNumber(value, 100, 85, 130);
    settings.set(key, value);

    // 自动检查开关：关掉时取消待执行的检查，重新打开时稍后立刻查一次
    if (key === 'autoCheckUpdate') {
      if (value) scheduleAutoUpdate(800);
      else cancelAutoUpdate();
    }

    // 只有 linux.do 代理开关需要重载适配器与安全 DNS；其余设置直接落盘返回
    if (key !== 'linuxdoBuiltinProxy') return settingsPayload();

    const enabled = value;
    reloadAdapters();
    adapters = getAdapters();

    // 重新登记安全 DNS 端点并退出 DoH 模式：切到别的论坛或关闭开关都不该继续绕境外 DoH
    initSecureDns();
    secureDns.leave();

    const adapter = getAdapter('linuxdo');
    if (adapter) {
      clearPageCache(adapter.id);
      try {
        if (enabled && doh.userProxy()) {
          await adapterSession(adapter).setProxy({ proxyRules: doh.userProxy() });
        } else {
          // 关闭后回到系统代理（开了 VPN 的用户就走系统网络）
          await adapterSession(adapter).setProxy({ mode: 'system' });
        }
      } catch (_) {
        // 代理设置失败不影响开关本身
      }
      if (enabled) warmChromiumSites();
    }
    return settingsPayload();
  });

  ipcMain.handle('forum:auth-status', (_event, id) => isLoggedIn(id));

  ipcMain.handle('forum:page', async (_event, { id, url, kind, fresh }) => {
    const adapter = getAdapter(id);
    if (!adapter) throw new Error('未知论坛');
    scopeSecureDns(adapter);
    return loadPage(adapter, url, kind, { fresh: Boolean(fresh) });
  });

  // 虎扑「查看评论(N)」：页面上不渲染楼中楼，点开时才由这里去拉。
  // 按楼层缓存一会儿，反复展开/收起不用重复请求。
  ipcMain.handle('forum:hupu-comments', async (_event, { id, tid, pid }) => {
    const adapter = getAdapter(id || 'hupu');
    if (!adapter || !tid || !pid) return [];
    const key = `${tid}|${pid}`;
    const hit = commentCache.get(key);
    if (hit && hit.expires > Date.now()) return hit.list;
    scopeSecureDns(adapter);
    const list = await hupuTopic.fetchComments(adapter, String(tid), String(pid));
    if (list.length) commentCache.set(key, { list, expires: Date.now() + 120 * 1000 });
    while (commentCache.size > 200) commentCache.delete(commentCache.keys().next().value);
    return list;
  });

  // 回复翻页（一贴几十页）：追加模式，只回传这一页的楼层，
  // 由渲染层并到现有列表里，不重新加载整篇。
  ipcMain.handle('forum:more-replies', async (_event, { id, url }) => {
    const adapter = getAdapter(id || 'hupu');
    if (!adapter || !url) throw new Error('缺少参数');
    scopeSecureDns(adapter);

    // 虎扑详情走站点自己的 __NEXT_DATA__，有专门的增量解析
    if (adapter.id === 'hupu') {
      const html = await fetchPage(adapter, url);
      const parsed = hupuTopic.parseMore(html, adapter, url);
      if (!parsed) throw new Error('没有解析到回复');
      return parsed;
    }

    // Discourse（linux.do）：整篇接口一次只给 20 楼，翻页走 /t/{id}.json?page=N
    if (adapter.format === 'discourse') {
      const data = await fetchPage(adapter, discourse.toApiUrl(url, 'topic'));
      return discourse.parseMore(data, adapter, url);
    }

    // 其余站（4D4Y / V2EX / NGA）：抓下一页 HTML，只取回复，不重复主帖
    const html =
      adapter.render === 'browser'
        ? await browserRender.renderPage(adapter, url, 'topic')
        : await fetchPage(adapter, url);
    const parsed = parseTopic(html, adapter, url);
    if (!parsed || !Array.isArray(parsed.replies)) throw new Error('没有解析到回复');
    return { replies: parsed.replies, nextUrl: parsed.nextUrl || '', replyTotal: 0 };
  });

  // 悬停预热：渲染层鼠标停住时先把这页取回来放进缓存，点下去几乎是瞬开。
  ipcMain.handle('forum:warm', async (_event, { id, url, kind }) => {
    const adapter = getAdapter(id);
    if (!adapter || !url) return false;
    scopeSecureDns(adapter);
    try {
      await loadPage(adapter, url, kind);
      return true;
    } catch (_) {
      // 预热失败不打扰用户，真正点击时会再试一次
      return false;
    }
  });

  ipcMain.handle('forum:profile', async (_event, id) => {
    const adapter = getAdapter(id);
    if (!adapter) return null;
    scopeSecureDns(adapter);
    try {
      return await loadProfile(adapter);
    } catch (_) {
      return null;
    }
  });

  ipcMain.handle('forum:open-external', (_event, url) => safeExternal(url));

  // 自动更新：本地更新目录 + GitHub Releases（默认同时查），找到更高版本就交给界面。
  // 多个调用点（启动定时器 / 界面初始化 / 点击安装）共用一次请求，避免重复打 GitHub API。
  ipcMain.handle('forum:version', () => app.getVersion());

  ipcMain.handle('forum:update-check', async () => checkUpdates(true));

  ipcMain.handle('forum:update-install', async (event) => {
    const info = await checkUpdates();
    if (!info.hasUpdate) return { ok: false, reason: '已经是最新版本' };
    const ready = await updater.prepare(info, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('forum:update-progress', progress);
    });
    await updater.install(ready.file);
    // 安装器 /S 静默装完会用 --force-run 自己拉起新版本，这边先退干净
    setTimeout(() => app.quit(), 1200);
    return { ok: true, version: ready.latest };
  });

  // 主题变化：存下来（下次启动窗口底色直接正确），并同步窗口自身底色
  ipcMain.on('forum:set-theme', (_event, theme) => {
    if (!THEME_BG[theme]) return;
    writeState({ theme });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(THEME_BG[theme]);
      applyTitleBarOverlay(theme);
    }
  });

  ipcMain.handle('forum:login', async (_event, id) => {
    const adapter = getAdapter(id);
    if (!adapter || !adapter.auth || !adapter.auth.enabled) return false;

    if (isLoggedIn(adapter.id)) {
      await logout(adapter);
      return false;
    }

    // 登录窗走 Chromium，linux.do 的登录页同样需要 ECH
    scopeSecureDns(adapter);
    openLogin(adapter);
    return true;
  });

  ipcMain.handle('forum:logout', async (_event, id) => {
    const adapter = getAdapter(id);
    if (!adapter) return false;
    await logout(adapter);
    return true;
  });
}

function createWindow() {
  const state = readState();
  const saved = state.window || {};
  const bounds = {
    width: Number.isFinite(saved.width) ? saved.width : 1180,
    height: Number.isFinite(saved.height) ? saved.height : 820
  };
  if (
    Number.isFinite(saved.x) &&
    Number.isFinite(saved.y) &&
    insideSomeDisplay({ x: saved.x, y: saved.y, width: bounds.width, height: bounds.height })
  ) {
    bounds.x = Math.round(saved.x);
    bounds.y = Math.round(saved.y);
  }

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    ...(bounds.x === undefined ? {} : { x: bounds.x, y: bounds.y }),
    minWidth: 760,
    minHeight: 520,
    title: 'Forum Client',
    icon: path.join(__dirname, '../build/icon.ico'),
    // 一体式标题栏：隐藏系统标题栏，只用原生窗口控制键浮在工具栏右上角
    ...(process.platform === 'win32'
      ? { titleBarStyle: 'hidden', titleBarOverlay: titleBarOverlayFor(state.theme) }
      : {}),
    // 底色跟着主题走，深色模式下不会出现白边
    backgroundColor: THEME_BG[state.theme] || THEME_BG.apple,
    // 先不显示，等内容就绪再一次性呈现，避免白屏闪一下
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  Menu.setApplicationMenu(null);
  attachContextMenu(mainWindow);
  attachNavigationGuard(mainWindow);
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    if (saved.maximized) mainWindow.maximize();
  });

  mainWindow.on('resize', scheduleSaveBounds);
  mainWindow.on('move', scheduleSaveBounds);
  // 从托盘/后台切回窗口时顺手复查一次更新（10 分钟节流，且隔 1.5 秒再查，不挡窗口）
  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(false);
    if (!autoUpdateEnabled()) return;
    if (lastAutoCheckAt && Date.now() - lastAutoCheckAt < UPDATE_REFRESH_MS) return;
    scheduleAutoUpdate(UPDATE_FIRST_DELAY);
  });
  // 关闭按钮：默认隐藏到托盘（相当于最小化），设置里关掉后才是直接退出。
  // 真正退出（托盘菜单 / 更新安装）会先把 isQuitting 置位，让 close 直接放行。
  mainWindow.on('close', (event) => {
    saveWindowState();
    if (isQuitting) return;
    if (settings.getAll().closeToTray === false) return;
    event.preventDefault();
    if (createTray()) mainWindow.hide();
    else mainWindow.minimize();
  });

  // 补发加载期间被暂存的登录态变化
  mainWindow.webContents.on('did-finish-load', () => {
    if (!pendingAuthIds.size) return;
    const ids = Array.from(pendingAuthIds);
    pendingAuthIds.clear();
    for (const id of ids) notifyAuth(id);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// 启动预热：给需要的论坛挂代理、同步 Cookie，并用站点实际页面校正登录态。
// 其中 4D4Y 需要一个网络请求，不能让它拖慢窗口出现，因此外层限时。
// 关键原则：网络结果只能“确认未登录”，不能因为一次失败就把账号判成掉线。
async function warmUpSessions() {
  for (const adapter of adapters) {
    if (doh.configured(adapter) && doh.userProxy()) {
      try {
        await adapterSession(adapter).setProxy({ proxyRules: doh.userProxy() });
      } catch (_) {
        // 代理设置失败时仍按直连流程处理
      }
    }
    if (!adapter.auth || !adapter.auth.enabled) continue;

    let cookies = [];
    try {
      cookies = await syncCookies(adapter);
    } catch (_) {
      // 首次启动时没有历史 Cookie，忽略
    }

    const sig = cookieSignature(adapter, cookies);
    const previous = authState(adapter.id);

    // 连一个登录 Cookie 都没有：确定未登录（用户主动退出后就是这个状态）
    if (!sig) {
      if (setAuthState(adapter.id, { on: false, sig: '', at: Date.now() })) notifyAuth(adapter.id);
      continue;
    }

    // 磁盘上躺着有效的登录 Cookie，却记着“未登录”（上次误判或旧版本遗留）：
    // 先把界面摆正，不用等网络。登录 Cookie 在 = 账号就在。
    if (!previous.on && cookieLooksLoggedIn(adapter, cookies)) {
      if (setAuthState(adapter.id, { on: true, sig, at: Date.now() })) notifyAuth(adapter.id);
    }

    // 登录 Cookie 与上次一致：直接沿用上次结论，不再联网核验。
    // 服务端真把会话踢掉时，浏览会命中权限墙，那时再纠正（见 markLoggedOut）。
    if (previous.on && previous.sig === sig) continue;

    const verdict = await withSecureDns(adapter, () => determineLoggedIn(adapter, cookies));
    const next = resolveAuthState(adapter, cookies, previous, verdict);
    if (setAuthState(adapter.id, next)) {
      notifyAuth(adapter.id);
    }
  }
}

// 首屏之前的登录态对齐：只读磁盘上的 Cookie，不发任何网络请求。
// 目的只有一个——界面第一眼看到的状态就是对的，不要出现“明明登录着却显示要登录”。
async function primeAuthFromCookies() {
  for (const adapter of adapters) {
    if (!adapter.auth || !adapter.auth.enabled) continue;

    let cookies = [];
    try {
      cookies = await syncCookies(adapter);
    } catch (_) {
      continue;
    }

    const sig = cookieSignature(adapter, cookies);
    const previous = authState(adapter.id);

    if (!sig) {
      if (previous.on) setAuthState(adapter.id, { on: false, sig: '', at: Date.now() });
      continue;
    }
    // 老格式只有 true/false、没有指纹：补上，之后启动就能跳过联网核验
    if (previous.on && !previous.sig) {
      setAuthState(adapter.id, { on: true, sig, at: Date.now() });
      continue;
    }
    // 记着“未登录”但登录 Cookie 明明还在：直接摆正
    if (!previous.on && cookieLooksLoggedIn(adapter, cookies)) {
      setAuthState(adapter.id, { on: true, sig, at: Date.now() });
    }
  }
}

(async () => {
  // 单实例：客户端已经开着时再次双击快捷方式 / 从开始菜单启动，只把已有窗口叫到最前面，
  // 不再开第二个界面。拿不到锁的第二个进程在这里直接退出（不会再建窗口）。
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on('second-instance', () => {
    if (!app.isReady() || !mainWindow || mainWindow.isDestroyed()) {
      // 主窗口还在启动中：等 createWindow 完成后由 pendingFocus 接力
      pendingFocus = true;
      return;
    }
    showMainWindow();
    if (process.platform === 'win32' && !mainWindow.isFocused()) mainWindow.flashFrame(true);
  });

  // DoH 预解析放在 ready 之前，Chromium 才能应用 host-resolver-rules。
  await Promise.race([
    prepareDnsRules(),
    new Promise((resolve) => setTimeout(resolve, 5000))
  ]);

  app.whenReady().then(async () => {
    ensureUserAdaptersDir();
    adapters = getAdapters();
    // 只登记 ECH 站点需要的 DoH 端点，不切模式：
    // 真正切到 secure 是在用户进 linux.do 的那一刻（scopeSecureDns）
    initSecureDns();
    registerIpc();

    // 先把登录态按磁盘上的 Cookie 摆正（纯本地、毫秒级），再开窗。
    // 这样首屏的登录按钮/头像状态就是对的，不会先闪一下“未登录”。
    try {
      await primeAuthFromCookies();
    } catch (_) {
      // 对齐失败时按原状态显示，不影响使用
    }

    // 窗口先出来，别让登录态校正的几次网络请求挡住首屏。
    // 校正结果随后写回并通过 forum:auth-changed 通知界面。
    createWindow();
    if (pendingFocus) {
      pendingFocus = false;
      showMainWindow();
    }
    setTimeout(() => {
      warmUpSessions().catch(() => {});
      warmChromiumSites();
    }, 1200);

    // 老用户的自定义论坛可能是在「自动抓图标」之前添加的：窗口出来后悄悄补一次图标
    setTimeout(() => {
      backfillCustomLogos().catch(() => {});
    }, 2200);

    // 窗口出来后在后台静默查更新（本地目录 + GitHub Releases）：
    // 先等首屏渲染完（1.5s），有新版就推到界面（顶栏胶囊 + 大厅横幅），没有就什么都不做；
    // 查不到会退避重试、之后定期复查，见 runAutoUpdateCheck。
    scheduleAutoUpdate(UPDATE_FIRST_DELAY);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  });
})();

// 退出前把各分区的 Cookie / 存储刷进磁盘。
// persist: 分区平时会自动落盘，但强制结束进程、断电或更新覆盖安装时可能丢掉最近的写入，
// 结果就是“昨天还好好的，今天一开全要重新登录”。
app.on('before-quit', () => {
  // 先把「真正退出」标出来：否则 close 事件会以为用户只是点关闭，又把窗口藏回托盘
  isQuitting = true;
  for (const adapter of adapters) {
    try {
      const ses = adapterSession(adapter);
      ses.flushStorageData();
      ses.cookies.flushStore().catch(() => {});
    } catch (_) {
      // 单个分区失败不影响退出
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
