'use strict';

const $ = (id) => document.getElementById(id);

const ui = {
  chrome: $('chrome'),
  hallBtn: $('hallBtn'),
  forumBtn: $('forumBtn'),
  forumDot: $('forumDot'),
  forumName: $('forumName'),
  forumPanel: $('forumPanel'),
  fpInput: $('fpInput'),
  fpList: $('fpList'),
  tabs: $('tabs'),
  back: $('back'),
  forward: $('forward'),
  reload: $('reload'),
  histBtn: $('histBtn'),
  histPanel: $('histPanel'),
  histList: $('histList'),
  histTotal: $('histTotal'),
  histClear: $('histClear'),
  bmBtn: $('bmBtn'),
  bmPanel: $('bmPanel'),
  bmList: $('bmList'),
  bmTotal: $('bmTotal'),
  bmClear: $('bmClear'),
  bmInput: $('bmInput'),
  external: $('external'),
  login: $('login'),
  account: $('account'),
  accountBtn: $('accountBtn'),
  accountAvatar: $('accountAvatar'),
  accountName: $('accountName'),
  accountMenu: $('accountMenu'),
  menuAvatar: $('menuAvatar'),
  menuName: $('menuName'),
  menuSub: $('menuSub'),
  logout: $('logout'),
  unreadChip: $('unreadChip'),
  unreadText: $('unreadText'),
  searchBox: $('searchBox'),
  searchInput: $('searchInput'),
  searchCount: $('searchCount'),
  searchClose: $('searchClose'),
  searchBtn: $('searchBtn'),
  lightbox: $('lightbox'),
  lightboxImg: $('lightboxImg'),
  lightboxClose: $('lightboxClose'),
  themeBtn: $('themeBtn'),
  themePanel: $('themePanel'),
  themeGrid: $('themeGrid'),
  updateChip: $('updateChip'),
  updateText: $('updateText'),
  appVersion: $('appVersion'),
  checkUpdateBtn: $('checkUpdateBtn'),
  toTop: $('toTop'),
  view: $('view'),
  loading: $('loading'),
  error: $('error'),
  hall: $('hall'),
  list: $('list'),
  detail: $('detail'),
  addModal: $('addModal'),
  addForm: $('addForm'),
  addUrl: $('addUrl'),
  addSubmit: $('addSubmit'),
  addClose: $('addClose'),
  addCancel: $('addCancel'),
  addStatus: $('addStatus'),
  addResult: $('addResult'),
  addName: $('addName'),
  addKind: $('addKind'),
  addDetail: $('addDetail'),
  addConfirm: $('addConfirm'),
  settingsModal: $('settingsModal'),
  settingsClose: $('settingsClose'),
  setLinuxdoProxy: $('setLinuxdoProxy'),
  setCloseToTray: $('setCloseToTray'),
  setAutoUpdate: $('setAutoUpdate'),
  setCheckUpdate: $('setCheckUpdate'),
  setUpdateHint: $('setUpdateHint'),
  setAppVer: $('setAppVer'),
  setBuiltinHint: $('setBuiltinHint'),
  setHiddenList: $('setHiddenList'),
  setCustomHint: $('setCustomHint'),
  setCustomList: $('setCustomList'),
  setStatus: $('setStatus'),
  setReadWidth: $('setReadWidth'),
  setReadWidthVal: $('setReadWidthVal'),
  setReadFont: $('setReadFont'),
  setReadFontVal: $('setReadFontVal'),
  tabManageBtn: $('tabManageBtn'),
  tabsModal: $('tabsModal'),
  tabsClose: $('tabsClose'),
  tabsMgrList: $('tabsMgrList'),
  tabsAddForm: $('tabsAddForm'),
  tabsAddName: $('tabsAddName'),
  tabsAddUrl: $('tabsAddUrl'),
  tabsAddSubmit: $('tabsAddSubmit'),
  tabsMgrStatus: $('tabsMgrStatus'),
  tabsReset: $('tabsReset'),
  tabsDone: $('tabsDone')
};

// 用户级设置：linux.do 内置代理开关、关闭最小化、阅读比例、被移除的内置论坛（由主进程持久化）
let appSettings = {
  linuxdoBuiltinProxy: true,
  closeToTray: true,
  readWidth: 100,
  readFont: 100,
  autoCheckUpdate: true,
  hidden: [],
  builtins: []
};

let adapters = [];
let adapter = null;
// 大厅是两级结构的第一级：没有“当前论坛”可指，顶栏和标签栏都要换形态
let inHall = false;
let lastForumId = '';
let panelItems = [];
let panelIndex = 0;
let historyStack = [];
let historyIndex = -1;
let current = null;
let loggedIn = false;
let lastList = null;
let onlyUnread = false;
// 标题过滤：listQuery 是真正生效的关键词，searchOpen 只决定输入框露不露。
// 进帖子再返回时查询词要留着，否则翻一遍回来过滤条件就丢了。
let listQuery = '';
let searchOpen = false;
let focusIndex = -1;
// 置顶帖默认折叠：它们常年不动，占着列表最上面，把当天的新帖挤下去。
// 记得住用户的选择，主动展开过就一直展开。
let pinsOpen = (() => {
  try {
    return localStorage.getItem('forum-client:pins-open') === '1';
  } catch (_) {
    return false;
  }
})();
let accountToken = 0;
// 当前高亮的板块。翻页时 URL 会变成 ?p=2，靠 id 才能继续高亮原板块。
let activeTabId = '';
// 每次导航自增；请求回来时序号已变说明用户又点了别处，结果直接丢弃。
let navToken = 0;
// 并发加载计数：连点两个帖子时，先回来的那个不会把进度条关掉。
let pendingLoads = 0;

function initial(name) {
  return String(name || '?').trim().charAt(0).toUpperCase();
}

// 低饱和莫兰迪色板：同一作者始终得到同一组配色，安静、易区分、对比度可读。
// Apple 系统色浅色调（背景 12% 着色 + 同色系深字），头像看起来像 iOS 联系人
const AVATAR_TONES = [
  ['rgba(0, 122, 255, 0.12)', '#0a68d6'],
  ['rgba(88, 86, 214, 0.13)', '#5450c8'],
  ['rgba(255, 149, 0, 0.15)', '#b86200'],
  ['rgba(52, 199, 89, 0.15)', '#1c8a3c'],
  ['rgba(255, 55, 95, 0.12)', '#d02850'],
  ['rgba(50, 173, 230, 0.15)', '#0d7dac'],
  ['rgba(175, 82, 222, 0.13)', '#8a3cb4'],
  ['rgba(162, 132, 94, 0.17)', '#7d6040']
];

function avatarTone(name) {
  const key = String(name || '');
  let hash = 5381;
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) + hash + key.charCodeAt(i)) >>> 0;
  const [bg, fg] = AVATAR_TONES[hash % AVATAR_TONES.length];
  return `background:${bg};color:${fg}`;
}

/* --------------------------------------------------------------------------
   论坛身份：签名色 + 首字标记
   -------------------------------------------------------------------------- */
// 每站一个低饱和签名色，配 5 套背景主题都不抢眼。
// 自定义论坛按 id 落到备用色板，同一个站点每次都得到同一色。
const FORUM_COLORS = {
  v2ex: '#0a74e6',
  '4d4y': '#cf7a2c',
  nga: '#b0882c',
  hupu: '#df4a42',
  linuxdo: '#6b5ce0'
};
const FALLBACK_COLORS = [
  '#0a74e6',
  '#cf7a2c',
  '#b0882c',
  '#df4a42',
  '#6b5ce0',
  '#2f8f5b',
  '#8b55c9',
  '#c54d7a'
];

function forumColor(item) {
  if (item && item.color) return item.color;
  const id = String((item && item.id) || '');
  if (FORUM_COLORS[id]) return FORUM_COLORS[id];

  let hash = 5381;
  for (let i = 0; i < id.length; i++) hash = ((hash << 5) + hash + id.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

// 方块里的字：英文取前两位，中文取首字
function markOf(name) {
  const text = String(name || '?').trim();
  if (!text) return '?';
  if (/^[\x20-\x7f]+$/.test(text)) return text.slice(0, 2).toUpperCase();
  return text.charAt(0);
}

function hostOf(url) {
  try {
    // global.v2ex.co / bbs.nga.cn 这类子域对读者没有信息量，只留主域名
    return new URL(url).hostname.replace(/^(?:www|bbs|global|m)\./, '');
  } catch (_) {
    return '';
  }
}

// 签名色只写到 --forum / --forum-soft / --forum-line，不动 --accent，
// 这样换论坛不会把用户选的背景方案带跑。
function applyForumSkin(item) {
  const root = document.documentElement;
  if (!item) {
    root.style.removeProperty('--forum');
    root.style.removeProperty('--forum-soft');
    root.style.removeProperty('--forum-line');
    return;
  }
  const color = forumColor(item);
  root.style.setProperty('--forum', color);
  root.style.setProperty('--forum-soft', `color-mix(in srgb, ${color} 12%, transparent)`);
  root.style.setProperty('--forum-line', `color-mix(in srgb, ${color} 34%, transparent)`);
}

function updateChrome() {
  ui.chrome.classList.toggle('is-hall', inHall);
  ui.hallBtn.classList.toggle('hidden', inHall);
  const label = inHall ? '论坛' : adapter ? adapter.name : '论坛';
  ui.forumName.textContent = label;
  ui.forumName.title = label;
  ui.forumDot.classList.toggle('muted', inHall);
  ui.forumBtn.setAttribute('aria-expanded', String(!ui.forumPanel.classList.contains('hidden')));
  // 大厅没有"当前页面"，刷新和开外链都无从下手
  ui.external.disabled = inHall;
  ui.reload.disabled = inHall;
}

function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

// Electron 会把 IPC 异常包装成 “Error invoking remote method 'forum:page': Error: ...”。
function friendlyError(error) {
  let message = String((error && error.message) || error || '加载失败');
  const match = /remote method[^\n]*?:\s*(?:Error:\s*)?(.+)$/i.exec(message);
  if (match) message = match[1];
  message = message.trim();
  return message || '加载失败';
}

/* --------------------------------------------------------------------------
   界面背景（主题）
   -------------------------------------------------------------------------- */
const THEME_KEY = 'forum-client:theme';

const THEMES = [
  {
    id: 'apple',
    name: '浅色',
    desc: '默认 · macOS 风格',
    swatch: ['#f5f5f7', '#ffffff', '#0071e3']
  },
  {
    id: 'night',
    name: '深色',
    desc: '深色模式 · 原生夜间体验',
    swatch: ['#161618', '#242426', '#0a84ff']
  },
  {
    id: 'mint',
    name: '护眼绿',
    desc: '豆沙绿 · 久看最放松',
    swatch: ['#e6efe1', '#e2ecdc', '#3f6b45']
  },
  {
    id: 'sepia',
    name: '米黄羊皮',
    desc: '暖黄 · 纸书质感',
    swatch: ['#efe5d0', '#fbf4e4', '#8a6a3a']
  }
];
// 旧版主题名映射：paper / snow 归入浅色，已移除的旧色仍保留 night
const LEGACY_THEMES = { paper: 'apple', snow: 'apple' };

function buildThemeGrid() {
  ui.themeGrid.innerHTML = '';
  for (const theme of THEMES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-card';
    button.dataset.theme = theme.id;
    button.innerHTML = `
      <span class="theme-preview" style="background:${theme.swatch[0]}">
        <span class="theme-bar" style="background:${theme.swatch[1]}"></span>
        <span class="theme-dot" style="background:${theme.swatch[2]}"></span>
      </span>
      <span class="theme-text">
        <strong>${escapeHtml(theme.name)}</strong>
        <small>${escapeHtml(theme.desc)}</small>
      </span>
    `;
    button.addEventListener('click', () => {
      applyTheme(theme.id);
      closeThemePanel();
    });
    ui.themeGrid.appendChild(button);
  }
}

function applyTheme(id, persist = true) {
  const wanted = LEGACY_THEMES[id] || id;
  const theme = THEMES.find((item) => item.id === wanted) || THEMES[0];
  // 主题挂在 <html> 上（不是 body）：内联脚本可在首帧前生效，深色模式启动不闪白。
  document.documentElement.dataset.theme = theme.id;
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme.id);
    } catch (_) {
      // 存储不可用时仅本次生效
    }
  }
  // 让窗口本身（缩放/resize 露出的底色）也跟随主题
  if (window.forumApi && window.forumApi.setTheme) window.forumApi.setTheme(theme.id);
  for (const card of ui.themeGrid.children) {
    card.classList.toggle('active', card.dataset.theme === theme.id);
    card.setAttribute('aria-pressed', String(card.dataset.theme === theme.id));
  }
}

function toggleThemePanel() {
  const willOpen = ui.themePanel.classList.contains('hidden');
  closeAccountMenu();
  closeHistoryPanel();
  closeBookmarks();
  ui.themePanel.classList.toggle('hidden', !willOpen);
}

function closeThemePanel() {
  ui.themePanel.classList.add('hidden');
}

/* --------------------------------------------------------------------------
   已读记录：点过的帖子与未读视觉区分
   -------------------------------------------------------------------------- */
const READ_KEY = 'forum-client:read';
const READ_LIMIT = 1500;

// 帖子身份只看「哪一篇」：Discuz 的 sid、列表页码、楼层锚点都要抹掉，
// 否则刷新后同一篇帖子换了地址，已读/历史就对不上了。
const { normalizeTopicUrl } = window.ForumUrlKeys;

function topicKey(url) {
  return normalizeTopicUrl(url, location.href);
}

// 老数据是按带 sid 的整串地址存的：载入时顺手归一，同一篇留最晚的已读时间，
// 免得升级后所有已读一次性变成未读。
function loadReadMap() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(READ_KEY) || '{}');
  } catch (_) {
    data = {};
  }
  if (!data || typeof data !== 'object') return {};
  const migrated = {};
  for (const [forumId, bucket] of Object.entries(data)) {
    if (!bucket || typeof bucket !== 'object') continue;
    const next = {};
    for (const [rawUrl, time] of Object.entries(bucket)) {
      const key = topicKey(rawUrl);
      const stamp = Number(time) || 0;
      if (!next[key] || next[key] < stamp) next[key] = stamp;
    }
    migrated[forumId] = next;
  }
  return migrated;
}

let readMap = loadReadMap();

function isRead(url) {
  const bucket = adapter && readMap[adapter.id];
  return Boolean(bucket && bucket[topicKey(url)]);
}

function markRead(url) {
  if (!adapter || !url) return;
  const bucket = readMap[adapter.id] || (readMap[adapter.id] = {});
  bucket[topicKey(url)] = Date.now();

  const keys = Object.keys(bucket);
  if (keys.length > READ_LIMIT) {
    keys
      .sort((a, b) => bucket[a] - bucket[b])
      .slice(0, keys.length - READ_LIMIT)
      .forEach((key) => delete bucket[key]);
  }
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(readMap));
  } catch (_) {
    // 超限或禁用存储时忽略，不影响浏览
  }
}

/* --------------------------------------------------------------------------
   观看历史：打开过的帖子
   -------------------------------------------------------------------------- */
// 和「已读」只记一枚标记不同，这里得能重新点回去，所以连标题和出处一起存。
// 只落在本机 localStorage：这是阅读痕迹，不该跟着账号走。
// 跨论坛汇总 —— 想找的是“昨天看的那篇”，而不是“V2EX 里看过的”。
const HISTORY_KEY = 'forum-client:history';
const HISTORY_LIMIT = 400;

// 同一篇帖子的翻页地址要认成同一条，否则回一次贴就多出一条记录。
// 归一交给 topicKey 同一个函数：Discuz 的 sid/页码、虎扑的 -2.html、
// Discourse 的 /t/slug/123/4 楼层都归到帖子本身。V2EX 的 /t/123456 只有一个
// 路径段，不会被误伤。
function historyKey(url) {
  return normalizeTopicUrl(url, location.href);
}

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const list = raw
      .filter((item) => item && item.url && item.forumId)
      .map((item) => ({
        url: historyKey(item.url),
        title: String(item.title || item.url),
        forumId: String(item.forumId),
        forumName: String(item.forumName || item.forumId),
        node: String(item.node || ''),
        time: Number(item.time) || 0
      }));
    // 老记录里同一篇可能因为 sid/页码存了好几条，合并成一条（留最新的）
    const byUrl = new Map();
    for (const item of list) {
      const prev = byUrl.get(item.url);
      if (!prev || prev.time < item.time) byUrl.set(item.url, item);
    }
    return Array.from(byUrl.values())
      .sort((a, b) => b.time - a.time)
      .slice(0, HISTORY_LIMIT);
  } catch (_) {
    return [];
  }
}

let viewLog = loadHistory();

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(viewLog));
  } catch (_) {
    // 存储满了就砍一半再写：宁可少记几条，也别让记录功能从此静默失效
    viewLog = viewLog.slice(0, Math.floor(HISTORY_LIMIT / 2));
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(viewLog));
    } catch (_) {}
  }
}

function recordView(url, data) {
  if (!adapter) return;
  const key = historyKey(url);
  // 个别站点偶发解析不到标题/节点，这回就把上次记的留着，别让一条记录退化成裸链接
  const previous = viewLog.find((item) => item.url === key);
  const title = String((data && data.title) || '').trim() || (previous && previous.title) || key;
  const node = String((data && data.node) || '').trim() || (previous && previous.node) || '';
  // 再看一次不是新记录：提到最前面、刷新时间即可，列表里不该出现两条一模一样的标题
  viewLog = [
    {
      url: key,
      title,
      forumId: adapter.id,
      forumName: adapter.name,
      node,
      time: Date.now()
    },
    ...viewLog.filter((item) => item.url !== key)
  ].slice(0, HISTORY_LIMIT);
  saveHistory();

  // 帖子被改了标题：书架里那条跟着刷新，否则收藏列表会一直挂着旧标题
  const shelf = bookshelf.find((item) => item.url === key);
  if (shelf && (shelf.title !== title || shelf.node !== node)) {
    if (title && title !== key) shelf.title = title;
    if (node) shelf.node = node;
    saveBookmarks();
    if (!ui.bmPanel.classList.contains('hidden')) renderBookmarks();
  }
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function clockLabel(time) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

// 按天分组的标题：今天/昨天直接说，今年省掉年份
function dayLabel(time) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return '今天';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return '昨天';
  const md = `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  return date.getFullYear() === now.getFullYear() ? md : `${date.getFullYear()} 年 ${md}`;
}

function renderHistory() {
  const items = viewLog.slice().sort((a, b) => b.time - a.time);
  ui.histTotal.textContent = items.length ? `${items.length} 条` : '';
  ui.histClear.classList.toggle('hidden', !items.length);

  if (!items.length) {
    ui.histList.innerHTML = `
      <div class="hist-empty">
        还没有看过帖子
        <br />
        <small>打开任意一个主题后会自动记在这里</small>
      </div>`;
    return;
  }

  let html = '';
  let day = '';
  for (const entry of items) {
    const label = dayLabel(entry.time);
    if (label !== day) {
      day = label;
      html += `<div class="hist-day">${escapeHtml(label)}</div>`;
    }
    // 自定义论坛可能自带配色，能查到就沿用；查不到（论坛已被删）按 id 落到备用色板
    const tone = adapters.find((item) => item.id === entry.forumId) || { id: entry.forumId };
    const meta = [entry.forumName, entry.node, clockLabel(entry.time)].filter(Boolean).join(' · ');
    html += `
      <div class="hist-row" role="menuitem" tabindex="0" data-key="${escapeHtml(entry.url)}" style="--item-color:${escapeHtml(forumColor(tone))}">
        <span class="hist-mark">${escapeHtml(markOf(entry.forumName))}</span>
        <span class="hist-text">
          <span class="hist-title">${escapeHtml(entry.title)}</span>
          <span class="hist-meta">${escapeHtml(meta)}</span>
        </span>
        <span class="hist-del" role="button" title="从历史中移除" aria-label="从历史中移除">×</span>
      </div>`;
  }
  ui.histList.innerHTML = html;
}

function openHistoryPanel() {
  closeAccountMenu();
  closeThemePanel();
  closeForumPanel();
  closeBookmarks();
  renderHistory();
  ui.histPanel.classList.remove('hidden');
  ui.histBtn.setAttribute('aria-expanded', 'true');
  // 打开时列表回到最上面：找的总是最近那一篇
  ui.histList.scrollTop = 0;
  // 焦点落在最近那条上：接着按 ↑↓ 就能走、回车即打开，不必先动鼠标
  const first = ui.histList.querySelector('.hist-row');
  if (first) {
    try {
      first.focus({ preventScroll: true });
    } catch (_) {
      first.focus();
    }
  }
}

function closeHistoryPanel() {
  if (ui.histPanel.classList.contains('hidden')) return;
  ui.histPanel.classList.add('hidden');
  ui.histBtn.setAttribute('aria-expanded', 'false');
}

function toggleHistoryPanel() {
  if (ui.histPanel.classList.contains('hidden')) openHistoryPanel();
  else closeHistoryPanel();
}

function removeHistory(key) {
  viewLog = viewLog.filter((item) => item.url !== key);
  saveHistory();
  renderHistory();
}

// 清空要点两下：历史攒了几个月，误点一次就全没了
let histClearTimer = null;
function clearHistory() {
  if (!viewLog.length) return;
  if (!ui.histClear.classList.contains('armed')) {
    ui.histClear.classList.add('armed');
    ui.histClear.textContent = '确认清空';
    histClearTimer = setTimeout(() => {
      ui.histClear.classList.remove('armed');
      ui.histClear.textContent = '清空';
    }, 3200);
    return;
  }
  if (histClearTimer) {
    clearTimeout(histClearTimer);
    histClearTimer = null;
  }
  ui.histClear.classList.remove('armed');
  ui.histClear.textContent = '清空';
  viewLog = [];
  saveHistory();
  renderHistory();
}

function openHistoryEntry(key) {
  const entry = viewLog.find((item) => item.url === key);
  if (!entry) return;
  closeHistoryPanel();
  const found = adapters.find((item) => item.id === entry.forumId);
  // 论坛配置被删掉了：这条已经回不去，留着只会一直点不动
  if (!found) {
    removeHistory(key);
    return;
  }
  if (inHall || !adapter || adapter.id !== found.id) {
    selectForum(found.id, { url: entry.url, kind: 'topic' });
    return;
  }
  go(entry.url, 'topic');
}

/* --------------------------------------------------------------------------
   收藏：自己挑出来、想再看的帖子
   -------------------------------------------------------------------------- */
// 和历史一样只落本机。「看过什么」是自动流水，「留着什么」是自己挑的书架，
// 所以不自动过期，上限也按书架的量级给到 500。
const BOOKMARK_KEY = 'forum-client:bookmarks';
const BOOKMARK_LIMIT = 500;

function loadBookmarks() {
  try {
    const raw = JSON.parse(localStorage.getItem(BOOKMARK_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const list = raw
      .filter((item) => item && item.url && item.forumId)
      .map((item) => ({
        url: historyKey(item.url),
        title: String(item.title || item.url),
        forumId: String(item.forumId),
        forumName: String(item.forumName || item.forumId),
        node: String(item.node || ''),
        author: String(item.author || ''),
        time: Number(item.time) || 0
      }));
    // 同历史：老记录按整串地址存过，归一后可能有重复，合并成一条（留最新的）
    const byUrl = new Map();
    for (const item of list) {
      const prev = byUrl.get(item.url);
      if (!prev || prev.time < item.time) byUrl.set(item.url, item);
    }
    return Array.from(byUrl.values())
      .sort((a, b) => b.time - a.time)
      .slice(0, BOOKMARK_LIMIT);
  } catch (_) {
    return [];
  }
}

let bookshelf = loadBookmarks();
// 收藏才写盘，所以清空搜索框这类纯视图操作不会碰存储
let bmQuery = '';

function saveBookmarks() {
  try {
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(bookshelf));
  } catch (_) {
    // 同 saveHistory：满了先砍一半再写，别让收藏从此静默失效
    bookshelf = bookshelf.slice(0, Math.floor(BOOKMARK_LIMIT / 2));
    try {
      localStorage.setItem(BOOKMARK_KEY, JSON.stringify(bookshelf));
    } catch (_) {}
  }
}

// 地址和历史用同一套归一（去锚点/分页、Discourse 楼层归并），
// 这样「收的是第 3 页」「再从第 1 页打开」不会变成两篇。
function bookmarkOf(url) {
  const key = historyKey(url);
  return bookshelf.find((item) => item.url === key) || null;
}

function isBookmarked(url) {
  return Boolean(url) && Boolean(bookmarkOf(url));
}

// 星标状态就地改，不重渲染整页——重渲染会丢掉滚动位置和选中
function paintDetailStar() {
  const btn = ui.detail.querySelector('.detail-star');
  if (!btn) return;
  const on = Boolean(current && current.kind === 'topic' && isBookmarked(current.url));
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.setAttribute('aria-label', on ? '取消收藏这篇帖子' : '收藏这篇帖子');
  btn.title = on ? '取消收藏 (S)' : '收藏 (S)';
}

function removeBookmark(key) {
  const before = bookshelf.length;
  bookshelf = bookshelf.filter((item) => item.url !== key);
  if (bookshelf.length === before) return;
  saveBookmarks();
  if (!ui.bmPanel.classList.contains('hidden')) renderBookmarks();
  paintDetailStar();
}

// 返回值：true = 刚收进去，false = 刚取消，null = 当前不在帖子里
function toggleCurrentBookmark() {
  if (!current || current.kind !== 'topic' || !adapter) return null;
  const key = historyKey(current.url);
  if (bookshelf.some((item) => item.url === key)) {
    removeBookmark(key);
    return false;
  }
  const data = current.data || {};
  bookshelf = [
    {
      url: key,
      title: String(data.title || '').trim() || key,
      forumId: adapter.id,
      forumName: adapter.name,
      node: String(data.node || '').trim(),
      author: String(data.author || '').trim(),
      time: Date.now()
    },
    ...bookshelf
  ].slice(0, BOOKMARK_LIMIT);
  saveBookmarks();
  paintDetailStar();
  if (!ui.bmPanel.classList.contains('hidden')) renderBookmarks();
  // 星标弹一下：没有提示条，这一点动画就是「收进去了」的回执
  const btn = ui.detail.querySelector('.detail-star');
  if (btn) {
    btn.classList.remove('bump');
    // 强制回流，否则连续两次收藏/取消时动画不会重播
    void btn.offsetWidth;
    btn.classList.add('bump');
  }
  return true;
}

function renderBookmarks() {
  const keyword = bmQuery.trim().toLowerCase();
  const total = bookshelf.length;
  const sorted = bookshelf.slice().sort((a, b) => b.time - a.time);
  const visible = keyword
    ? sorted.filter((item) =>
        [item.title, item.node, item.forumName].some((value) =>
          String(value).toLowerCase().includes(keyword)
        )
      )
    : sorted;

  ui.bmTotal.textContent = total ? (keyword ? `${visible.length}/${total} 篇` : `${total} 篇`) : '';
  ui.bmClear.classList.toggle('hidden', !total);

  if (!total) {
    ui.bmList.innerHTML = `
      <div class="hist-empty">
        还没有收藏
        <br />
        <small>在帖子页点标题右侧的星标，或按 S</small>
      </div>`;
    return;
  }
  if (!visible.length) {
    ui.bmList.innerHTML = `<div class="hist-empty">没有匹配「${escapeHtml(bmQuery.trim())}」的收藏</div>`;
    return;
  }

  // 按论坛分组：书架是「我在各处留了什么」，按来源翻比按时间翻更好找。
  // 组顺序跟着各组最新一条走，刚收的那站浮到最前。
  const groups = [];
  const index = new Map();
  for (const entry of visible) {
    let group = index.get(entry.forumId);
    if (!group) {
      const tone = adapters.find((item) => item.id === entry.forumId) || { id: entry.forumId };
      group = { id: entry.forumId, name: entry.forumName, color: forumColor(tone), items: [] };
      index.set(entry.forumId, group);
      groups.push(group);
    }
    group.items.push(entry);
  }
  groups.sort((a, b) => b.items[0].time - a.items[0].time);

  let html = '';
  for (const group of groups) {
    html += `
      <div class="hist-day bm-day" style="--item-color:${escapeHtml(group.color)}">
        <span class="bm-day-dot"></span>
        <span class="bm-day-name">${escapeHtml(group.name)}</span>
        <span class="bm-day-count">${group.items.length}</span>
      </div>`;
    for (const entry of group.items) {
      // 明确写成「今天收藏」：同一行里既有发帖时间也有收藏时间的话，
      // 一个光秃秃的「今天」很容易被读成帖子什么时候发的
      const meta = [entry.node, entry.author, dayLabel(entry.time) && `${dayLabel(entry.time)}收藏`]
        .filter(Boolean)
        .join(' · ');
      // 行里不再挂论坛色块：分组标题已经写明了是哪一站，同一组里重复 3 次
      // 只是噪音，还会把标题压窄一截
      html += `
        <div class="hist-row" role="menuitem" tabindex="0" data-key="${escapeHtml(entry.url)}">
          <span class="hist-text">
            <span class="hist-title">${escapeHtml(entry.title)}</span>
            <span class="hist-meta">${escapeHtml(meta)}</span>
          </span>
          <span class="hist-del" role="button" title="取消收藏" aria-label="取消收藏">×</span>
        </div>`;
    }
  }
  ui.bmList.innerHTML = html;
}

function openBookmarks() {
  closeAccountMenu();
  closeThemePanel();
  closeForumPanel();
  closeHistoryPanel();
  // 每次打开都从整架书开始看：上次的搜索词留着会让人以为收藏只剩那几条
  bmQuery = '';
  ui.bmInput.value = '';
  renderBookmarks();
  ui.bmPanel.classList.remove('hidden');
  ui.bmBtn.setAttribute('aria-expanded', 'true');
  ui.bmList.scrollTop = 0;
  const first = ui.bmList.querySelector('.hist-row');
  if (first) {
    try {
      first.focus({ preventScroll: true });
    } catch (_) {
      first.focus();
    }
  }
}

function closeBookmarks() {
  if (ui.bmPanel.classList.contains('hidden')) return;
  ui.bmPanel.classList.add('hidden');
  ui.bmBtn.setAttribute('aria-expanded', 'false');
}

function toggleBookmarks() {
  if (ui.bmPanel.classList.contains('hidden')) openBookmarks();
  else closeBookmarks();
}

// 清空同样点两下：书架是自己一篇篇攒的，误点一次不该全没
let bmClearTimer = null;
function clearBookmarks() {
  if (!bookshelf.length) return;
  if (!ui.bmClear.classList.contains('armed')) {
    ui.bmClear.classList.add('armed');
    ui.bmClear.textContent = '确认清空';
    bmClearTimer = setTimeout(() => {
      ui.bmClear.classList.remove('armed');
      ui.bmClear.textContent = '清空';
    }, 3200);
    return;
  }
  if (bmClearTimer) {
    clearTimeout(bmClearTimer);
    bmClearTimer = null;
  }
  ui.bmClear.classList.remove('armed');
  ui.bmClear.textContent = '清空';
  bookshelf = [];
  bmQuery = '';
  ui.bmInput.value = '';
  saveBookmarks();
  renderBookmarks();
  paintDetailStar();
}

function openBookmarkEntry(key) {
  const entry = bookshelf.find((item) => item.url === key);
  if (!entry) return;
  closeBookmarks();
  const found = adapters.find((item) => item.id === entry.forumId);
  // 论坛配置被删掉了：这条已经打不开，留在书架上只会一直点不动
  if (!found) {
    removeBookmark(key);
    return;
  }
  if (inHall || !adapter || adapter.id !== found.id) {
    selectForum(found.id, { url: entry.url, kind: 'topic' });
    return;
  }
  go(entry.url, 'topic');
}

/* --------------------------------------------------------------------------
   视图切换
   -------------------------------------------------------------------------- */
function show(name) {
  ui.error.classList.add('hidden');
  ui.hall.classList.add('hidden');
  ui.list.classList.add('hidden');
  ui.detail.classList.add('hidden');
  ui[name].classList.remove('hidden');
}

// 加载只驱动顶部细进度条，不隐藏当前内容，避免整页闪烁与空白占位。
// 缓存命中的请求几毫秒就回来了，延迟 120ms 再显示进度条，免得一闪而过。
let busyTimer = null;
function setBusy(delta) {
  pendingLoads = Math.max(0, pendingLoads + delta);

  if (pendingLoads === 0) {
    if (busyTimer) {
      clearTimeout(busyTimer);
      busyTimer = null;
    }
    ui.loading.classList.add('hidden');
    ui.view.classList.remove('is-loading');
    return;
  }

  if (!busyTimer) {
    busyTimer = setTimeout(() => {
      busyTimer = null;
      if (pendingLoads > 0) {
        ui.loading.classList.remove('hidden');
        // 内容轻微淡出，明确“正在换页”，但不像转圈那样打断阅读
        ui.view.classList.add('is-loading');
      }
    }, 120);
  }
}

/* --------------------------------------------------------------------------
   论坛切换面板
   -------------------------------------------------------------------------- */
function renderPanelList(query = '') {
  const q = String(query).trim().toLowerCase();
  panelItems = adapters.filter((item) => {
    if (!q) return true;
    return (
      String(item.name).toLowerCase().includes(q) ||
      String(item.id).toLowerCase().includes(q) ||
      hostOf(item.homeUrl).includes(q)
    );
  });

  if (!panelItems.length) {
    ui.fpList.innerHTML = '<div class="fp-empty">没有匹配的论坛</div>';
    panelIndex = -1;
    return;
  }

  if (panelIndex < 0 || panelIndex >= panelItems.length) panelIndex = 0;

  ui.fpList.innerHTML = panelItems
    .map((item, index) => {
      const isCurrent = !inHall && adapter && item.id === adapter.id;
      const tabs = (item.tabs || []).length;
      const tag = isCurrent
        ? '<span class="fp-tag current">当前</span>'
        : tabs
          ? `<span class="fp-tag">${tabs} 版</span>`
          : '';
      return `
      <button class="fp-item${index === panelIndex ? ' active' : ''}" type="button" role="menuitem" data-forum-id="${escapeHtml(item.id)}" style="--item-color:${escapeHtml(forumColor(item))}">
        <span class="fp-mark${
          item.custom ? (item.logo ? ' fp-logo' : ' fp-letter') : ''
        }">${
          item.custom && item.logo
            ? `<img src="${escapeHtml(item.logo)}" alt="" draggable="false" />`
            : escapeHtml(markOf(item.name))
        }</span>
        <span class="fp-text">
          <span class="fp-name">${escapeHtml(item.name)}</span>
          <span class="fp-host">${escapeHtml(hostOf(item.homeUrl))}</span>
        </span>
        ${tag}
      </button>`;
    })
    .join('');
}

function updatePanelActive(scroll = false) {
  const items = ui.fpList.querySelectorAll('.fp-item');
  items.forEach((node, index) => node.classList.toggle('active', index === panelIndex));
  if (scroll && items[panelIndex]) items[panelIndex].scrollIntoView({ block: 'nearest' });
}

function openForumPanel() {
  if (!adapters.length) return;
  closeAccountMenu();
  closeThemePanel();
  closeHistoryPanel();
  closeBookmarks();
  panelIndex = inHall ? 0 : Math.max(0, adapters.findIndex((item) => adapter && item.id === adapter.id));
  ui.fpInput.value = '';
  renderPanelList('');
  // 论坛少时收起搜索框，面板短一点更像菜单而不是对话框
  ui.forumPanel.classList.toggle('compact', adapters.length <= 6);
  ui.forumPanel.classList.remove('hidden');
  ui.forumBtn.setAttribute('aria-expanded', 'true');
  if (adapters.length > 6) ui.fpInput.focus();
  updatePanelActive(true);
}

function closeForumPanel() {
  if (ui.forumPanel.classList.contains('hidden')) return;
  ui.forumPanel.classList.add('hidden');
  ui.forumBtn.setAttribute('aria-expanded', 'false');
}

function toggleForumPanel() {
  if (ui.forumPanel.classList.contains('hidden')) openForumPanel();
  else closeForumPanel();
}

function movePanelFocus(delta) {
  if (!panelItems.length) return;
  panelIndex = (panelIndex + delta + panelItems.length) % panelItems.length;
  updatePanelActive(true);
}

/* --------------------------------------------------------------------------
   论坛大厅 —— 两级结构的第一级
   -------------------------------------------------------------------------- */
let hallFocus = -1;
// 自动更新：pendingUpdate 有值时顶栏胶囊与大厅横幅都会提示
let pendingUpdate = null;
let updateInstalling = false;
let updateError = '';
let currentVersion = '';
let dismissedUpdate = (() => {
  try {
    return localStorage.getItem('forum-client:update-dismissed') || '';
  } catch (_) {
    return '';
  }
})();

function updateBannerHtml() {
  const info = pendingUpdate;
  if (!info || !info.hasUpdate) return '';
  if (info.latest === dismissedUpdate) return '';
  const notes = String(info.notes || '').replace(/\s+/g, ' ').trim();
  const short = notes.length > 140 ? `${notes.slice(0, 140)}…` : notes;
  const source =
    info.source === 'github' ? 'GitHub Releases' : info.source === 'http' ? '更新源' : '本地更新目录';
  const desc = updateError
    ? `更新失败：${updateError}`
    : short || `当前版本 ${info.current || ''}，点击即可下载并自动安装重启。`;
  return `<section class="update-banner${updateError ? ' is-error' : ''}" role="status" aria-live="polite">
    <div class="update-banner-main">
      <div class="update-banner-title">发现新版本 <strong>v${escapeHtml(info.latest)}</strong><span class="update-banner-src">${source}</span></div>
      <div class="update-banner-text">${escapeHtml(desc)}</div>
    </div>
    <div class="update-banner-actions">
      <button class="update-banner-btn primary" type="button" data-update-act="install"${updateInstalling ? ' disabled' : ''}>${updateInstalling ? '正在更新…' : '立即更新'}</button>
      <button class="update-banner-btn" type="button" data-update-act="dismiss"${updateInstalling ? ' disabled' : ''}>忽略此版本</button>
    </div>
  </section>`;
}

// 大厅顺序：拖过一次就按本地记录的次序排；以后新增的论坛排在最后，不会打乱已排好的。
const ORDER_KEY = 'forum-client:order';
let dragForumId = '';
let dragEndedAt = 0;

function readSavedOrder() {
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  } catch (_) {
    return [];
  }
}

function applySavedOrder() {
  const saved = readSavedOrder();
  if (!saved.length) return;
  const rank = new Map(saved.map((id, index) => [id, index]));
  adapters = adapters.slice().sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : saved.length;
    const rb = rank.has(b.id) ? rank.get(b.id) : saved.length;
    return ra - rb;
  });
}

function saveCurrentOrder() {
  const ids = Array.from(ui.hall.querySelectorAll('.forum-card')).map((node) => node.dataset.forumId);
  if (!ids.length) return;
  localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
  // 内存顺序也要跟着变，否则登录态一变触发的重绘又会跳回旧次序
  const ordered = ids.map((id) => adapters.find((item) => item.id === id)).filter(Boolean);
  const rest = adapters.filter((item) => !ids.includes(item.id));
  adapters = ordered.concat(rest);
}

function hallCardState(item) {
  if (!item.authEnabled) return { text: '无需登录', on: false };
  return item.loggedIn ? { text: '已登录', on: true } : { text: '未登录', on: false };
}

function renderHall() {
  const online = adapters.filter((item) => item.loggedIn).length;
  const hiddenCount = Array.isArray(appSettings.hidden) ? appSettings.hidden.length : 0;
  const cards = adapters
    .map((item) => {
      const state = hallCardState(item);
      const tabs = visibleTabsOf(item).length;
      const recent = Boolean(lastForumId) && item.id === lastForumId;
      const custom = Boolean(item.custom);
      // 卡片本身是 div（里面还要放登录按钮，button 不能嵌套），
      // role/tabindex 保留“可点、可 Tab、可回车”的行为；
      // draggable 让大厅顺序可以自己排，松手即存。
      return `
      <div class="forum-card${custom ? ' custom' : ''}" role="button" tabindex="0" draggable="true" data-forum-id="${escapeHtml(item.id)}" style="--card-color:${escapeHtml(forumColor(item))}">
        ${
          item.logo
            ? `<span class="card-logo${custom ? ' custom-icon' : ''}"><img src="${escapeHtml(item.logo)}" alt="${escapeHtml(item.name)}" draggable="false" /></span>`
            : `<span class="card-mark${custom ? ' custom-mark' : ''}">${escapeHtml(markOf(item.name))}</span>`
        }
        <span class="card-name"><span class="card-name-text">${escapeHtml(item.name)}</span>${recent ? '<span class="card-recent">最近</span>' : ''}</span>
        <span class="card-host">${escapeHtml(hostOf(item.homeUrl))}</span>
        ${item.desc ? `<span class="card-desc">${escapeHtml(item.desc)}</span>` : ''}
        <span class="card-foot">
          <span>${tabs ? `${tabs} 个板块` : '直接浏览'}</span>
          <span class="card-foot-right">
            ${
              item.authEnabled && !item.loggedIn
                ? `<button class="card-login" type="button" data-login-id="${escapeHtml(item.id)}" title="登录 ${escapeHtml(item.name)}（不进入论坛）">登录</button>`
                : `<span class="card-state${state.on ? ' on' : ''}">${state.text}</span>`
            }
            <button class="card-del" type="button" data-del-id="${escapeHtml(item.id)}" title="${
              custom ? `移除这个自定义论坛（${escapeHtml(item.name)}）` : `移除内置论坛「${escapeHtml(item.name)}」，之后可在「设置」里恢复`
            }" aria-label="移除 ${escapeHtml(item.name)}" draggable="false">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg>
            </button>
          </span>
        </span>
      </div>`;
    })
    .join('');

  ui.hall.innerHTML = `
    <div class="hall-head">
      <div class="hall-heading">
        <h1 class="hall-title">论坛大厅</h1>
        <p class="hall-sub">${
          adapters.length
            ? `${adapters.length} 个论坛${online ? ` · ${online} 个已登录` : ''} · 选一个进入${adapters.length > 1 ? ' · 拖动卡片可排序' : ''}`
            : '还没有论坛'
        }</p>
      </div>
      <div class="hall-actions">
        ${
          hiddenCount
            ? `<button class="hall-restore" type="button" title="恢复被移除的内置论坛">已移除 ${hiddenCount} 个内置论坛 · 恢复</button>`
            : ''
        }
        <button class="hall-settings" type="button" title="设置" aria-label="设置">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          <span>设置</span>
        </button>
        <button class="hall-add" type="button" title="添加自己常逛的论坛（Discourse / Discuz! / RSS）">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <span>添加论坛</span>
        </button>
      </div>
    </div>
    ${updateBannerHtml()}
    ${
      cards
        ? `<div class="hall-grid">${cards}</div>`
        : `<div class="state hall-empty">
         <div>大厅里还没有论坛</div>
         <div class="hall-empty-actions">
           <button class="hall-add" type="button"><span>添加论坛</span></button>
           ${
             hiddenCount
               ? `<button class="hall-restore" type="button">恢复内置论坛（${hiddenCount}）</button>`
               : ''
           }
         </div>
       </div>`
    }
  `;
  // 重绘会换掉整块 DOM，焦点得按索引找回来，否则登录态一变化选中就没了
  focusHallCard(hallFocus < adapters.length ? hallFocus : -1);
}

/* --------------------------------------------------------------------------
   自定义论坛：识别网址 → 确认名称 → 保存卡片
   -------------------------------------------------------------------------- */
let addDraft = null;

function setAddStatus(text, kind) {
  ui.addStatus.textContent = text || '';
  ui.addStatus.className = `add-status${kind ? ` ${kind}` : ''}`;
}

function openAddModal() {
  addDraft = null;
  ui.addUrl.value = '';
  ui.addName.value = '';
  ui.addResult.classList.add('hidden');
  setAddStatus('');
  ui.addSubmit.disabled = false;
  ui.addModal.classList.remove('hidden');
  ui.addUrl.focus();
}

function closeAddModal() {
  addDraft = null;
  ui.addModal.classList.add('hidden');
}

async function submitAddUrl() {
  const raw = ui.addUrl.value.trim();
  if (!raw) {
    setAddStatus('先填一个论坛网址', 'err');
    ui.addUrl.focus();
    return;
  }
  addDraft = null;
  ui.addResult.classList.add('hidden');
  ui.addSubmit.disabled = true;
  setAddStatus('正在识别这个网站…', '');
  try {
    const res = await window.forumApi.discoverForum(raw);
    addDraft = res;
    const tabCount = (res.adapter && res.adapter.tabs ? res.adapter.tabs.length : 0) || 0;
    ui.addKind.textContent = res.kindLabel || res.kind || '论坛';
    ui.addDetail.textContent = `${res.host || ''}${tabCount ? ` · ${tabCount} 个板块` : ''}`;
    ui.addName.value = res.name || '';
    ui.addConfirm.disabled = false;
    ui.addConfirm.textContent = '添加';
    ui.addResult.classList.remove('hidden');
    setAddStatus('');
    ui.addName.focus();
    ui.addName.select();
  } catch (error) {
    setAddStatus(friendlyError(error), 'err');
  } finally {
    ui.addSubmit.disabled = false;
  }
}

async function confirmAddForum() {
  if (!addDraft) return;
  const name = ui.addName.value.trim();
  if (!name) {
    setAddStatus('给这个论坛起个名字', 'err');
    ui.addName.focus();
    return;
  }
  ui.addConfirm.disabled = true;
  ui.addConfirm.textContent = '添加中…';
  try {
    const iconUrls = Array.isArray(addDraft.iconUrls)
      ? addDraft.iconUrls
      : addDraft.iconUrl
        ? [addDraft.iconUrl]
        : [];
    const res = await window.forumApi.addForum({ adapter: addDraft.adapter, name, iconUrls });
    const targetId = res && res.entry ? res.entry.id : addDraft.adapter.id;
    closeAddModal();
    adapters = await window.forumApi.list();
    applySavedOrder();
    if (inHall) {
      renderHall();
      const index = adapters.findIndex((item) => item.id === targetId);
      if (index >= 0) focusHallCard(index);
    }
  } catch (error) {
    setAddStatus(friendlyError(error), 'err');
    ui.addConfirm.disabled = false;
    ui.addConfirm.textContent = '添加';
  }
}

// 移除论坛：自定义的直接删，内置的只是隐藏（之后可在「设置」里恢复）。
// 两种都会清掉登录状态，所以确认文案要说清楚后果。
async function removeForum(id) {
  const target = adapters.find((item) => item.id === id);
  if (!target) return;
  const custom = Boolean(target.custom);
  const message = custom
    ? `移除「${target.name}」？\n只会从客户端删掉这个自定义论坛，并清掉它的登录状态。`
    : `从大厅移除「${target.name}」？\n会清掉它在客户端里的登录状态；之后可以在「设置 → 内置论坛」里恢复。`;
  if (!window.confirm(message)) return;
  try {
    await window.forumApi.removeForum(id);
    adapters = await window.forumApi.list();
    await refreshSettings();
    applySavedOrder();
    renderHall();
  } catch (error) {
    window.alert(friendlyError(error));
  }
}

/* --------------------------------------------------------------------------
   设置：linux.do 内置代理开关、恢复被移除的内置论坛
   -------------------------------------------------------------------------- */
async function refreshSettings() {
  try {
    const data = await window.forumApi.getSettings();
    if (data && typeof data === 'object') appSettings = data;
  } catch (_) {
    // 设置读不到时沿用上一次的值，不影响大厅
  }
  applyReadingPrefs();
  return appSettings;
}

// 阅读页比例：宽度比例写 --read-ratio（正文栏 780px × 比例），
// 字号比例写 --read-font-scale（正文 15px / 回复 14px × 比例）。
// 两处都只作用在帖子详情，不影响列表和大厅。
// 滑块左侧的强调色填充比例（纯 CSS 用 --range-pct 画渐变）
function syncRangeFill(input) {
  if (!input) return;
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const val = Number(input.value);
  const clamped = Math.min(max, Math.max(min, Number.isFinite(val) ? val : min));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 50;
  input.style.setProperty('--range-pct', `${pct}%`);
}

function applyReadingPrefs() {
  const width = Number(appSettings.readWidth);
  const font = Number(appSettings.readFont);
  const safeWidth = Number.isFinite(width) ? Math.min(140, Math.max(60, width)) : 100;
  const safeFont = Number.isFinite(font) ? Math.min(130, Math.max(85, font)) : 100;
  const root = document.documentElement;
  root.style.setProperty('--read-ratio', String(safeWidth / 100));
  root.style.setProperty('--read-font-scale', String(safeFont / 100));
}

// 自定义论坛图标里正在处理的那一项（"论坛id:动作"），用来禁用按钮并显示「抓取中…」
let iconBusy = '';

function renderSettingsCustomList() {
  if (!ui.setCustomList || !ui.setCustomHint) return;
  const custom = adapters.filter((item) => item.custom);
  if (!custom.length) {
    ui.setCustomHint.textContent =
      '还没有自定义论坛。在大厅点「添加论坛」添加后，会自动抓取站点图标；也可以回来后在这里重新抓取或换一张本地图片。';
    ui.setCustomList.innerHTML = '';
    return;
  }
  ui.setCustomHint.textContent =
    '图标会从站点的 apple-touch-icon / favicon 自动抓取并保存在本地；觉得不好看可以重新抓取，或选一张本地图片（建议正方形）。';
  ui.setCustomList.innerHTML = custom
    .map((item) => {
      const busyAct = iconBusy.startsWith(`${item.id}:`) ? iconBusy.slice(item.id.length + 1) : '';
      const busy = Boolean(busyAct);
      return `
      <div class="set-custom-row" data-custom-id="${escapeHtml(item.id)}">
        <span class="set-custom-icon${item.logo ? ' has-logo' : ''}" style="--item-color:${escapeHtml(forumColor(item))}">
          ${item.logo ? `<img src="${escapeHtml(item.logo)}" alt="" draggable="false" />` : escapeHtml(markOf(item.name))}
        </span>
        <span class="set-custom-info">
          <span class="set-custom-name">${escapeHtml(item.name)}</span>
          <span class="set-custom-host">${escapeHtml(hostOf(item.homeUrl))}</span>
        </span>
        <span class="set-custom-acts">
          <button class="set-icon-btn" type="button" data-icon-act="refresh" data-id="${escapeHtml(item.id)}"${busy ? ' disabled' : ''}>${
            busyAct === 'refresh' ? '抓取中…' : '重新抓取'
          }</button>
          <button class="set-icon-btn" type="button" data-icon-act="choose" data-id="${escapeHtml(item.id)}"${busy ? ' disabled' : ''}>选择图片…</button>
        </span>
      </div>`;
    })
    .join('');
}

// 设置里点「重新抓取」/「选择图片」：主进程更新配置并回传新图标，界面就地换掉
async function updateCustomIcon(id, act) {
  const target = adapters.find((item) => item.id === id);
  if (!target || iconBusy) return;
  iconBusy = `${id}:${act}`;
  ui.setStatus.textContent = act === 'refresh' ? `正在抓取「${target.name}」的站点图标…` : '';
  ui.setStatus.className = 'add-status';
  renderSettingsCustomList();
  try {
    const res =
      act === 'refresh'
        ? await window.forumApi.refreshForumIcon(id)
        : await window.forumApi.chooseForumIcon(id);
    iconBusy = '';
    if (!res || res.canceled) {
      renderSettingsCustomList();
      ui.setStatus.textContent = '';
      return;
    }
    if (res.ok) {
      if (typeof res.logo === 'string') target.logo = res.logo;
      if (typeof res.color === 'string' && res.color) target.color = res.color;
      if (inHall) renderHall();
      if (!ui.forumPanel.classList.contains('hidden')) renderPanelList(ui.fpInput.value || '');
      renderSettingsCustomList();
      ui.setStatus.textContent =
        act === 'refresh' ? `已更新「${target.name}」的站点图标。` : `已更换「${target.name}」的图标。`;
      ui.setStatus.className = 'add-status';
    } else {
      renderSettingsCustomList();
    }
  } catch (error) {
    iconBusy = '';
    renderSettingsCustomList();
    ui.setStatus.textContent = friendlyError(error);
    ui.setStatus.className = 'add-status err';
  }
}

function applySettingsUI() {
  applyReadingPrefs();
  renderSettingsCustomList();
  const on = appSettings.linuxdoBuiltinProxy !== false;
  ui.setLinuxdoProxy.setAttribute('aria-checked', String(on));
  ui.setLinuxdoProxy.classList.toggle('on', on);
  ui.setLinuxdoProxy.title = on ? '当前：使用内置代理（点击关闭）' : '当前：不使用内置代理（点击开启）';

  const trayOn = appSettings.closeToTray !== false;
  ui.setCloseToTray.setAttribute('aria-checked', String(trayOn));
  ui.setCloseToTray.classList.toggle('on', trayOn);
  ui.setCloseToTray.title = trayOn
    ? '当前：关闭窗口最小化到托盘（点击关闭此功能）'
    : '当前：关闭窗口直接退出（点击开启）';

  const autoOn = appSettings.autoCheckUpdate !== false;
  if (ui.setAutoUpdate) {
    ui.setAutoUpdate.setAttribute('aria-checked', String(autoOn));
    ui.setAutoUpdate.classList.toggle('on', autoOn);
    ui.setAutoUpdate.title = autoOn ? '当前：启动时自动检查更新（点击关闭）' : '当前：不自动检查更新（点击开启）';
  }
  if (ui.setAppVer) ui.setAppVer.textContent = currentVersion ? `v${currentVersion}` : '';
  if (ui.setUpdateHint) {
    ui.setUpdateHint.textContent = currentVersion
      ? `当前版本 ${currentVersion}。手动查询一次更新源；如果 GitHub 暂时连不上，会自动换一条通道再试。`
      : '手动查询一次更新源；如果 GitHub 暂时连不上，会自动换一条通道再试。';
  }

  const width = Number.isFinite(Number(appSettings.readWidth)) ? Number(appSettings.readWidth) : 100;
  const font = Number.isFinite(Number(appSettings.readFont)) ? Number(appSettings.readFont) : 100;
  ui.setReadWidth.value = String(width);
  ui.setReadWidthVal.textContent = `${width}%`;
  syncRangeFill(ui.setReadWidth);
  ui.setReadFont.value = String(font);
  ui.setReadFontVal.textContent = `${font}%`;
  syncRangeFill(ui.setReadFont);

  const hidden = Array.isArray(appSettings.hidden) ? appSettings.hidden : [];
  const builtins = Array.isArray(appSettings.builtins) ? appSettings.builtins : [];
  if (!hidden.length) {
    ui.setBuiltinHint.textContent = `全部 ${builtins.length || '内置'} 个内置论坛都在大厅里。想移除时在大厅卡片上点垃圾桶图标即可。`;
    ui.setHiddenList.innerHTML = '';
    return;
  }
  ui.setBuiltinHint.textContent = '这些内置论坛已从大厅移除，点「恢复」可以重新放回大厅（需要重新登录）。';
  ui.setHiddenList.innerHTML = hidden
    .map(
      (item) => `
      <span class="set-hidden-item" style="--item-color:${escapeHtml(item.color || '#4a7299')}">
        <span class="set-hidden-name">${escapeHtml(item.name)}</span>
        <button class="set-restore-one" type="button" data-restore-id="${escapeHtml(item.id)}">恢复</button>
      </span>`
    )
    .join('');
}

function openSettingsModal() {
  ui.setStatus.textContent = '';
  ui.setStatus.className = 'add-status';
  applySettingsUI();
  ui.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  ui.settingsModal.classList.add('hidden');
}

async function toggleLinuxdoProxy() {
  const next = appSettings.linuxdoBuiltinProxy === false;
  ui.setLinuxdoProxy.disabled = true;
  ui.setStatus.textContent = '';
  ui.setStatus.className = 'add-status';
  try {
    const data = await window.forumApi.setSetting('linuxdoBuiltinProxy', next);
    if (data && typeof data === 'object') appSettings = data;
    applySettingsUI();
    ui.setStatus.textContent = next ? '已开启内置代理，稍后进入 linux.do 生效。' : '已关闭内置代理，linux.do 将走系统网络（例如你的 VPN）。';
  } catch (error) {
    ui.setStatus.textContent = friendlyError(error);
    ui.setStatus.className = 'add-status err';
  } finally {
    ui.setLinuxdoProxy.disabled = false;
  }
}

async function toggleCloseToTray() {
  const next = appSettings.closeToTray === false;
  ui.setCloseToTray.disabled = true;
  ui.setStatus.textContent = '';
  ui.setStatus.className = 'add-status';
  try {
    const data = await window.forumApi.setSetting('closeToTray', next);
    if (data && typeof data === 'object') appSettings = data;
    applySettingsUI();
    ui.setStatus.textContent = next
      ? '已开启：点右上角关闭按钮会把窗口最小化到系统托盘。'
      : '已关闭：点右上角关闭按钮会直接退出程序。';
  } catch (error) {
    ui.setStatus.textContent = friendlyError(error);
    ui.setStatus.className = 'add-status err';
  } finally {
    ui.setCloseToTray.disabled = false;
  }
}

async function toggleAutoCheckUpdate() {
  const next = appSettings.autoCheckUpdate === false;
  ui.setAutoUpdate.disabled = true;
  ui.setStatus.textContent = '';
  ui.setStatus.className = 'add-status';
  try {
    const data = await window.forumApi.setSetting('autoCheckUpdate', next);
    if (data && typeof data === 'object') appSettings = data;
    applySettingsUI();
    ui.setStatus.textContent = next
      ? '已开启：打开软件后会在后台自动检查更新。'
      : '已关闭自动检查：仍可在「设置 → 更新」或主题面板里手动点「检查更新」。';
  } catch (error) {
    ui.setStatus.textContent = friendlyError(error);
    ui.setStatus.className = 'add-status err';
  } finally {
    ui.setAutoUpdate.disabled = false;
  }
}

// 滑块拖动时只改界面（实时预览），松手（change）才写盘
function previewReading(key, value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return;
  appSettings[key] = num;
  applyReadingPrefs();
  if (key === 'readWidth') {
    ui.setReadWidthVal.textContent = `${num}%`;
    syncRangeFill(ui.setReadWidth);
  }
  if (key === 'readFont') {
    ui.setReadFontVal.textContent = `${num}%`;
    syncRangeFill(ui.setReadFont);
  }
}

async function saveReading(key, value) {
  try {
    const data = await window.forumApi.setSetting(key, Number(value));
    if (data && typeof data === 'object') appSettings = data;
    applySettingsUI();
    ui.setStatus.textContent =
      key === 'readWidth'
        ? `阅读页宽度已设为 ${appSettings.readWidth}%。`
        : `正文字号已设为 ${appSettings.readFont}%。`;
    ui.setStatus.className = 'add-status';
  } catch (error) {
    ui.setStatus.textContent = friendlyError(error);
    ui.setStatus.className = 'add-status err';
  }
}

async function restoreHiddenForums(ids) {
  try {
    await window.forumApi.restoreForums(ids);
    adapters = await window.forumApi.list();
    await refreshSettings();
    applySavedOrder();
    if (inHall) renderHall();
    if (!ui.settingsModal.classList.contains('hidden')) applySettingsUI();
  } catch (error) {
    window.alert(friendlyError(error));
  }
}

function focusHallCard(index) {
  const cards = ui.hall.querySelectorAll('.forum-card');
  hallFocus = index;
  cards.forEach((node, i) => node.classList.toggle('focused', i === index));
  if (index >= 0 && cards[index]) cards[index].scrollIntoView({ block: 'nearest' });
}

function moveHallFocus(delta) {
  const total = ui.hall.querySelectorAll('.forum-card').length;
  if (!total) return;
  const next = hallFocus < 0 ? (delta > 0 ? 0 : total - 1) : (hallFocus + delta + total) % total;
  focusHallCard(next);
}

function openHall() {
  // 丢弃还没回来的请求，否则它回来时会盖掉大厅
  navToken += 1;
  cancelWarm();
  inHall = true;
  current = null;
  lastList = null;
  onlyUnread = false;
  focusIndex = -1;
  activeTabId = '';
  resetSearch();
  historyStack = [];
  historyIndex = -1;
  closeAccountMenu();
  closeForumPanel();
  closeHistoryPanel();
  applyForumSkin(null);
  updateChrome();
  updateSearchUI();
  renderTabs();
  updateNav();
  refreshAccount();
  ui.unreadChip.classList.add('hidden');
  ui.loading.classList.add('hidden');
  setBusy(-pendingLoads);
  renderHall();
  // 预选「最近」那张卡：回车直达，J/K 从它继续走，
  // 免得每次开机都要先动一下方向键才能用键盘进站。
  const recent = adapters.findIndex((item) => item.id === lastForumId);
  if (recent >= 0) focusHallCard(recent);
  show('hall');
  document.title = '论坛大厅';
  ui.view.scrollTop = 0;
}

// 板块顺序与自定义偏好：每个论坛各存一份。
//   · 顺序：拖一次就按本地记录排；站点新增的板块不在记录里，保持原顺序排在后面
//   · 板块管理弹窗：可隐藏/显示板块、上下移动、手动添加任意板块地址，存在 tab-prefs 里
const TAB_ORDER_PREFIX = 'forum-client:tabs:';
const TAB_PREFS_PREFIX = 'forum-client:tab-prefs:';
// 拖动中的标签与「刚拖完」的时间戳：松手那一刻浏览器还会补一个 click
let tabDrag = null;
let tabDragEndedAt = 0;

function readTabOrder(forumId) {
  try {
    const saved = JSON.parse(localStorage.getItem(TAB_ORDER_PREFIX + forumId) || '[]');
    return Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : [];
  } catch (_) {
    return [];
  }
}

function writeTabOrder(forumId, keys) {
  try {
    localStorage.setItem(TAB_ORDER_PREFIX + forumId, JSON.stringify(keys));
  } catch (_) {
    // 存储不可用时仅本次生效
  }
}

function tabKey(tab) {
  return (tab && (tab.id || tab.url)) || '';
}

function hashText(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

function readTabPrefs(forumId) {
  try {
    const raw = JSON.parse(localStorage.getItem(TAB_PREFS_PREFIX + forumId) || '{}');
    const hidden = Array.isArray(raw.hidden)
      ? raw.hidden.filter((key) => typeof key === 'string' && key)
      : [];
    const custom = Array.isArray(raw.custom)
      ? raw.custom
          .filter((tab) => tab && tab.id && tab.label && tab.url)
          .map((tab) => ({
            id: String(tab.id),
            label: String(tab.label).slice(0, 24),
            url: String(tab.url)
          }))
      : [];
    return { hidden, custom };
  } catch (_) {
    return { hidden: [], custom: [] };
  }
}

function saveTabPrefs(forumId, prefs) {
  try {
    localStorage.setItem(
      TAB_PREFS_PREFIX + forumId,
      JSON.stringify({ hidden: prefs.hidden || [], custom: prefs.custom || [] })
    );
  } catch (_) {
    // 存储不可用时仅本次生效
  }
}

// 某个论坛的全部板块 = 适配器自带的 + 用户手动添加的（按 id / 地址去重）
function allTabsOf(forum) {
  const base = Array.isArray(forum && forum.tabs) ? forum.tabs.slice() : [];
  const prefs = readTabPrefs(forum && forum.id);
  const seenIds = new Set(base.map(tabKey));
  const seenUrls = new Set(base.map((tab) => tab && tab.url).filter(Boolean));
  const custom = [];
  for (const tab of prefs.custom) {
    const key = tabKey(tab);
    if (seenIds.has(key) || (tab.url && seenUrls.has(tab.url))) continue;
    seenIds.add(key);
    if (tab.url) seenUrls.add(tab.url);
    custom.push(Object.assign({}, tab, { customTab: true }));
  }
  return base.concat(custom);
}

// 顶栏实际显示的板块：过滤掉被隐藏的，再按保存的顺序排
function visibleTabsOf(forum) {
  const prefs = readTabPrefs(forum && forum.id);
  const hidden = new Set(prefs.hidden);
  return orderTabs(
    allTabsOf(forum).filter((tab) => tab.action === 'login' || !hidden.has(tabKey(tab))),
    forum && forum.id
  );
}

function orderTabs(tabs, forumId) {
  const saved = readTabOrder(forumId);
  if (!saved.length) return tabs;
  const rank = new Map(saved.map((key, index) => [key, index]));
  return tabs.slice().sort((a, b) => {
    const ra = rank.has(tabKey(a)) ? rank.get(tabKey(a)) : saved.length;
    const rb = rank.has(tabKey(b)) ? rank.get(tabKey(b)) : saved.length;
    return ra - rb;
  });
}

function saveTabOrder() {
  if (!adapter) return;
  const visibleKeys = Array.from(ui.tabs.querySelectorAll('.tab[data-url]')).map((btn) => btn.dataset.tabId);
  if (!visibleKeys.length) return;
  const allKeys = allTabsOf(adapter).map(tabKey);
  // 被隐藏的板块也要留在排序表里，重新勾选显示时才能回到原来的位置
  const previous = readTabOrder(adapter.id).filter(
    (key) => allKeys.includes(key) && !visibleKeys.includes(key)
  );
  const rest = previous.concat(
    allKeys.filter((key) => !visibleKeys.includes(key) && !previous.includes(key))
  );
  writeTabOrder(adapter.id, visibleKeys.concat(rest));
}

function renderTabs() {
  ui.tabs.innerHTML = '';
  if (!adapter) return;
  const tabs = visibleTabsOf(adapter);
  if (!tabs.length) {
    const hint = document.createElement('span');
    hint.className = 'tab-hint';
    hint.textContent = adapter.homeRequiresAuth
      ? '登录后显示收藏版面'
      : '还没有显示任何板块，点右侧按钮管理板块';
    ui.tabs.appendChild(hint);
    return;
  }
  for (const tab of tabs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tab';
    button.textContent = tab.label;
    button.dataset.tabId = tabKey(tab);
    // 不挂 title：顶栏下方就是列表第一行，悬停弹提示反而挡住内容。
    // 拖动本身有实时换位和半透明反馈，试一次就明白。
    if (tab.authOnly && !loggedIn) {
      button.classList.add('locked');
      button.title = '该板块需要登录后访问';
    }
    if (tab.action === 'login') {
      button.addEventListener('click', () => window.forumApi.login(adapter.id));
    } else {
      button.dataset.url = tab.url;
      button.addEventListener('click', () => {
        // 刚拖完的手一松会顺带点一下，别把排序当成切换板块
        if (Date.now() - tabDragEndedAt < 250) return;
        // 点已经高亮的板块 = 刷新它（和顶栏刷新按钮、R 键同一个意思），
        // 不然「再点一次当前板块」什么都不会发生，想手动要新数据就没入口。
        const refresh = button.classList.contains('active');
        go(tab.url, 'list', { tabId: tab.id || tab.url, fresh: refresh });
      });
    }
    ui.tabs.appendChild(button);
  }
}

function updateNav() {
  ui.back.disabled = historyIndex <= 0;
  ui.forward.disabled = historyIndex >= historyStack.length - 1;
}

function updateActiveTab() {
  const isList = Boolean(current && current.kind === 'list');
  let activeButton = null;
  for (const button of ui.tabs.children) {
    const active = Boolean(
      isList &&
        (activeTabId
          ? button.dataset.tabId === activeTabId
          : button.dataset.url === current.url)
    );
    button.classList.toggle('active', active);
    if (active) {
      button.setAttribute('aria-current', 'page');
      activeButton = button;
    } else {
      button.removeAttribute('aria-current');
    }
  }
  // 标签栏是单行横向滚动的，从别处翻回来时当前板块可能在可视区外，
  // 把它带进来（nearest 只动横向，不会把列表滚走）。
  if (activeButton && activeButton.scrollIntoView) {
    activeButton.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

/* --------------------------------------------------------------------------
   板块管理：显示/隐藏、排序、手动添加任意板块地址
   -------------------------------------------------------------------------- */
function setTabsMgrStatus(text, kind) {
  ui.tabsMgrStatus.textContent = text || '';
  ui.tabsMgrStatus.className = `add-status${kind ? ` ${kind}` : ''}`;
}

function orderedAllTabs() {
  if (!adapter) return [];
  return orderTabs(allTabsOf(adapter), adapter.id);
}

function renderTabsManager() {
  if (!adapter) return;
  const titleNode = $('tabsTitle');
  if (titleNode) titleNode.textContent = `管理板块 · ${adapter.name}`;
  const prefs = readTabPrefs(adapter.id);
  const hidden = new Set(prefs.hidden);
  const list = orderedAllTabs().filter((tab) => tab.action !== 'login');
  if (!list.length) {
    ui.tabsMgrList.innerHTML =
      '<div class="tabs-mgr-empty">这个论坛还没有可管理的板块，可以在下面手动添加一个板块地址。</div>';
    return;
  }
  ui.tabsMgrList.innerHTML = list
    .map((tab, index) => {
      const key = tabKey(tab);
      const checked = !hidden.has(key);
      return `<div class="tm-row${tab.customTab ? ' custom' : ''}${checked ? '' : ' off'}" data-key="${escapeHtml(key)}">
        <label class="tm-check" title="${checked ? '点击隐藏这个板块' : '点击显示这个板块'}">
          <input type="checkbox" data-act="toggle" ${checked ? 'checked' : ''} aria-label="显示 ${escapeHtml(tab.label)}" />
          <span class="tm-name">${escapeHtml(tab.label)}${tab.customTab ? '<em class="tm-tag">自定义</em>' : ''}</span>
        </label>
        <span class="tm-url" title="${escapeHtml(tab.url || '')}">${escapeHtml(tab.url || '')}</span>
        <span class="tm-ctrl">
          <button class="tm-btn" type="button" data-act="up" title="上移" aria-label="上移 ${escapeHtml(tab.label)}"${index === 0 ? ' disabled' : ''}>↑</button>
          <button class="tm-btn" type="button" data-act="down" title="下移" aria-label="下移 ${escapeHtml(tab.label)}"${index === list.length - 1 ? ' disabled' : ''}>↓</button>
          ${
            tab.customTab
              ? `<button class="tm-btn danger" type="button" data-act="remove" title="删除这个自定义板块" aria-label="删除 ${escapeHtml(tab.label)}">×</button>`
              : ''
          }
        </span>
      </div>`;
    })
    .join('');
}

function openTabsModal() {
  if (!adapter) return;
  setTabsMgrStatus('');
  ui.tabsAddName.value = '';
  ui.tabsAddUrl.value = '';
  renderTabsManager();
  ui.tabsModal.classList.remove('hidden');
  ui.tabsAddName.focus();
}

function closeTabsModal() {
  ui.tabsModal.classList.add('hidden');
}

function toggleManagedTab(key, show) {
  if (!adapter || !key) return;
  const prefs = readTabPrefs(adapter.id);
  const hidden = new Set(prefs.hidden);
  if (show) hidden.delete(key);
  else hidden.add(key);
  prefs.hidden = Array.from(hidden);
  saveTabPrefs(adapter.id, prefs);
  if (show && !readTabOrder(adapter.id).includes(key)) {
    writeTabOrder(adapter.id, orderedAllTabs().map(tabKey));
  }
  renderTabsManager();
  renderTabs();
  updateActiveTab();
  setTabsMgrStatus(show ? '已显示这个板块。' : '已隐藏，顶栏不再显示这个板块。');
}

function moveManagedTab(key, delta) {
  if (!adapter || !key) return;
  const keys = orderedAllTabs().map(tabKey);
  const index = keys.indexOf(key);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= keys.length) return;
  [keys[index], keys[next]] = [keys[next], keys[index]];
  writeTabOrder(adapter.id, keys);
  renderTabsManager();
  renderTabs();
  updateActiveTab();
}

function removeManagedTab(key) {
  if (!adapter || !key) return;
  const prefs = readTabPrefs(adapter.id);
  prefs.custom = prefs.custom.filter((tab) => tabKey(tab) !== key);
  prefs.hidden = prefs.hidden.filter((item) => item !== key);
  saveTabPrefs(adapter.id, prefs);
  writeTabOrder(adapter.id, readTabOrder(adapter.id).filter((item) => item !== key));
  renderTabsManager();
  renderTabs();
  updateActiveTab();
  setTabsMgrStatus('已删除自定义板块。');
}

function normalizeBoardUrl(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch (_) {
    return '';
  }
}

function submitAddTab(event) {
  if (event) event.preventDefault();
  if (!adapter) return;
  const name = ui.tabsAddName.value.trim().slice(0, 24);
  const url = normalizeBoardUrl(ui.tabsAddUrl.value);
  if (!name) {
    setTabsMgrStatus('先填板块名称', 'err');
    ui.tabsAddName.focus();
    return;
  }
  if (!url) {
    setTabsMgrStatus('请填完整的板块地址，例如 https://example.com/forum-2-1.html', 'err');
    ui.tabsAddUrl.focus();
    return;
  }
  const all = allTabsOf(adapter);
  const existing = all.find((tab) => tab.url === url);
  const prefs = readTabPrefs(adapter.id);
  if (existing) {
    const key = tabKey(existing);
    prefs.hidden = prefs.hidden.filter((item) => item !== key);
    saveTabPrefs(adapter.id, prefs);
    renderTabsManager();
    renderTabs();
    updateActiveTab();
    setTabsMgrStatus(`「${existing.label}」已经在列表里，已设为显示。`);
    ui.tabsAddName.value = '';
    ui.tabsAddUrl.value = '';
    return;
  }
  const id = `custom-${hashText(url)}`;
  prefs.custom.push({ id, label: name, url });
  prefs.hidden = prefs.hidden.filter((item) => item !== id);
  saveTabPrefs(adapter.id, prefs);
  const keys = orderedAllTabs().map(tabKey);
  if (!keys.includes(id)) keys.push(id);
  writeTabOrder(adapter.id, keys);
  renderTabsManager();
  renderTabs();
  updateActiveTab();
  setTabsMgrStatus(`已添加板块「${name}」。`);
  ui.tabsAddName.value = '';
  ui.tabsAddUrl.value = '';
  ui.tabsAddName.focus();
}

function resetManagedTabs() {
  if (!adapter) return;
  try {
    localStorage.removeItem(TAB_PREFS_PREFIX + adapter.id);
    localStorage.removeItem(TAB_ORDER_PREFIX + adapter.id);
  } catch (_) {
    // 忽略
  }
  renderTabsManager();
  renderTabs();
  updateActiveTab();
  setTabsMgrStatus('已恢复默认板块。');
}

async function refreshAccount() {
  const token = ++accountToken;
  // 大厅不属于任何一个论坛，账号按钮在那里没有意义
  if (inHall) {
    ui.login.classList.add('hidden');
    ui.account.classList.add('hidden');
    closeAccountMenu();
    return;
  }
  const authed = Boolean(adapter && adapter.authEnabled);
  const showProfile = authed && loggedIn;

  ui.login.classList.toggle('hidden', !authed || loggedIn);
  ui.account.classList.toggle('hidden', !showProfile);
  if (!showProfile) {
    closeAccountMenu();
    return;
  }

  ui.accountName.textContent = '已登录';
  ui.accountAvatar.textContent = '·';
  ui.accountAvatar.style.cssText = avatarTone('已登录');

  const profile = await window.forumApi.profile(adapter.id);
  if (token !== accountToken) return;

  const name = (profile && profile.name) || '';
  const label = name || '已登录';
  ui.accountName.textContent = label;
  ui.accountAvatar.textContent = initial(name || '已');
  ui.accountAvatar.style.cssText = avatarTone(name || '已登录');
  ui.menuName.textContent = label;
  // 拿不到昵称时说明一句，不然「已登录」会让人以为是登录没成功
  ui.menuSub.textContent = name
    ? `${adapter.name} · 当前账号`
    : `${adapter.name} · 已登录（该站没提供昵称）`;
  ui.menuAvatar.textContent = initial(name || '已');
  ui.menuAvatar.style.cssText = avatarTone(name || '已登录');
}

function openAccountMenu() {
  closeThemePanel();
  closeHistoryPanel();
  closeBookmarks();
  ui.accountMenu.classList.remove('hidden');
}

function closeAccountMenu() {
  ui.accountMenu.classList.add('hidden');
}

/* --------------------------------------------------------------------------
   列表 / 详情
   -------------------------------------------------------------------------- */

// 列表里的时间只回答“这帖新不新”，精确到秒会把作者和节点挤掉。
// 今天给时刻，昨天给“昨天”，今年给月-日，跨年才给年份。
// 已经是“昨天 22:41”“3 小时前”这类描述的直接原样用。
function shortTime(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (!/\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(text)) return text;

  const date = new Date(text.replace(/\//g, '-'));
  if (Number.isNaN(date.getTime())) return text;

  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return '昨天';
  if (date.getFullYear() === now.getFullYear()) {
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

// 很多站点的置顶帖标题自己就带「[置顶]」前缀，列表已经挂了徽标，
// 这里把前缀去掉，避免出现「置顶 【置顶】xxx」这种重复。
// 只剥带括号的写法，正常标题里的“顶”字不受影响。
function stripPinPrefix(title) {
  return String(title || '').replace(/^\s*[\[【（(]\s*(?:置顶|置頂)\s*[\]】）)]\s*/, '');
}

function updateUnreadChip(unread, total) {
  if (!total) {
    ui.unreadChip.classList.add('hidden');
    return;
  }
  ui.unreadChip.classList.remove('hidden');
  ui.unreadChip.classList.toggle('active', onlyUnread);
  ui.unreadChip.classList.toggle('empty', unread === 0);
  ui.unreadText.textContent = onlyUnread ? `只看未读 · ${unread}` : `未读 ${unread}`;
}

/* --------------------------------------------------------------------------
   标题过滤（模糊匹配）
   -------------------------------------------------------------------------- */
// 比较前先抹掉空白和常见的分隔标点：用户不会去精确复刻标题里的空格。
function matchKey(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s\u3000·・.,，。、:：;；!！?？'"“”‘’()[\]（）【】<>《》|/\\_-]+/g, '');
}

// 两段式：先当子串找，找不到再按“字符按顺序出现”找。
// 后者是“跳字命中”——找「求结」能对上「…求职结束」，纯子串做不到；
// 但顺序必须一致，所以不会像无序匹配那样乱命中。
function fuzzyHit(title, query) {
  const hay = matchKey(title);
  const needle = matchKey(query);
  if (!needle) return true;
  if (hay.includes(needle)) return true;
  let cursor = 0;
  for (const char of hay) {
    if (char === needle[cursor]) cursor += 1;
    if (cursor === needle.length) return true;
  }
  return false;
}

function updateSearchUI() {
  const onList = Boolean(current && current.kind === 'list') && !inHall;
  ui.searchBtn.classList.toggle('hidden', !onList || searchOpen);
  ui.searchBox.classList.toggle('hidden', !onList || !searchOpen);
}

function openSearch() {
  if (!current || current.kind !== 'list' || inHall) return;
  searchOpen = true;
  updateSearchUI();
  ui.searchInput.focus();
  ui.searchInput.select();
}

// clear=false 用于“返回列表后还想继续过滤”的场景
function closeSearch(clear) {
  searchOpen = false;
  if (clear) {
    ui.searchInput.value = '';
    ui.searchCount.textContent = '';
    if (listQuery) {
      listQuery = '';
      if (lastList) renderList(lastList);
    }
    listQuery = '';
  }
  updateSearchUI();
}

function resetSearch() {
  searchOpen = false;
  listQuery = '';
  ui.searchInput.value = '';
  ui.searchCount.textContent = '';
}

function applySearch() {
  listQuery = ui.searchInput.value;
  // 关键词没变就不用重绘，光标不会跳
  if (lastList) renderList(lastList);
}

function renderList(data) {
  lastList = data;
  const items = (data && data.items) || [];
  const unreadCount = items.filter((item) => !isRead(item.url)).length;
  updateUnreadChip(unreadCount, items.length);

  const keyword = listQuery.trim();
  const pool = onlyUnread ? items.filter((item) => !isRead(item.url)) : items;
  // 过滤只碰标题（去掉重复的「置顶」前缀），不动排序和置顶分组
  const visible = keyword
    ? pool.filter((item) => fuzzyHit(stripPinPrefix(item.title), keyword))
    : pool;

  ui.searchCount.textContent = keyword ? `${visible.length}/${items.length}` : '';

  const rowOf = (item) => {
    const read = isRead(item.url);
    // 各站能拿到的字段不一样（虎扑「版」列表没有作者和发帖时间），有什么显示什么
    const meta = [];
    if (item.node) meta.push(`<span class="node">${escapeHtml(item.node)}</span>`);
    if (item.author) meta.push(escapeHtml(item.author));
    if (item.time) meta.push(escapeHtml(shortTime(item.time)));
    if (item.lights) meta.push(escapeHtml(item.lights));
    // 没有作者时用板块名做头像字母，避免整列都是问号
    const face = item.author || item.node || '·';
    // 回复数分档：40 条以上算“有人聊”，200 条以上算热帖。
    // 各站给的格式不一样（“1671”“4 / 2752”），只取第一个数字。
    const replyCount = Number(String(item.replies || '').replace(/[^\d]/g, '')) || 0;
    const heat = replyCount >= 200 ? ' hot' : replyCount >= 40 ? ' warm' : '';
    const pin = item.pinned ? '<span class="pin-tag">置顶</span>' : '';
    const shownTitle = item.pinned ? stripPinPrefix(item.title) : item.title;
    // 日报这类没有回帖数的列表给 replies: null：留一列空白，保持标题与右侧对齐
    const replyCell =
      item.replies === null || item.replies === undefined
        ? '<span class="replies"></span>'
        : `<span class="replies${heat}">${escapeHtml(item.replies || 0)}</span>`;
    return `
    <button class="row ${read ? 'is-read' : 'is-unread'}${item.pinned ? ' is-pinned' : ''}" type="button" data-url="${escapeHtml(item.url)}">
      <span class="avatar" style="${avatarTone(face)}">${escapeHtml(initial(face))}</span>
      <div class="row-main">
        <div class="row-title">${pin}${escapeHtml(shownTitle)}</div>
        <div class="row-meta">${meta.join(' · ')}</div>
      </div>
      ${replyCell}
    </button>`;
  };

  // 置顶帖默认折起来：常年挂在那儿，占着列表最上面，新帖被挤下去。
  // 单独一个「置顶 N 条」，点开才铺开；搜索时自动展开，别把命中的藏起来。
  const pinned = visible.filter((item) => item.pinned);
  const normal = visible.filter((item) => !item.pinned);
  const pinOpen = pinned.length > 0 && (pinsOpen || Boolean(keyword));
  const pinBlock = pinned.length
    ? `<button class="pin-fold${pinOpen ? ' is-open' : ''}" type="button" aria-expanded="${pinOpen}" data-count="${pinned.length}">
         <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
         <span>${pinOpen ? '收起置顶' : `置顶 ${pinned.length} 条`}</span>
       </button>
       <div class="pin-rows"${pinOpen ? '' : ' hidden'}>${pinned.map(rowOf).join('')}</div>
       ${normal.length ? '<div class="list-sep" role="separator" aria-hidden="true"></div>' : ''}`
    : '';

  const rows = pinBlock + normal.map(rowOf).join('');

  const more = data.nextUrl
    ? `<button class="more" type="button" data-url="${escapeHtml(data.nextUrl)}" title="下一页">下一页</button>`
    : '';

  const empty = keyword
    ? `<div class="state">没有标题匹配「${escapeHtml(keyword)}」的帖子<button class="clear-filter" type="button">清除过滤</button></div>`
    : onlyUnread
      ? '<div class="state">这个板块暂时没有未读帖子</div>'
      : '<div class="state">这里还没有内容</div>';

  ui.list.innerHTML = (rows || empty) + more;
  focusIndex = -1;
}

// 展开/收起置顶组：只动这一块，不重绘整个列表（滚动位置和已读状态都不受影响）
function togglePins(btn) {
  const box = btn.nextElementSibling;
  if (!box || !box.classList.contains('pin-rows')) return;
  const open = box.hidden;
  box.hidden = !open;
  pinsOpen = open;
  btn.classList.toggle('is-open', open);
  btn.setAttribute('aria-expanded', String(open));
  const label = btn.querySelector('span');
  if (label) label.textContent = open ? '收起置顶' : `置顶 ${btn.dataset.count} 条`;
  try {
    localStorage.setItem('forum-client:pins-open', open ? '1' : '0');
  } catch (_) {
    /* 隐私模式下写不进去，不影响本次使用 */
  }
}

/* --------------------------------------------------------------------------
   楼中楼：把「回复某楼」的楼层收进被回复的那层下面
   网页版多半是平铺的，一层楼下面挂着几条回它的，要自己往上翻才知道在回谁。
   这里按 replyTo 建树，子回复默认收起，点「展开 N 条回复」才看。
   拿不到关系的楼层（虎扑、跨页引用）照旧平铺，不会因为猜错而挂错地方。
   -------------------------------------------------------------------------- */
function buildReplyTree(list) {
  // 虎扑用 pid 当 key（一层楼 = 一个 pid，评论是 c+pid），其他站用楼号。
  // 两套都能建树，前端不必为站点各写一遍。
  const keyOf = (reply) => String(reply.key || reply.floor || '');
  const byFloor = new Map();
  for (const reply of list) {
    const key = keyOf(reply);
    if (key) byFloor.set(key, reply);
  }

  const parentOf = new Map();
  for (const reply of list) {
    const key = keyOf(reply);
    const to = String(reply.parentKey || reply.replyTo || '');
    if (!key || !to || to === key) continue;
    const parent = byFloor.get(to);
    if (parent) parentOf.set(reply, parent);
  }

  // 站点数据偶尔会互指（A 回 B、B 又回 A），不掐断会渲染成死循环
  for (const reply of list) {
    let hop = parentOf.get(reply);
    let guard = 0;
    while (hop && guard++ < 64) {
      if (hop === reply) {
        parentOf.delete(reply);
        break;
      }
      hop = parentOf.get(hop);
    }
  }

  const children = new Map();
  const roots = [];
  for (const reply of list) {
    const parent = parentOf.get(reply);
    if (parent) {
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(reply);
    } else {
      roots.push(reply);
    }
  }
  return { roots, children };
}

/* --------------------------------------------------------------------------
   楼中楼的折叠状态
   默认收起（一层楼下面挂十几条回它的，全铺开一屏就两三层）。
   展开过的楼层按 key 记在内存里：加载更多、点评论、跳楼都要重画回复区，
   不记的话刚点开的又被收回去。换帖子才清空（见 renderDetail）。
   -------------------------------------------------------------------------- */
const openNested = new Set();
let lastReplyUrl = '';

function replyCard(reply, opName, children, depth) {
  const kids = children.get(reply) || [];
  const foldKey = String(reply.key || reply.floor || '');
  const nestedOpen = kids.length > 0 && openNested.has(foldKey);
  // 折叠按钮写成「展开 N 条回复」而不是干巴巴的「N 条回复」：
  // 默认收起后，一行小字很容易被当成统计信息，看不出能点。
  const nested = kids.length
    ? `<button class="reply-fold${nestedOpen ? ' is-open' : ''}" type="button"
         aria-expanded="${nestedOpen}" data-count="${kids.length}" data-fold="${escapeHtml(foldKey)}">
         <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
         <span>${nestedOpen ? '收起' : '展开'} ${kids.length} 条回复</span>
       </button>
       <div class="reply-kids"${nestedOpen ? '' : ' hidden'}>${kids
         .map((kid) => replyCard(kid, opName, children, depth + 1))
         .join('')}</div>`
    : '';

  // 楼中楼：虎扑把一层楼下面挂的讨论藏在「查看评论(N)」里，页面上不渲染。
  // 这里先只是给个入口，点开才去拉（一层楼几十条评论，全预取会拖慢打开速度）。
  // 别的站（如知乎的回答）只有评论总数、没有可拉的接口，就别给假按钮。
  const count = Number(reply.comments) || 0;
  const loaded = Array.isArray(reply.commentList);
  const key = String(reply.key || reply.floor || '');
  const canLoadComments = Boolean(adapter && adapter.id === 'hupu');
  const commentsBtn =
    count && key && canLoadComments
      ? `<button class="reply-comments${loaded ? ' is-open' : ''}" type="button"
           data-key="${escapeHtml(key)}" data-count="${count}" aria-expanded="${loaded}">
           <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
           <span>${loaded ? '收起评论' : `${count} 条评论`}</span>
         </button>`
      : '';
  const commentsBox =
    loaded && reply.commentList.length
      ? `<div class="reply-kids reply-comment-box">${renderReplyList(reply.commentList, opName)}</div>`
      : '';

  return `
    <div class="reply${depth ? ' is-nested' : ''}"${key ? ` data-key="${escapeHtml(key)}"` : ''}${
      reply.floor ? ` data-floor="${escapeHtml(reply.floor)}"` : ''
    }>
      <span class="reply-avatar" style="${avatarTone(reply.author)}">${escapeHtml(initial(reply.author))}</span>
      <div class="reply-body">
        <div class="reply-meta">
          <strong>${escapeHtml(reply.author)}</strong>
          ${opName && String(reply.author || '').trim() === opName ? '<span class="reply-op">楼主</span>' : ''}
          <span class="reply-time">${escapeHtml(reply.time)}</span>
          ${
            // 知乎的回答没有楼号，「赞同 N」才是这一层最重要的信号
            reply.votes
              ? `<span class="reply-votes" title="赞同数">赞同 ${escapeHtml(String(reply.votes))}</span>`
              : ''
          }
          ${
            // 只知道总数、点不开的评论数（知乎回答）：当文字放着，别做成按钮
            count && !canLoadComments ? `<span class="reply-comment-count">${count} 条评论</span>` : ''
          }
          ${
            reply.replyTo
              ? `<button class="reply-to" type="button" data-floor="${escapeHtml(reply.replyTo)}" title="跳到被回复的那一楼">回复 #${escapeHtml(reply.replyTo)}</button>`
              : ''
          }
          ${reply.floor ? `<span class="reply-floor">#${escapeHtml(reply.floor)}</span>` : ''}
        </div>
        <div class="reply-content">${reply.content || ''}</div>
        ${commentsBtn}
        ${commentsBox}
        ${nested}
      </div>
    </div>
  `;
}

// 一组回复 → 树 → HTML。主列表和楼中楼共用。
function renderReplyList(list, opName) {
  const { roots, children } = buildReplyTree((list || []).filter(Boolean));
  return roots.map((reply) => replyCard(reply, opName, children, 0)).join('');
}

function renderReplies(data, opName) {
  const list = (data.replies || []).filter(Boolean);
  if (!list.length) return `<div class="state">暂无${adapter && adapter.id === 'zhihu' ? '回答' : '回复'}</div>`;
  return renderReplyList(list, opName);
}

// 展开/收起都只动这一层，不重渲染 —— 重渲染会丢掉滚动位置和正在选中的文字
function setReplyFold(btn, open, quiet) {
  const box = btn.nextElementSibling;
  if (!box || !box.classList.contains('reply-kids')) return;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  const label = btn.querySelector('span');
  if (label) label.textContent = `${open ? '收起' : '展开'} ${btn.dataset.count} 条回复`;
  btn.classList.toggle('is-open', open);
  const key = btn.dataset.fold || btn.closest('.reply')?.dataset.key || '';
  if (key) {
    if (open) openNested.add(key);
    else openNested.delete(key);
  }
  // 一层一层点的时候把按钮留在原地；批量收起时别跟着最后一个按钮滚
  if (!open && !quiet) btn.scrollIntoView({ block: 'nearest' });
}

// 回复区右上角的「展开楼中楼 / 收起楼中楼」：一层层点太慢，给个总开关
function setAllFolds(btn, open) {
  const folds = Array.from(ui.detail.querySelectorAll('.reply-fold'));
  if (!folds.length) return;
  // 由外到内展开、由内到外收起，中间态不会出现「父层收了子层还开着」的空洞
  const order = open ? folds : folds.slice().reverse();
  for (const fold of order) setReplyFold(fold, open, true);
  btn.textContent = open ? '收起楼中楼' : '展开楼中楼';
  btn.setAttribute('aria-expanded', String(open));
}

// 跳到某一楼之前，得先把包着它的折叠层打开，否则 scrollIntoView 落在一个隐藏节点上
function revealFloor(node) {
  let box = node.parentElement && node.parentElement.closest('.reply-kids');
  while (box) {
    if (box.hidden) {
      const btn = box.previousElementSibling;
      if (btn && btn.classList.contains('reply-fold')) setReplyFold(btn, true);
      else box.hidden = false;
    }
    box = box.parentElement && box.parentElement.closest('.reply-kids');
  }
}

/* --------------------------------------------------------------------------
   虎扑楼中楼
   一层楼下面的讨论页面上不渲染，只在按钮上写个数字。
   点开才去拉，拉过的结果挂在 reply 上，重渲染时不会丢。
   -------------------------------------------------------------------------- */
function tidFromUrl(url) {
  const match = /hupu\.com\/(\d{5,})/.exec(String(url || ''));
  return match ? match[1] : '';
}

// 只重画回复区，保住滚动位置：评论插在点击处下方，内容一变长整页会往下窜，
// 这里按「被点的那层楼在视口里的位置」把它拉回原处。
function paintReplies(anchorKey) {
  const data = current && current.kind === 'topic' ? current.data : null;
  if (!data) return;
  const box = ui.detail.querySelector('.reply-list');
  if (!box) return;

  const findAnchor = () =>
    anchorKey ? box.querySelector(`.reply[data-key="${String(anchorKey).replace(/["\\]/g, '')}"]`) : null;
  const before = findAnchor();
  const top = before ? before.getBoundingClientRect().top : null;

  box.innerHTML = renderReplies(data, String(data.author || '').trim());
  const title = ui.detail.querySelector('.replies-title');
  if (title) {
    const word = adapter && adapter.id === 'zhihu' ? '回答' : '回复';
    const all = data.replies || [];
    const nested = all.filter((item) => item && (item.parentKey || item.replyTo)).length;
    title.innerHTML = `<span>${word} ${all.length}${
      nested ? `<em class="replies-sub">含 ${nested} 条楼中楼</em>` : ''
    }</span>${
      nested ? '<button class="replies-fold-all" type="button" aria-expanded="false">展开楼中楼</button>' : ''
    }`;
  }
  foldQuotes(box);

  if (top != null) {
    const after = findAnchor();
    if (after) ui.view.scrollTop += after.getBoundingClientRect().top - top;
  }
}

async function openComments(btn) {
  const key = btn.dataset.key;
  const data = current && current.kind === 'topic' ? current.data : null;
  if (!data || !key) return;
  const reply = (data.replies || []).find((item) => String(item.key || item.floor) === key);
  if (!reply) return;

  // 拉过一次之后，点击只是收起/展开，不再请求
  if (Array.isArray(reply.commentList)) {
    const box = btn.nextElementSibling;
    if (box && box.classList.contains('reply-comment-box')) {
      const open = box.hidden;
      box.hidden = !open;
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
      const label = btn.querySelector('span');
      if (label) label.textContent = open ? '收起评论' : `${reply.comments} 条评论`;
      if (!open) btn.scrollIntoView({ block: 'nearest' });
      return;
    }
  }

  if (btn.dataset.busy) return;
  btn.dataset.busy = '1';
  const label = btn.querySelector('span');
  const restore = label ? label.textContent : '';
  if (label) label.textContent = '加载中…';

  try {
    const tid = data.tid || tidFromUrl(data.url);
    const list = await window.forumApi.comments({ id: adapter.id, tid, pid: key });
    reply.commentList = Array.isArray(list) ? list : [];
    if (!reply.commentList.length) reply.comments = 0;
    delete btn.dataset.busy;
    paintReplies(key);
  } catch (_) {
    if (label) label.textContent = restore;
    delete btn.dataset.busy;
  }
}

// 当前视口顶部露出来的第一层楼：重画前后拿它的位置做锚，内容变了也不跳
function topVisibleKey() {
  const box = ui.detail.querySelector('.reply-list');
  if (!box) return '';
  const viewTop = ui.view.getBoundingClientRect().top;
  for (const node of box.querySelectorAll('.reply[data-key]')) {
    if (node.getBoundingClientRect().bottom > viewTop + 6) return node.dataset.key;
  }
  return '';
}

// 回复分几十页时不能「下一页」整篇重载：一次追加一页，楼号接着往下排
async function loadMoreFloors(btn) {
  const data = current && current.kind === 'topic' ? current.data : null;
  const url = btn.dataset.url;
  if (!data || !url || btn.dataset.busy) return;

  btn.dataset.busy = '1';
  btn.textContent = '加载中…';
  const anchor = topVisibleKey();
  try {
    const page = await window.forumApi.moreReplies({ id: adapter.id, url });
    const known = new Set((data.replies || []).map((item) => String(item.key || item.floor)));
    const fresh = (page.replies || []).filter((item) => {
      const key = String(item.key || item.floor);
      if (!key || known.has(key)) return false;
      known.add(key);
      return true;
    });

    // 虎扑没有楼号，下一页里又有一部分比首页「亮了」那批更早（那一批散在整贴里），
    // 所以要按时间插回去并重排楼号。其它站页面自上而下就是楼序、楼号自带，直接接上。
    const isHupu = Boolean(adapter && adapter.id === 'hupu');
    let merged;
    if (isHupu) {
      const base = Number(data.floorBase) || 2;
      merged = (data.replies || []).concat(fresh);
      merged.sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));

      const floorByKey = new Map();
      merged.forEach((item, index) => {
        item.floor = String(base + index);
        floorByKey.set(String(item.key || item.floor), item.floor);
      });
      // 楼号重排后，父层的楼号跟着变，跳楼链接得一起改
      for (const item of merged) {
        const parentFloor = item.parentKey && floorByKey.get(String(item.parentKey));
        if (parentFloor) item.replyTo = parentFloor;
      }
    } else {
      merged = (data.replies || []).concat(fresh);
    }

    data.replies = merged;
    data.nextUrl = page.nextUrl || '';
    if (page.replyTotal) data.replyTotal = page.replyTotal;
    data.loaded = data.replies.length;

    paintReplies(anchor);
    delete btn.dataset.busy;
    updateMoreButton();
  } catch (_) {
    btn.textContent = '加载失败，点一下重试';
    delete btn.dataset.busy;
  }
}

function updateMoreButton() {
  const data = current && current.kind === 'topic' ? current.data : null;
  const btn = ui.detail.querySelector('.detail-more');
  if (!data || !btn) return;
  if (data.nextUrl) {
    btn.dataset.url = data.nextUrl;
    const left = Number(data.replyTotal) ? data.replyTotal - (data.replies || []).length : 0;
    if (adapter && adapter.id === 'hupu') {
      btn.textContent = left > 0 ? `加载更多楼层（还有 ${left} 层）` : '加载更多楼层';
    } else {
      btn.textContent = left > 0 ? `加载更多回复（还有 ${left} 条）` : '加载更多回复';
    }
    btn.hidden = false;
  } else {
    btn.hidden = true;
  }
}

function renderDetail(data) {
  // 换帖子了就把上一帖记住的折叠状态扔掉：楼层 key 跨帖会撞（虎扑是纯数字 pid）
  const url = String((current && current.url) || '');
  if (url !== lastReplyUrl) {
    openNested.clear();
    lastReplyUrl = url;
  }
  // 楼主自己下场回复时标出来，长贴里能一眼找到原帖作者
  const opName = String(data.author || '').trim();
  // 知乎日报这类「一篇文章」没有回帖区，别留一个空空的「回答 0」
  const noReplies = Boolean(data.noReplies);
  const replies = noReplies ? '' : renderReplies(data, opName);
  const list = data.replies || [];
  // 挂在别人楼层下的回复数：默认收起后，标题上得把「还有这么多条」说出来，
  // 否则又回到「怎么只剩十层，是不是丢楼层了」
  const nestedCount = list.filter((reply) => reply && (reply.parentKey || reply.replyTo)).length;

  // 回复分很多页的站点都可以「追加一页」，不用整篇重载（虎扑 / 4D4Y / V2EX / NGA / linux.do）。
  // 知乎单页最多也只有加载出来的那些回答，没有可翻的下一页。
  const appendReplies = Boolean(adapter && adapter.id !== 'zhihu');
  const left =
    appendReplies && Number(data.replyTotal) ? `（还有 ${data.replyTotal - (data.replies || []).length} 层）` : '';
  const moreReplies = data.nextUrl
    ? appendReplies
      ? `<button class="more detail-more" type="button" data-url="${escapeHtml(data.nextUrl)}" title="继续加载回复">加载更多楼层${left}</button>`
      : `<button class="more detail-more" type="button" data-url="${escapeHtml(data.nextUrl)}" title="下一页回复">下一页回复</button>`
    : '';

  const detailMeta = [];
  if (data.node) detailMeta.push(`<span class="node">${escapeHtml(data.node)}</span>`);
  if (data.author) detailMeta.push(escapeHtml(data.author));
  if (data.time) detailMeta.push(escapeHtml(data.time));

  // 星标跟着 current 走（翻页归一到同一篇，所以「下一页回复」之后仍是已收藏状态）
  const starred = Boolean(current && current.kind === 'topic' && isBookmarked(current.url));

  // 知乎正文下面是「回答」，不是楼层；标题上跟着站点的叫法走，别让人以为丢楼层
  const replyWord = adapter && adapter.id === 'zhihu' ? '回答' : '回复';

  ui.detail.innerHTML = `
    <div class="detail-head">
      <button class="detail-star${starred ? ' is-on' : ''}" type="button"
        aria-pressed="${starred}" title="${starred ? '取消收藏 (S)' : '收藏 (S)'}"
        aria-label="${starred ? '取消收藏这篇帖子' : '收藏这篇帖子'}">
        <svg viewBox="0 0 24 24"><path d="M12 3.9l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.6 10l5.8-.8z" /></svg>
      </button>
      <h1>${escapeHtml(data.title)}</h1>
      <div class="detail-meta">${detailMeta.join(' · ')}</div>
    </div>
    <div class="article">${data.content || ''}</div>
    ${
      noReplies
        ? ''
        : `<div class="replies-title">
      <span>${replyWord} ${list.length}${
        nestedCount ? `<em class="replies-sub">含 ${nestedCount} 条楼中楼</em>` : ''
      }</span>
      ${
        nestedCount
          ? '<button class="replies-fold-all" type="button" aria-expanded="false">展开楼中楼</button>'
          : ''
      }
    </div>
    <div class="reply-list">${replies}</div>
    ${
      // 知乎未登录只放出 3 条回答：与其让人以为「就三个回答」，不如说清楚再给个登录入口
      adapter && adapter.id === 'zhihu' && !loggedIn && list.length >= 3
        ? '<button class="reply-login-hint" type="button">未登录时知乎只放出前 3 条回答 · 登录后看全部</button>'
        : ''
    }
    ${moreReplies}`
    }
    <div class="detail-foot">
      <button class="detail-back" type="button" title="返回列表 (Q)">← 返回列表</button>
    </div>
  `;

  // 长贴里图片很多，进入可视区再加载，省流量也不拖慢首屏
  for (const img of ui.detail.querySelectorAll('img')) {
    img.loading = 'lazy';
    img.decoding = 'async';
  }

  // 虎扑视频直链带 auth_key，过期就 403（表现为一块黑框）。
  // 页面上留了一份不带签名的地址，播不动时换过去再试一次，只试一次。
  for (const video of ui.detail.querySelectorAll('video[data-alt]')) {
    video.addEventListener('error', () => {
      if (video.dataset.tried === '1' || !video.dataset.alt) return;
      video.dataset.tried = '1';
      video.src = video.dataset.alt;
      video.load();
    });
  }

  // 详情页这时还没切到前台（display: none），量不到真实高度，等一帧再收引用
  requestAnimationFrame(() => foldQuotes(ui.detail));
}

/* --------------------------------------------------------------------------
   引用折叠
   一层楼里把别人的话整段摊开，自己的回复就被挤没了；连着翻几层下来全是
   大段引文，分不清哪句是谁说的。超过四行先收起来，点一下看全。
   -------------------------------------------------------------------------- */
const QUOTE_FOLD_H = 96;

function foldQuote(box) {
  if (!box) return;
  // 只在「还没收过」的时候判断：用户手动展开之后，图片加载完不该把它又收回去
  if (box.classList.contains('is-long')) return;
  const body = box.querySelector('.q-b');
  if (!body || body.scrollHeight <= QUOTE_FOLD_H) return;

  box.classList.add('is-long', 'is-folded');
  if (!box.querySelector('.q-more')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'q-more';
    btn.textContent = '展开引用';
    box.appendChild(btn);
  }
}

function foldQuotes(root) {
  for (const box of root.querySelectorAll('.q')) foldQuote(box);
  // 懒加载图落地前高度不够，会漏判；图一到位再补一次
  for (const img of root.querySelectorAll('.q-b img')) {
    if (img.complete) continue;
    img.addEventListener('load', () => foldQuote(img.closest('.q')), { once: true });
  }
}

function toggleQuote(box) {
  const folded = box.classList.toggle('is-folded');
  const btn = box.querySelector('.q-more');
  if (!btn) return;
  btn.textContent = folded ? '展开引用' : '收起引用';
  // 收起后内容一下变短，把引用块拉回视野，免得人盯着空白不知道发生了什么
  if (folded) box.scrollIntoView({ block: 'nearest' });
}

// 跳到某一楼。Discourse 的「回复 #N」是扁平列表里唯一的层级线索，
// 看不到被回复的原话时，至少能一步跳过去。
function jumpToFloor(floor) {
  const key = String(floor || '').replace(/["\\]/g, '');
  if (!key) return;
  const target =
    key === '1'
      ? ui.detail.querySelector('.article')
      : ui.detail.querySelector(`.reply[data-floor="${key}"]`);
  if (!target) return;
  if (key !== '1') revealFloor(target);
  target.scrollIntoView({ block: 'start', behavior: 'smooth' });
  // 连点同一楼也要让高亮动画重播一次
  target.classList.remove('flash');
  void target.offsetWidth;
  target.classList.add('flash');
  setTimeout(() => target.classList.remove('flash'), 1400);
}

/* --------------------------------------------------------------------------
   正文大图
   -------------------------------------------------------------------------- */
function openLightbox(img) {
  if (!img) return;
  // 懒加载图在还没进视口时 src 可能是空，currentSrc 更可靠
  const src = img.currentSrc || img.src;
  if (!src) return;
  ui.lightboxImg.src = src;
  ui.lightboxImg.alt = img.alt || '';
  ui.lightbox.classList.remove('hidden');
  ui.lightboxClose.focus();
}

function closeLightbox() {
  if (ui.lightbox.classList.contains('hidden')) return;
  ui.lightbox.classList.add('hidden');
  // 断掉 src，避免大图一直占着解码内存
  ui.lightboxImg.removeAttribute('src');
}

/* --------------------------------------------------------------------------
   导航
   -------------------------------------------------------------------------- */
async function go(url, kind, options = {}) {
  const { push = true, restore = 0, tabId, fresh = false } = options;
  if (!adapter || !url) return;
  const token = ++navToken;
  setBusy(1);

  try {
    const data = await window.forumApi.page({ id: adapter.id, url, kind, fresh });
    // 期间用户又发起了新的导航，这份结果已经过时
    if (token !== navToken) return;

    if (push) {
      if (historyIndex >= 0 && historyStack[historyIndex]) {
        historyStack[historyIndex].scroll = ui.view.scrollTop;
      }
      historyStack = historyStack.slice(0, historyIndex + 1);
      historyStack.push({ url, kind, scroll: 0 });
      historyIndex = historyStack.length - 1;
    }

    current = { url, kind, data };
    if (kind === 'list') {
      // 先按 URL 反查所属板块，认不出来才用点击时指定的那个。
      // 反查要忽略分页参数：?tab=tech&p=2 仍属于「技术」，整串比较会认不出来；
      // 也正因为反查优先，V2EX「最热」翻页（官方跳到全部的最新页）能把高亮
      // 顺势交给「全部」，不会一直挂着「最热」却显示全部列表。
      const key = (raw) => {
        try {
          const u = new URL(raw, adapter.baseUrl || undefined);
          u.searchParams.delete('p');
          u.searchParams.delete('page');
          const query = u.searchParams.toString();
          return u.pathname.replace(/\/+$/, '') + (query ? `?${query}` : '');
        } catch (_) {
          return String(raw || '');
        }
      };
      const hit = allTabsOf(adapter).find((tab) => key(tab.url) === key(url));
      if (hit) activeTabId = hit.id || hit.url;
      else if (tabId) activeTabId = tabId;
    }
    if (kind === 'topic') {
      markRead(url);
      recordView(url, data);
      renderDetail(data);
      show('detail');
      document.title = `${data.title} - ${adapter.name}`;
    } else {
      renderList(data);
      show('list');
      document.title = adapter.name;
    }

    updateSearchUI();
    updateNav();
    updateActiveTab();
    // 详情从顶部开始；从帖子返回列表时恢复到原来的滚动位置。
    requestAnimationFrame(() => {
      ui.view.scrollTop = restore || 0;
    });
  } catch (error) {
    if (token !== navToken) return;
    const message = friendlyError(error);
    const needLogin = /登录/.test(message) && adapter.authEnabled && !loggedIn;
    ui.error.innerHTML = `
      <div class="error-text">${escapeHtml(message)}</div>
      <div class="error-actions">
        ${needLogin ? '<button id="gotoLogin" type="button" class="primary">去登录</button>' : ''}
        <button id="retry" type="button">重试</button>
      </div>
    `;
    show('error');
    const loginButton = $('gotoLogin');
    if (loginButton) loginButton.addEventListener('click', () => window.forumApi.login(adapter.id));
    const retryButton = $('retry');
    if (retryButton) retryButton.addEventListener('click', () => go(url, kind, { push: false, fresh: true }));
  } finally {
    setBusy(-1);
  }
}

function goBack() {
  if (historyIndex <= 0) return;
  if (historyStack[historyIndex]) historyStack[historyIndex].scroll = ui.view.scrollTop;
  historyIndex -= 1;
  const entry = historyStack[historyIndex];
  go(entry.url, entry.kind, { push: false, restore: entry.scroll || 0 });
}

function goForward() {
  if (historyIndex >= historyStack.length - 1) return;
  if (historyStack[historyIndex]) historyStack[historyIndex].scroll = ui.view.scrollTop;
  historyIndex += 1;
  const entry = historyStack[historyIndex];
  go(entry.url, entry.kind, { push: false, restore: entry.scroll || 0 });
}

// target：可选的直达目标（来自观看历史）。切论坛的同时打开某篇帖子，
// 省掉「先落到第一个板块、再点一次」这一步。
function selectForum(id, target) {
  const found = adapters.find((item) => item.id === id);
  if (!found) return;

  closeForumPanel();
  closeHistoryPanel();
  adapter = found;
  inHall = false;
  loggedIn = Boolean(found.loggedIn);
  lastForumId = id;
  localStorage.setItem('forum-client:last-forum', id);
  applyForumSkin(found);
  // 丢弃上一个论坛还没回来的请求，避免它把新论坛的内容覆盖掉
  navToken += 1;
  cancelWarm();
  historyStack = [];
  historyIndex = -1;
  current = null;
  lastList = null;
  onlyUnread = false;
  focusIndex = -1;
  activeTabId = '';
  resetSearch();
  closeAccountMenu();
  updateChrome();
  updateSearchUI();
  renderTabs();
  updateNav();
  refreshAccount();
  if (found.homeRequiresAuth && !loggedIn && !target) {
    show('list');
    ui.list.innerHTML = `<div class="state">请先登录 ${escapeHtml(found.name)}，再查看你收藏的版面</div>`;
    return;
  }
  if (target && target.url) {
    // 先垫一层列表在栈底：详情页的「返回列表」和 Q 键才有地方可退。
    // 这层只在真正后退时才发请求，不会为了打开一篇帖子多加载一次列表。
    historyStack = [{ url: entryUrl(found), kind: 'list', scroll: 0 }];
    historyIndex = 0;
    go(target.url, target.kind || 'topic');
    return;
  }
  go(entryUrl(found), 'list');
}

// 进入论坛时默认打开哪个板块：用户自己排过、隐藏过或添加过板块，就打开当前显示的第一个。
// 没动过（本地没有记录）仍走站点的 homeUrl —— 各站首页语义不同，
// 比如 4D4Y 的首页是「奇客怪谈」，而第一个板块是需登录的 Discovery，
// 默认换过去就成了「未登录打不开」，属于倒退。
// 排序第一位恰好是需要登录的板块、又没登录，就顺延到下一个能看的。
function hasTabCustomization(forumId) {
  const prefs = readTabPrefs(forumId);
  return readTabOrder(forumId).length > 0 || prefs.hidden.length > 0 || prefs.custom.length > 0;
}

function entryUrl(found) {
  if (!hasTabCustomization(found.id)) return found.homeUrl;
  const tab = visibleTabsOf(found).find(
    (item) => item.url && item.action !== 'login' && !(item.authOnly && !loggedIn)
  );
  return tab ? tab.url : found.homeUrl;
}

function hideBrokenImages(event) {
  if (event.target.tagName === 'IMG') event.target.style.visibility = 'hidden';
}

// 可选中的目标：置顶折叠条 + 帖子行 + 下一页按钮（纯键盘也能翻页、翻置顶）
function listTargets() {
  return Array.from(ui.list.querySelectorAll('.pin-fold, .row, .more')).filter(
    (node) => !node.closest('[hidden]')
  );
}

/* 悬停预热：停 130ms 再发，避免快速划过时把整页帖子都拉一遍 */
let warmTimer = null;
let warmTarget = '';

function warmUp(url, kind) {
  if (!adapter || !url || document.hidden) return;
  if (typeof window.forumApi.warm !== 'function') return;
  if (warmTarget === url) return;
  cancelWarm();
  warmTarget = url;
  warmTimer = setTimeout(() => {
    warmTimer = null;
    if (!adapter) return;
    window.forumApi.warm(adapter.id, url, kind).catch(() => {});
  }, 130);
}

function cancelWarm() {
  warmTarget = '';
  if (warmTimer) {
    clearTimeout(warmTimer);
    warmTimer = null;
  }
}

function moveFocus(delta) {
  const rows = listTargets();
  if (!rows.length) return;
  if (focusIndex < 0) focusIndex = delta > 0 ? 0 : rows.length - 1;
  else focusIndex = Math.max(0, Math.min(rows.length - 1, focusIndex + delta));
  rows.forEach((row, index) => row.classList.toggle('focused', index === focusIndex));
  const active = rows[focusIndex];
  active.scrollIntoView({ block: 'nearest' });
  // 键盘移动同样预热，j/k 选到哪条就已经在手上了
  warmUp(active.dataset.url, active.classList.contains('more') ? 'list' : 'topic');
}

function openFocused(target) {
  if (!target) return;
  if (target.classList.contains('pin-fold')) togglePins(target);
  else if (target.classList.contains('more')) go(target.dataset.url, 'list', { tabId: activeTabId });
  else go(target.dataset.url, 'topic');
}

function bindEvents() {
  ui.forumBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleForumPanel();
  });

  ui.hallBtn.addEventListener('click', openHall);

  ui.fpInput.addEventListener('input', () => {
    panelIndex = 0;
    renderPanelList(ui.fpInput.value);
    updatePanelActive(true);
  });

  ui.fpList.addEventListener('click', (event) => {
    const item = event.target.closest('.fp-item');
    if (item) selectForum(item.dataset.forumId);
  });

  // 面板打开时按键先给面板：↑↓ 选择、Enter 进入、Esc 关闭
  ui.forumPanel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeForumPanel();
      ui.forumBtn.focus();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      movePanelFocus(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const target = panelItems[panelIndex];
      if (target) selectForum(target.id);
    }
  });

  ui.hall.addEventListener('click', (event) => {
    // 刚拖完卡片会补发一个 click，别把它当成“进入论坛”
    if (Date.now() - dragEndedAt < 250) return;
    // 大厅顶部的新版本横幅：立即更新 / 忽略此版本
    const updateBtn = event.target.closest('[data-update-act]');
    if (updateBtn) {
      event.stopPropagation();
      const act = updateBtn.dataset.updateAct;
      if (act === 'install') installPendingUpdate();
      else if (act === 'dismiss' && pendingUpdate) {
        dismissedUpdate = pendingUpdate.latest;
        try {
          localStorage.setItem('forum-client:update-dismissed', dismissedUpdate);
        } catch (_) {
          // 忽略
        }
        renderHall();
      }
      return;
    }
    // 大厅标题栏的「添加论坛」
    if (event.target.closest('.hall-add')) {
      openAddModal();
      return;
    }
    // 大厅标题栏的「设置」
    if (event.target.closest('.hall-settings')) {
      openSettingsModal();
      return;
    }
    // 「已移除 N 个内置论坛 · 恢复」/ 空大厅里的「恢复内置论坛」
    if (event.target.closest('.hall-restore')) {
      restoreHiddenForums();
      return;
    }
    // 卡片上的移除按钮（自定义和内置都有）
    const delBtn = event.target.closest('.card-del');
    if (delBtn) {
      event.stopPropagation();
      removeForum(delBtn.dataset.delId);
      return;
    }
    // 卡片上的登录按钮：只弹该站登录窗，不进入论坛
    const loginBtn = event.target.closest('.card-login');
    if (loginBtn) {
      event.stopPropagation();
      window.forumApi.login(loginBtn.dataset.loginId);
      return;
    }
    const card = event.target.closest('.forum-card');
    if (card) selectForum(card.dataset.forumId);
  });

  // 添加论坛弹窗
  ui.addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitAddUrl();
  });
  ui.addConfirm.addEventListener('click', confirmAddForum);
  ui.addClose.addEventListener('click', closeAddModal);
  ui.addCancel.addEventListener('click', closeAddModal);
  ui.addModal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset && event.target.dataset.close) closeAddModal();
  });
  ui.addUrl.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAddModal();
    }
  });
  ui.addName.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      confirmAddForum();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeAddModal();
    }
  });

  // 设置弹窗：linux.do 内置代理开关、关闭最小化、阅读比例、恢复已移除的内置论坛
  ui.settingsClose.addEventListener('click', closeSettingsModal);
  ui.settingsModal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset && event.target.dataset.close) closeSettingsModal();
  });
  ui.setLinuxdoProxy.addEventListener('click', toggleLinuxdoProxy);
  ui.setCloseToTray.addEventListener('click', toggleCloseToTray);
  ui.setAutoUpdate.addEventListener('click', toggleAutoCheckUpdate);
  ui.setCheckUpdate.addEventListener('click', () => runUpdateCheck(ui.setCheckUpdate, ui.setUpdateHint));
  ui.setReadWidth.addEventListener('input', () => previewReading('readWidth', ui.setReadWidth.value));
  ui.setReadWidth.addEventListener('change', () => saveReading('readWidth', ui.setReadWidth.value));
  ui.setReadFont.addEventListener('input', () => previewReading('readFont', ui.setReadFont.value));
  ui.setReadFont.addEventListener('change', () => saveReading('readFont', ui.setReadFont.value));
  ui.setHiddenList.addEventListener('click', (event) => {
    const btn = event.target.closest('.set-restore-one');
    if (btn) restoreHiddenForums([btn.dataset.restoreId]);
  });
  ui.setCustomList.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-icon-act]');
    if (!btn || btn.disabled) return;
    updateCustomIcon(btn.dataset.id, btn.dataset.iconAct);
  });

  // 板块管理弹窗：入口按钮 + 勾选显示 / 上移下移 / 添加 / 删除 / 恢复默认
  ui.tabManageBtn.addEventListener('click', openTabsModal);
  ui.tabsClose.addEventListener('click', closeTabsModal);
  ui.tabsDone.addEventListener('click', closeTabsModal);
  ui.tabsModal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset && event.target.dataset.close) closeTabsModal();
  });
  ui.tabsMgrList.addEventListener('change', (event) => {
    const box = event.target.closest('input[data-act="toggle"]');
    if (!box) return;
    const row = box.closest('.tm-row');
    if (row) toggleManagedTab(row.dataset.key, box.checked);
  });
  ui.tabsMgrList.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-act]');
    if (!btn) return;
    const row = btn.closest('.tm-row');
    const key = row && row.dataset.key;
    if (!key) return;
    const act = btn.dataset.act;
    if (act === 'up') moveManagedTab(key, -1);
    else if (act === 'down') moveManagedTab(key, 1);
    else if (act === 'remove') removeManagedTab(key);
  });
  ui.tabsAddForm.addEventListener('submit', submitAddTab);
  ui.tabsReset.addEventListener('click', resetManagedTabs);

  // 拖动排序：拖动中实时把卡片插到目标位置，松手才落盘。
  ui.hall.addEventListener('dragstart', (event) => {
    if (event.target.closest('.card-del, .card-login, .hall-add, .hall-settings, .hall-restore')) {
      event.preventDefault();
      return;
    }
    const card = event.target.closest('.forum-card');
    if (!card) return;
    dragForumId = card.dataset.forumId;
    card.classList.add('dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      try {
        event.dataTransfer.setData('text/plain', dragForumId);
      } catch (_) {
        // 个别环境不给写剪贴板，拖动本身不受影响
      }
    }
  });

  ui.hall.addEventListener('dragover', (event) => {
    if (!dragForumId) return;
    const dragging = ui.hall.querySelector('.forum-card.dragging');
    const target = event.target.closest('.forum-card');
    if (!dragging || !target || target === dragging) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const rect = target.getBoundingClientRect();
    // 同一行看左右、换行看上下：过中线就插到目标后面，手感跟文件管理器一致
    const sameRow = Math.abs(event.clientY - (rect.top + rect.height / 2)) < rect.height / 2;
    const after = sameRow
      ? event.clientX > rect.left + rect.width / 2
      : event.clientY > rect.top + rect.height / 2;
    target.parentNode.insertBefore(dragging, after ? target.nextSibling : target);
  });

  ui.hall.addEventListener('drop', (event) => {
    if (!dragForumId) return;
    event.preventDefault();
  });

  ui.hall.addEventListener('dragend', () => {
    const dragging = ui.hall.querySelector('.forum-card.dragging');
    if (dragging) dragging.classList.remove('dragging');
    const moved = Boolean(dragForumId);
    dragForumId = '';
    dragEndedAt = Date.now();
    if (!moved) return;
    saveCurrentOrder();
    // 重绘一次让焦点/「最近」标记跟着新位置走
    renderHall();
  });

  // 卡片可 Tab 聚焦，回车/空格等同点击（拦下冒泡，免得全局 Enter 又进一次）
  ui.hall.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // 卡片里的按钮自己会响应回车，别再让全局 Enter 顺带进论坛
    if (event.target.closest('.card-login, .card-del, .hall-add, .hall-settings, .hall-restore')) {
      event.stopPropagation();
      return;
    }
    const card = event.target.closest('.forum-card');
    if (!card) return;
    event.preventDefault();
    event.stopPropagation();
    selectForum(card.dataset.forumId);
  });

  ui.back.addEventListener('click', goBack);
  ui.forward.addEventListener('click', goForward);

  ui.reload.addEventListener('click', () => {
    // 手动刷新要拿最新的，跳过主进程的页面缓存
    if (current) go(current.url, current.kind, { push: false, restore: ui.view.scrollTop, fresh: true });
  });

  ui.external.addEventListener('click', () => {
    if (current) window.forumApi.openExternal(current.url);
  });

  /* 观看历史：面板本身用事件委托，记录多时也只挂一个监听 */
  ui.histBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleHistoryPanel();
  });

  ui.histClear.addEventListener('click', (event) => {
    event.stopPropagation();
    clearHistory();
  });

  ui.histList.addEventListener('click', (event) => {
    const del = event.target.closest('.hist-del');
    if (del) {
      event.stopPropagation();
      const row = del.closest('.hist-row');
      if (row) removeHistory(row.dataset.key);
      return;
    }
    const row = event.target.closest('.hist-row');
    if (row) openHistoryEntry(row.dataset.key);
  });

  // 面板里方向键上下走、回车打开（列表长了不必回到鼠标）
  ui.histList.addEventListener('keydown', (event) => {
    const row = event.target.closest('.hist-row');
    if (!row) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      openHistoryEntry(row.dataset.key);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      // 中间夹着「今天 / 昨天」的分组标题，得跳过它们找下一条真记录
      let next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
      while (next && !next.classList.contains('hist-row')) {
        next = event.key === 'ArrowDown' ? next.nextElementSibling : next.previousElementSibling;
      }
      if (next) next.focus();
      // 别让方向键继续往上传给列表的 J/K 移动
      event.stopPropagation();
    }
  });

  /* 收藏：同样是事件委托 */
  ui.bmBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleBookmarks();
  });

  ui.bmClear.addEventListener('click', (event) => {
    event.stopPropagation();
    clearBookmarks();
  });

  ui.bmInput.addEventListener('input', () => {
    bmQuery = ui.bmInput.value;
    renderBookmarks();
  });

  // 搜索框里 Esc 先清词、再关面板；↓ 把焦点交给第一条，接着就能用方向键翻
  ui.bmInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (bmQuery) {
        bmQuery = '';
        ui.bmInput.value = '';
        renderBookmarks();
        return;
      }
      closeBookmarks();
      ui.bmBtn.focus();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const first = ui.bmList.querySelector('.hist-row');
      if (first) first.focus();
    }
  });

  ui.bmList.addEventListener('click', (event) => {
    const del = event.target.closest('.hist-del');
    if (del) {
      event.stopPropagation();
      const row = del.closest('.hist-row');
      if (row) removeBookmark(row.dataset.key);
      return;
    }
    const row = event.target.closest('.hist-row');
    if (row) openBookmarkEntry(row.dataset.key);
  });

  ui.bmList.addEventListener('keydown', (event) => {
    const row = event.target.closest('.hist-row');
    if (!row) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      openBookmarkEntry(row.dataset.key);
      return;
    }
    // Delete 取消收藏：用显式键，不抢 Backspace（那个在应用里是「后退」）
    if (event.key === 'Delete') {
      event.preventDefault();
      event.stopPropagation();
      let next = row.nextElementSibling;
      while (next && !next.classList.contains('hist-row')) next = next.nextElementSibling;
      if (!next) {
        next = row.previousElementSibling;
        while (next && !next.classList.contains('hist-row')) next = next.previousElementSibling;
      }
      removeBookmark(row.dataset.key);
      if (next && next.isConnected) next.focus();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      // 中间夹着论坛分组标题，跳过它们找下一条真记录
      let next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
      while (next && !next.classList.contains('hist-row')) {
        next = event.key === 'ArrowDown' ? next.nextElementSibling : next.previousElementSibling;
      }
      if (next) next.focus();
      event.stopPropagation();
    }
  });

  ui.login.addEventListener('click', () => {
    if (adapter) window.forumApi.login(adapter.id);
  });

  ui.accountBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (ui.accountMenu.classList.contains('hidden')) openAccountMenu();
    else closeAccountMenu();
  });

  ui.logout.addEventListener('click', () => {
    closeAccountMenu();
    if (adapter) window.forumApi.logout(adapter.id);
  });

  ui.themeBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleThemePanel();
  });

  ui.unreadChip.addEventListener('click', () => {
    onlyUnread = !onlyUnread;
    if (lastList) renderList(lastList);
  });

  ui.searchBtn.addEventListener('click', openSearch);
  ui.searchClose.addEventListener('click', () => {
    closeSearch(true);
    ui.searchBtn.focus();
  });
  ui.searchInput.addEventListener('input', applySearch);
  ui.searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      // 有内容先清内容，空的时候再收起输入框
      if (ui.searchInput.value) {
        ui.searchInput.value = '';
        applySearch();
        ui.searchCount.textContent = '';
      } else {
        closeSearch(false);
        ui.searchBtn.focus();
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      // 置顶组收起时，DOM 里第一条可能是被藏起来的置顶帖，回车别开它
      const target =
        ui.list.querySelector('.row.focused') ||
        listTargets().find((node) => node.classList.contains('row'));
      if (target) go(target.dataset.url, 'topic');
      return;
    }
    // ↓ 只把高亮挪到列表里，焦点还留在输入框，方便接着改关键词
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(1);
    }
  });

  ui.toTop.addEventListener('click', () => {
    ui.view.scrollTo({ top: 0, behavior: 'smooth' });
  });

  ui.view.addEventListener('scroll', () => {
    ui.toTop.classList.toggle('hidden', ui.view.scrollTop < 320);
  });

  document.addEventListener('click', (event) => {
    if (
      !ui.themePanel.classList.contains('hidden') &&
      !ui.themePanel.contains(event.target) &&
      !ui.themeBtn.contains(event.target)
    ) {
      closeThemePanel();
    }
    if (!ui.accountMenu.classList.contains('hidden') && !ui.account.contains(event.target)) {
      closeAccountMenu();
    }
    if (
      !ui.forumPanel.classList.contains('hidden') &&
      !ui.forumPanel.contains(event.target) &&
      !ui.forumBtn.contains(event.target)
    ) {
      closeForumPanel();
    }
    // 面板里的点击自己处理（打开某条 / 删除某条），这里只管点到外面
    if (
      !ui.histPanel.classList.contains('hidden') &&
      !ui.histPanel.contains(event.target) &&
      !ui.histBtn.contains(event.target)
    ) {
      closeHistoryPanel();
    }
    if (
      !ui.bmPanel.classList.contains('hidden') &&
      !ui.bmPanel.contains(event.target) &&
      !ui.bmBtn.contains(event.target)
    ) {
      closeBookmarks();
    }
  });

  ui.list.addEventListener('click', (event) => {
    // 过滤没命中的提示里那颗「清除过滤」
    if (event.target.closest('.clear-filter')) {
      closeSearch(true);
      return;
    }
    const fold = event.target.closest('.pin-fold');
    if (fold) {
      const picked = String(window.getSelection() || '').trim();
      if (!picked) togglePins(fold);
      return;
    }
    const target = event.target.closest('.more, .row');
    if (!target) return;
    // 刚在标题上拖选过一段（想复制标题）：这不是“点进帖子”，别跳走
    const picked = String(window.getSelection() || '').trim();
    if (picked) return;
    // Ctrl/⌘ + 点击：交给系统浏览器，便于对照原文或留档
    if ((event.ctrlKey || event.metaKey) && target.classList.contains('row')) {
      window.forumApi.openExternal(target.dataset.url);
      return;
    }
    openFocused(target);
  });

  // 悬停预热：鼠标停在帖子上稍久一点，就先把内容取回来。
  // 点下去时主进程已有缓存（或正在取），几乎不用等。
  ui.list.addEventListener('pointerover', (event) => {
    const target = event.target.closest('.row, .more');
    if (!target) return;
    warmUp(target.dataset.url, target.classList.contains('more') ? 'list' : 'topic');
  });
  ui.list.addEventListener('pointerleave', cancelWarm);

  // 板块标签悬停也预热，切板块不用再等一次请求
  ui.tabs.addEventListener('pointerover', (event) => {
    const tab = event.target.closest('.tab');
    if (tab && tab.dataset.url) warmUp(tab.dataset.url, 'list');
  });

  // 标签多到放不下时，滚轮在标签栏上转成横向滚动（滚动条已隐藏，只能靠这个）
  ui.tabs.addEventListener(
    'wheel',
    (event) => {
      if (ui.tabs.scrollWidth <= ui.tabs.clientWidth) return;
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      ui.tabs.scrollLeft += event.deltaY;
      event.preventDefault();
    },
    { passive: false }
  );

  /* 板块排序：按住标签左右拖，松手即存。
     不用原生 draggable —— <button> 上的 draggable 在各浏览器表现不一致，
     自定义指针拖动还能顺便做「拖到边缘自动滚动」和方向判定。 */
  ui.tabs.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const button = event.target.closest('.tab');
    // 没有 data-url 的是「登录后显示收藏」这类占位标签，不参与排序
    if (!button || !button.dataset.url) return;
    tabDrag = {
      node: button,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false
    };
  });

  ui.tabs.addEventListener('pointermove', (event) => {
    if (!tabDrag || event.pointerId !== tabDrag.pointerId) return;
    const dx = event.clientX - tabDrag.startX;
    const dy = event.clientY - tabDrag.startY;

    if (!tabDrag.moved) {
      // 5px 以内当作点击，免得手一抖就换了位置
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      // 触屏上竖着划是在滚页面，不是排序
      if (event.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx)) {
        tabDrag = null;
        return;
      }
      tabDrag.moved = true;
      tabDrag.node.classList.add('dragging');
      ui.tabs.classList.add('is-reordering');
      if (tabDrag.node.setPointerCapture) {
        // 合成事件（测试）没有真实指针，捕获失败不影响排序
        try {
          tabDrag.node.setPointerCapture(event.pointerId);
        } catch (_) {}
      }
    }

    event.preventDefault();
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const target = hit && hit.closest ? hit.closest('.tab') : null;
    if (target && target !== tabDrag.node) {
      const rect = target.getBoundingClientRect();
      // 过中线就插到它后面，横向列表的手感和文件管理器一致
      const after = event.clientX > rect.left + rect.width / 2;
      target.parentNode.insertBefore(tabDrag.node, after ? target.nextSibling : target);
    }

    // 拖到两侧边缘时自动横向滚，标签多到放不下时也能翻到后面
    const box = ui.tabs.getBoundingClientRect();
    if (event.clientX < box.left + 36) ui.tabs.scrollLeft -= 12;
    else if (event.clientX > box.right - 36) ui.tabs.scrollLeft += 12;
  });

  const endTabDrag = (event) => {
    if (!tabDrag) return;
    const drag = tabDrag;
    tabDrag = null;
    ui.tabs.classList.remove('is-reordering');
    drag.node.classList.remove('dragging');
    if (drag.node.hasPointerCapture && drag.node.hasPointerCapture(drag.pointerId)) {
      try {
        drag.node.releasePointerCapture(drag.pointerId);
      } catch (_) {}
    }
    if (!drag.moved) return;
    tabDragEndedAt = Date.now();
    saveTabOrder();
    updateActiveTab();
  };
  ui.tabs.addEventListener('pointerup', endTabDrag);
  ui.tabs.addEventListener('pointercancel', endTabDrag);

  ui.detail.addEventListener('click', (event) => {
    const anchor = event.target.closest('a');
    // 链接一律先掐掉默认跳转：真让 <a> 自己跳，整个应用窗口会变成那个网页，
    // preload 跟着没了，界面直接废掉。哪怕下面要提前 return，这一步也必须先做。
    if (anchor && anchor.href) event.preventDefault();
    // 刚在正文里拖选过一段：这是在选字（可能正好压在链接上），不是在点它
    const picked = String(window.getSelection() || '').trim();
    if (picked) return;
    if (event.target.closest('.detail-star')) {
      toggleCurrentBookmark();
      return;
    }
    // 引用块自己带的那颗「展开/收起」，和「回复 #N」的跳转
    const quoteMore = event.target.closest('.q-more');
    if (quoteMore) {
      const box = quoteMore.closest('.q');
      if (box) toggleQuote(box);
      return;
    }
    // 楼中楼：父楼层底部的「展开 N 条回复」
    const foldAll = event.target.closest('.replies-fold-all');
    if (foldAll) {
      setAllFolds(foldAll, foldAll.getAttribute('aria-expanded') !== 'true');
      return;
    }
    const fold = event.target.closest('.reply-fold');
    if (fold) {
      setReplyFold(fold, fold.getAttribute('aria-expanded') !== 'true');
      return;
    }
    // 虎扑楼层底部的「N 条评论」：第一次点去拉，之后只是收起/展开
    const cmt = event.target.closest('.reply-comments');
    if (cmt) {
      openComments(cmt);
      return;
    }
    const jump = event.target.closest('.reply-to');
    if (jump) {
      jumpToFloor(jump.dataset.floor);
      return;
    }
    const more = event.target.closest('.detail-more');
    if (more) {
      if (adapter && adapter.id === 'zhihu') go(more.dataset.url, 'topic');
      else loadMoreFloors(more);
      return;
    }
    if (event.target.closest('.detail-back')) {
      goBack();
      return;
    }
    // 「登录后可看更多回答」：知乎未登录只给 3 条，直接在原地给登录入口
    const loginHint = event.target.closest('.reply-login-hint');
    if (loginHint && adapter) {
      window.forumApi.login(adapter.id);
      return;
    }
    // 图片优先于链接：不少站把配图包在 <a> 里，点图想看的还是图
    const image = event.target.closest('img');
    if (image && (image.closest('.article') || image.closest('.reply-content'))) {
      openLightbox(image);
      return;
    }
    if (anchor && anchor.href) window.forumApi.openExternal(anchor.href);
  });

  ui.lightbox.addEventListener('click', closeLightbox);
  ui.lightboxClose.addEventListener('click', (event) => {
    event.stopPropagation();
    closeLightbox();
  });
  // 图挂了就别留一块黑底：直接退回正文
  ui.lightboxImg.addEventListener('error', closeLightbox);

  ui.list.addEventListener('error', hideBrokenImages, true);
  ui.detail.addEventListener('error', hideBrokenImages, true);

  // 键盘：单手操作，办公场景比鼠标顺手
  document.addEventListener('keydown', (event) => {
    // 大图打开时只认 Esc：其余快捷键先别动，免得关图的同时把页面也翻了
    if (!ui.lightbox.classList.contains('hidden')) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      }
      return;
    }

    // 添加论坛弹窗打开时：Esc 关闭，其余快捷键都不响应（输入框里打字更不能触发翻页）
    if (!ui.addModal.classList.contains('hidden')) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAddModal();
      }
      return;
    }

    // 设置弹窗同理
    if (!ui.settingsModal.classList.contains('hidden')) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSettingsModal();
      }
      return;
    }

    // 板块管理弹窗同理
    if (!ui.tabsModal.classList.contains('hidden')) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeTabsModal();
      }
      return;
    }

    // Ctrl/⌘ + K：任何位置都能呼出论坛切换面板
    if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
      event.preventDefault();
      toggleForumPanel();
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = event.target && event.target.tagName;
    if (tag && /^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;

    const key = event.key;

    if (key === 'Escape') {
      if (!ui.bmPanel.classList.contains('hidden')) {
        closeBookmarks();
        ui.bmBtn.focus();
        return;
      }
      if (!ui.histPanel.classList.contains('hidden')) {
        closeHistoryPanel();
        ui.histBtn.focus();
        return;
      }
      if (!ui.forumPanel.classList.contains('hidden')) return closeForumPanel();
      if (!ui.themePanel.classList.contains('hidden')) return closeThemePanel();
      if (!ui.accountMenu.classList.contains('hidden')) return closeAccountMenu();
      // 正开着列表过滤：先清关键词（空的时候收起输入框），再退一层
      if (searchOpen && !ui.searchBox.classList.contains('hidden')) {
        if (listQuery) {
          ui.searchInput.value = '';
          applySearch();
          ui.searchInput.focus();
        } else {
          closeSearch(false);
          ui.searchBtn.focus();
        }
        return;
      }
      if (historyIndex > 0) return goBack();
      // 已经翻到列表第一页：再退一步就是大厅
      if (!inHall) return openHall();
      return;
    }

    // h 呼出观看历史（大厅里也能用：从这里直接回到上次读的那篇）。
    // 放在“弹层只认 Esc/T”之前，面板开着时再按一次 h 才能收起来。
    if (key === 'h' || key === 'H') return toggleHistoryPanel();
    // b 呼出收藏夹；收藏本身是 s（star），和浏览器的收藏夹肌肉记忆一致
    if (key === 'b' || key === 'B') return toggleBookmarks();

    // 弹出层打开时只认 Esc / T，避免把界面对话框里的按键误当成列表操作
    if (
      !ui.themePanel.classList.contains('hidden') ||
      !ui.accountMenu.classList.contains('hidden') ||
      !ui.forumPanel.classList.contains('hidden') ||
      !ui.bmPanel.classList.contains('hidden') ||
      !ui.histPanel.classList.contains('hidden')
    ) {
      if (key !== 't' && key !== 'T') return;
    }

    // / 呼出标题过滤（列表页才有意义）
    if (key === '/') {
      if (current && current.kind === 'list' && !inHall) {
        event.preventDefault();
        openSearch();
      }
      return;
    }

    if (key === 't' || key === 'T') return toggleThemePanel();
    // s：收藏 / 取消收藏当前这篇（只在帖子页有意义，列表页按了不动）
    if (key === 's' || key === 'S') {
      toggleCurrentBookmark();
      return;
    }
    if (key === 'r' || key === 'R') {
      // 和顶栏刷新按钮同一语义：绕过主进程缓存去拿最新的
      if (current) go(current.url, current.kind, { push: false, restore: ui.view.scrollTop, fresh: true });
      return;
    }
    if (key === 'g' || key === 'G') {
      ui.view.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // 返回：Q（贴近左手单手操作），Backspace 作为习惯兜底
    if (key === 'q' || key === 'Q' || key === 'Backspace') {
      if (historyIndex > 0) {
        event.preventDefault();
        goBack();
      }
      return;
    }

    // 大厅里也用 J/K 走：选论坛这一步不该逼用户回到鼠标
    if (inHall) {
      if (key === 'j' || key === 'ArrowDown') {
        event.preventDefault();
        moveHallFocus(1);
        return;
      }
      if (key === 'k' || key === 'ArrowUp') {
        event.preventDefault();
        moveHallFocus(-1);
        return;
      }
      if (key === 'Enter' || key === 'o' || key === 'O') {
        const card = ui.hall.querySelector('.forum-card.focused');
        // 还没用 J/K 选过任何卡片时，回车直接进「最近」那个论坛——
        // 启动默认停在大厅，这样老用户仍然是“开软件 + 回车”两步到手。
        const target = card ? card.dataset.forumId : lastForumId;
        if (target && adapters.some((item) => item.id === target)) {
          event.preventDefault();
          selectForum(target);
        }
      }
      return;
    }

    if (current && current.kind === 'list') {
      if (key === 'j' || key === 'ArrowDown') {
        event.preventDefault();
        moveFocus(1);
        return;
      }
      if (key === 'k' || key === 'ArrowUp') {
        event.preventDefault();
        moveFocus(-1);
        return;
      }
      const focused = ui.list.querySelector('.pin-fold.focused, .row.focused, .more.focused');
      if ((key === 'Enter' || key === 'o' || key === 'O') && focused) {
        event.preventDefault();
        openFocused(focused);
      }
    }
  });
}

// 自动更新：主进程查本地更新目录 + GitHub Releases，发现比当前版本高的版本就推过来，
// 顶栏冒出胶囊、大厅主页出现横幅，点一下下载后静默装好并自动重启。
async function installPendingUpdate() {
  const info = pendingUpdate;
  const chip = ui.updateChip;
  if (!info || !info.hasUpdate || updateInstalling) return;
  updateInstalling = true;
  updateError = '';
  if (chip) {
    chip.dataset.busy = '1';
    chip.classList.add('is-busy');
    chip.classList.remove('hidden');
    ui.updateText.textContent = '正在下载…';
  }
  if (inHall) renderHall();
  try {
    const res = await window.forumApi.installUpdate();
    if (res && res.ok === false) throw new Error(res.reason || '安装失败');
    ui.updateText.textContent = '即将重启…';
    const btn = ui.hall.querySelector('.update-banner-btn.primary');
    if (btn) btn.textContent = '即将重启…';
  } catch (err) {
    updateInstalling = false;
    updateError = friendlyError(err);
    if (chip) {
      delete chip.dataset.busy;
      chip.classList.remove('is-busy');
      ui.updateText.textContent = `更新 ${info.latest}`;
      chip.title = `更新失败：${updateError}`;
    }
    if (inHall) renderHall();
  }
}

function showUpdateInfo(info) {
  if (!info || !info.hasUpdate) return;
  if (!pendingUpdate || info.latest !== pendingUpdate.latest) updateError = '';
  pendingUpdate = info;
  ui.updateText.textContent = `更新 ${info.latest}`;
  ui.updateChip.title = `发现新版本 ${info.latest}（当前 ${info.current}），点击安装`;
  ui.updateChip.classList.remove('hidden');
  if (inHall) renderHall();
}

// 手动检查更新：主题面板底部按钮与「设置 → 更新」按钮共用
async function runUpdateCheck(button, statusEl) {
  if (!button || button.disabled || typeof window.forumApi.checkUpdate !== 'function') return;
  const label = button.dataset.checkLabel || button.textContent;
  button.dataset.checkLabel = label;
  button.disabled = true;
  button.textContent = '检查中…';
  if (statusEl) {
    statusEl.textContent = '正在查询更新源…';
    statusEl.className = 'add-status';
  }
  try {
    const info = await window.forumApi.checkUpdate();
    if (info && info.hasUpdate) {
      showUpdateInfo(info);
      button.textContent = `发现 ${info.latest}`;
      if (statusEl) {
        statusEl.textContent = `发现新版本 v${info.latest}，可在大厅顶部横幅或顶栏胶囊里点击更新。`;
        statusEl.className = 'add-status';
      }
    } else {
      button.textContent = '已是最新';
      if (statusEl) {
        statusEl.textContent = `当前已是最新版本${currentVersion ? `（${currentVersion}）` : ''}。`;
        statusEl.className = 'add-status';
      }
    }
  } catch (_) {
    button.textContent = '检查失败';
    if (statusEl) {
      statusEl.textContent = '检查失败：暂时连不上更新源，请稍后再试。';
      statusEl.className = 'add-status err';
    }
  }
  setTimeout(() => {
    button.textContent = button.dataset.checkLabel || label;
    button.disabled = false;
  }, 2400);
}

function setupUpdater() {
  const chip = ui.updateChip;
  if (!chip || !window.forumApi || typeof window.forumApi.checkUpdate !== 'function') return;

  chip.addEventListener('click', installPendingUpdate);

  window.forumApi.onUpdateFound(showUpdateInfo);
  window.forumApi.checkUpdate().then(showUpdateInfo).catch(() => {});

  // 下载进度：把顶栏胶囊和大厅横幅按钮的文案一起更新
  if (typeof window.forumApi.onUpdateProgress === 'function') {
    window.forumApi.onUpdateProgress((progress) => {
      if (!progress) return;
      const pct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
      const label = pct ? `下载中 ${pct}%` : '正在下载…';
      if (chip.dataset.busy === '1') ui.updateText.textContent = label;
      const btn = ui.hall.querySelector('.update-banner-btn.primary');
      if (btn) btn.textContent = label;
    });
  }

  // 主题浮层底部：当前版本 + 手动检查
  if (ui.appVersion && typeof window.forumApi.version === 'function') {
    window.forumApi
      .version()
      .then((ver) => {
        if (!ver) return;
        // 开发模式下 Electron 的 app.getVersion() 偶尔带尾部 \0，顺手清掉
        currentVersion = String(ver).replace(/\u0000+/g, '').trim();
        if (!currentVersion) return;
        ui.appVersion.textContent = `版本 ${currentVersion}`;
        if (ui.settingsModal && !ui.settingsModal.classList.contains('hidden')) applySettingsUI();
      })
      .catch(() => {});
  }

  if (ui.checkUpdateBtn) {
    ui.checkUpdateBtn.addEventListener('click', () => runUpdateCheck(ui.checkUpdateBtn, null));
  }
}

// 主进程在后台补齐/刷新自定义论坛图标后，就地更新内存数据与界面
function setupAdapterUpdates() {
  if (!window.forumApi || typeof window.forumApi.onAdapterUpdated !== 'function') return;
  window.forumApi.onAdapterUpdated((patch) => {
    if (!patch || !patch.id) return;
    const target = adapters.find((item) => item.id === patch.id);
    if (!target) return;
    if (typeof patch.logo === 'string') target.logo = patch.logo;
    if (typeof patch.color === 'string' && patch.color) target.color = patch.color;
    if (inHall) renderHall();
    if (!ui.forumPanel.classList.contains('hidden')) renderPanelList(ui.fpInput.value || '');
    if (ui.settingsModal && !ui.settingsModal.classList.contains('hidden')) renderSettingsCustomList();
  });
}

async function init() {
  // 一体式标题栏（Windows titleBarOverlay）：给窗口控制键让出右上角
  if (window.forumApi && window.forumApi.integratedChrome) {
    document.documentElement.classList.add('native-chrome');
  }
  buildThemeGrid();
  applyTheme(localStorage.getItem(THEME_KEY) || 'apple', false);
  bindEvents();
  setupUpdater();
  setupAdapterUpdates();

  window.forumApi.onAuthChanged((payload) => {
    // 大厅没有“当前论坛”，但卡片上的登录状态要跟着变
    if (inHall) {
      const entry = adapters.find((item) => item.id === payload.id);
      if (entry) {
        entry.loggedIn = payload.loggedIn;
        if (Array.isArray(payload.tabs)) entry.tabs = payload.tabs;
        if (payload.homeUrl) entry.homeUrl = payload.homeUrl;
        renderHall();
      }
      return;
    }
    if (!adapter || payload.id !== adapter.id) return;
    loggedIn = payload.loggedIn;
    adapter.loggedIn = payload.loggedIn;
    // 登录后主进程会把标签换成「我的关注 / 收藏版面」，首页也跟着变。
    // 首页变了就跳过去，否则条变了、内容还是旧板块，看着像没生效。
    const previousHome = adapter.homeUrl;
    if (Array.isArray(payload.tabs)) adapter.tabs = payload.tabs;
    if (payload.homeUrl) adapter.homeUrl = payload.homeUrl;
    renderTabs();
    refreshAccount();

    if (adapter.homeRequiresAuth && !loggedIn) {
      current = null;
      show('list');
      ui.list.innerHTML = '<div class="state">请先登录 NGA，再查看你收藏的版面</div>';
      return;
    }
    // 登录成功后如果正卡在权限提示页，自动重新加载当前板块
    const stuck = !ui.error.classList.contains('hidden');
    // 标签换成关注列表后，第一项就是新的首页。只在还停在起始页时跳过去，
    // 避免用户已经翻了几页又被拉回顶部。
    const atStart = historyStack.length <= 1 && !(current && current.kind === 'topic');
    if (loggedIn && payload.homeUrl && payload.homeUrl !== previousHome && (atStart || stuck)) {
      go(payload.homeUrl, 'list', { push: false });
      return;
    }
    if (loggedIn && current && stuck) {
      go(current.url, current.kind, { push: false });
    }
  });

  adapters = await window.forumApi.list();
  await refreshSettings();
  // 大厅顺序按用户自己拖出来的次序恢复（没排过就是适配器默认顺序）
  applySavedOrder();

  // 每次启动都先停在大厅：进哪个论坛是第一步选择，不能替用户决定。
  // （之前会直接进上次的论坛，一旦那个论坛的会话过期，一开机就是权限页。）
  // lastForumId 仍然记着，只用于大厅卡片上的「最近」标记和回车快速进入。
  lastForumId = localStorage.getItem('forum-client:last-forum') || '';
  openHall();
}

init();
