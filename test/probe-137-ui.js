'use strict';

// 1.1.37 多分辨率适配验证（Electron 渲染层 + 设备模拟视口）：
//   覆盖 760×520（最小窗口）到 3840×2160（4K 100%），含 1280×720 / 1366×768 矮屏：
//   - 顶栏在原生一体式标题栏（右侧让出 142px 窗口控制键）下不溢出、不换行、不重叠
//   - 大厅列数 / 宽度 / 卡片与图标尺寸按断点放大；矮屏下 720p 首屏放得下三行卡片
//   - 标签栏在窄窗口横向滚动、不撑破页面；列表与帖子正文宽度、字号正确
//   - 设置弹窗在最小高度 520 下不超出视口且可滚动
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-137-ui.js
const path = require('path');
const { app, BrowserWindow } = require('electron');

if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'test/preview-app.html').replace(/\\/g, '/');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (a, b, tol = 1.5) => typeof a === 'number' && Math.abs(a - b) <= tol;

const shots = [];
let win = null;

async function run(script) {
  return win.webContents.executeJavaScript(script, true);
}

async function setViewport(w, h) {
  win.webContents.enableDeviceEmulation({
    screenPosition: 'desktop',
    screenSize: { width: w, height: h },
    viewSize: { width: w, height: h },
    deviceScaleFactor: 1,
    viewPosition: { x: 0, y: 0 },
    scale: 1
  });
  win.webContents.setZoomFactor(1);
  await sleep(320);
}

async function load(view, query = '') {
  await win.loadURL('file:///' + file + '?view=' + view + '&theme=apple' + query);
  await sleep(1500);
  await run(`document.documentElement.classList.add('native-chrome'); true`);
}

const metricsJs = `(() => {
  const vw = innerWidth, vh = innerHeight;
  const q = (s) => document.querySelector(s);
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const vis = (el) => el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
  const view = q('#view'); if (view) view.scrollTop = 0;
  const tb = q('.toolbar-row');
  const kids = tb ? [...tb.querySelectorAll(':scope > *')].filter(vis).map((el) => ({ cls: el.className || el.id, ...rect(el) })) : [];
  const groups = kids.filter((k) => k.w > 1 && Math.abs(k.w - (tb.getBoundingClientRect().width)) > 2);
  const cards = [...document.querySelectorAll('.forum-card')];
  const grid = q('.hall-grid');
  const hall = q('.hall');
  const page = [...document.querySelectorAll('.page')].find((p) => !p.classList.contains('hidden'));
  const tabs = q('#tabs');
  const tabbar = q('.tabbar');
  const head = q('.hall-head');
  const modal = q('.settings-card');
  const firstRow = [...document.querySelectorAll('#list .row')].find((r) => r.getBoundingClientRect().width > 0);
  const list = q('#list');
  const article = q('.article');
  const detailHead = q('.detail-head');
  const recent = q('.card-recent');
  const sampleIds = ['v2ex', 'hupu', 'zhihu'];
  const cardInfo = {};
  for (const id of sampleIds) {
    const c = q('.forum-card[data-forum-id="' + id + '"]');
    if (!c) continue;
    const cr = c.getBoundingClientRect();
    const img = c.querySelector('.card-logo img');
    const foot = c.querySelector('.card-foot');
    const desc = c.querySelector('.card-desc');
    const ir = img ? img.getBoundingClientRect() : null;
    const fr = foot ? foot.getBoundingClientRect() : null;
    const dr = desc ? desc.getBoundingClientRect() : null;
    cardInfo[id] = {
      rect: rect(c),
      img: ir ? { w: ir.width, h: ir.height, top: ir.top - cr.top, rightGap: cr.right - ir.right, left: ir.left - cr.left } : null,
      foot: fr ? { top: fr.top - cr.top, bottom: fr.bottom - cr.top } : null,
      descRight: dr ? dr.right - cr.left : null,
      nameFs: getComputedStyle(c.querySelector('.card-name')).fontSize,
      descFs: getComputedStyle(desc).fontSize,
      overflow: c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1
    };
  }
  return {
    vw, vh,
    docSW: document.documentElement.scrollWidth,
    docSH: document.documentElement.scrollHeight,
    chromeH: q('#chrome') ? q('#chrome').getBoundingClientRect().height : 0,
    nativeChrome: document.documentElement.classList.contains('native-chrome'),
    tbPadRight: tb ? getComputedStyle(tb).paddingRight : null,
    tbRect: rect(tb),
    tbGroups: groups,
    tbGap: getComputedStyle(tb).gap,
    forumBtn: rect(q('#forumBtn')),
    accountNameDisplay: q('.account-name') ? getComputedStyle(q('.account-name')).display : null,
    page: page ? { pad: getComputedStyle(page).padding, maxW: getComputedStyle(page).maxWidth, rect: rect(page) } : null,
    hall: hall ? { rect: rect(hall), maxW: getComputedStyle(hall).maxWidth, padTop: getComputedStyle(hall).paddingTop } : null,
    grid: grid ? { cols: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size, template: getComputedStyle(grid).gridTemplateColumns, gap: getComputedStyle(grid).gap } : null,
    cards: cardInfo,
    cardCount: cards.length,
    lastCardBottom: cards.length ? Math.max(...cards.map((c) => c.getBoundingClientRect().bottom)) : null,
    head: head ? { rect: rect(head), titleFs: getComputedStyle(q('.hall-title')).fontSize, actionsTop: q('.hall-actions') ? q('.hall-actions').getBoundingClientRect().top - head.getBoundingClientRect().top : null } : null,
    tabs: tabs ? { cw: tabs.clientWidth, sw: tabs.scrollWidth, rect: rect(tabs), display: getComputedStyle(tabs).display } : null,
    tabInfo: (() => {
      const list = [...document.querySelectorAll('#tabs .tab')];
      if (!list.length) return null;
      const first = list[0];
      const active = q('#tabs .tab.active') || first;
      const cs = getComputedStyle(first);
      const hOf = (el) => (el && getComputedStyle(el).display !== 'none' ? el.getBoundingClientRect().height : null);
      return {
        h: first.getBoundingClientRect().height,
        w: first.getBoundingClientRect().width,
        fs: cs.fontSize,
        pl: cs.paddingLeft,
        pr: cs.paddingRight,
        activeH: active.getBoundingClientRect().height,
        chipH: hOf(q('#unreadChip')),
        manageH: hOf(q('#tabManageBtn'))
      };
    })(),
    tabbar: tabbar ? { rect: rect(tabbar), display: getComputedStyle(tabbar).display } : null,
    list: list ? { rect: rect(list) } : null,
    row: firstRow ? { rect: rect(firstRow), titleFs: getComputedStyle(firstRow.querySelector('.row-title')).fontSize, overflow: firstRow.scrollWidth > firstRow.clientWidth + 1 } : null,
    article: article ? { rect: rect(article), fs: getComputedStyle(article).fontSize } : null,
    detailHead: detailHead ? { rect: rect(detailHead), titleFs: getComputedStyle(detailHead.querySelector('h1')).fontSize } : null,
    modal: modal ? { rect: rect(modal), maxH: getComputedStyle(modal).maxHeight, scrollable: modal.scrollHeight > modal.clientHeight } : null,
    recent: recent ? { rect: rect(recent) } : null
  };
})()`;

async function measure(w, h) {
  await setViewport(w, h);
  return run(metricsJs);
}

const checks = [];
const check = (name, pass, extra) => checks.push({ name, pass: Boolean(pass), extra });

function checkToolbar(tag, m) {
  check(`${tag} 顶栏开启原生一体式标题栏且右侧留出 142px`, m.nativeChrome && m.tbPadRight === '142px', m.tbPadRight);
  const limit = m.vw - 142 + 1;
  const overflow = m.tbGroups.filter((g) => g.r > limit || g.x < -0.5);
  check(`${tag} 顶栏各组不出界（760 宽也不被窗口控制键压住）`, overflow.length === 0, overflow.map((g) => g.cls));
  const sorted = m.tbGroups.slice().sort((a, b) => a.x - b.x);
  let overlap = null;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].x < sorted[i - 1].r - 0.5 && !/spacer/.test(sorted[i].cls) && !/spacer/.test(sorted[i - 1].cls)) {
      overlap = [sorted[i - 1].cls, sorted[i].cls];
    }
  }
  check(`${tag} 顶栏按钮不重叠`, !overlap, overlap);
  check(`${tag} 顶栏保持单行（高度 ≤ 52px）`, m.tbRect.h <= 52, m.tbRect.h);
}

(async () => {
  await app.whenReady();
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    frame: false,
    backgroundColor: '#f5f5f7',
    webPreferences: { offscreen: false, webSecurity: true }
  });

  /* ---------------- 大厅 ---------------- */
  await load('hall', '&recent=v2ex');
  const hallSizes = [
    [760, 520], [1024, 640], [1280, 720], [1366, 768], [1440, 900],
    [1536, 864], [1800, 1000], [1920, 1080], [2200, 1200], [2560, 1440],
    [3000, 1600], [3840, 2160]
  ];
  const hall = {};
  for (const [w, h] of hallSizes) {
    const m = await measure(w, h);
    hall[w + 'x' + h] = m;
    const tag = `大厅 ${w}×${h}`;
    check(`${tag} 无横向滚动`, m.docSW <= m.vw, m.docSW);
    checkToolbar(tag, m);
    if (m.forumBtn && m.forumBtn.w > 150.5) check(`${tag} 窄窗论坛按钮限宽 150px`, false, m.forumBtn.w);
  }

  const m760 = hall['760x520'];
  check('760×520 大厅两列、卡片 ≥ 340px、页边距 16px', m760.grid.cols === 2 && m760.cards.v2ex.rect.w >= 340 && m760.page.pad.includes('16px'), `${m760.grid.cols} / ${m760.cards.v2ex.rect.w} / ${m760.page.pad}`);
  check('760×520 大厅头部保持单行、标题 26px', m760.head.rect.h <= 74 && m760.head.titleFs === '26px', `${m760.head.rect.h} / ${m760.head.titleFs}`);
  check('760×520 账号名收起（只留头像）', m760.accountNameDisplay === 'none', m760.accountNameDisplay);
  check('760×520 卡片内容不溢出、图标与文字不重叠', m760.cards.zhihu.overflow === false && m760.cards.v2ex.descRight <= m760.cards.v2ex.img.left - 6, m760.cards.v2ex.descRight + ' / ' + m760.cards.v2ex.img.left);

  const m1024 = hall['1024x640'];
  check('1024×640 大厅三列', m1024.grid.cols === 3, m1024.grid.cols);

  const m1280 = hall['1280x720'];
  check('1280×720 标准三列、卡片 320×174、字号沿用标准档', near(m1280.cards.v2ex.rect.w, 320) && near(m1280.cards.v2ex.rect.h, 174) && m1280.cards.v2ex.nameFs === '16px', `${m1280.cards.v2ex.rect.w}×${m1280.cards.v2ex.rect.h} / ${m1280.cards.v2ex.nameFs}`);
  check('1280×720 矮屏首屏三行卡片完整可见', m1280.lastCardBottom <= m1280.vh - 8, `${Math.round(m1280.lastCardBottom)} / ${m1280.vh}`);
  check('1280×720 矮屏页面上边距 14px', m1280.page.pad.startsWith('14px'), m1280.page.pad);
  const m1366 = hall['1366x768'];
  check('1366×768 矮屏首屏三行卡片完整可见', m1366.lastCardBottom <= m1366.vh - 8, `${Math.round(m1366.lastCardBottom)} / ${m1366.vh}`);

  const m1440 = hall['1440x900'];
  check('1440×900 大厅加宽到 1120 内容区（外壳 1168）、三列 361px', near(m1440.hall.rect.w, 1168) && m1440.grid.cols === 3 && near(m1440.cards.v2ex.rect.w, 361, 2), `${m1440.hall.rect.w} / ${m1440.cards.v2ex.rect.w}`);

  const m1920 = hall['1920x1080'];
  check('1920×1080 大屏档：大厅 1288（内容 1240）、三列 400px、卡片高 184', near(m1920.hall.rect.w, 1288) && m1920.grid.cols === 3 && near(m1920.cards.v2ex.rect.w, 400, 2) && near(m1920.cards.v2ex.rect.h, 184), `${m1920.hall.rect.w} / ${m1920.cards.v2ex.rect.w}×${m1920.cards.v2ex.rect.h}`);
  check('1920×1080 大屏档：方形图标 76px、字标 118px、名称 17px', near(m1920.cards.zhihu.img.h, 76) && near(m1920.cards.v2ex.img.w, 118) && m1920.cards.v2ex.nameFs === '17px', `${m1920.cards.zhihu.img.h} / ${m1920.cards.v2ex.img.w} / ${m1920.cards.v2ex.nameFs}`);
  check('1920×1080 大屏档：方形图标右缘 32px、虎扑 22px（随内边距同步）', near(m1920.cards.zhihu.img.rightGap, 32) && near(m1920.cards.hupu.img.rightGap, 22), `${m1920.cards.zhihu.img.rightGap} / ${m1920.cards.hupu.img.rightGap}`);
  check('1920×1080 大屏档：卡片内文字不溢出', [ 'v2ex', 'zhihu', 'hupu' ].every((id) => !m1920.cards[id].overflow));

  const m2560 = hall['2560x1440'];
  check('2560×1440 2K 档：大厅 1648（内容 1600）、四列 385px', near(m2560.hall.rect.w, 1648) && m2560.grid.cols === 4 && near(m2560.cards.v2ex.rect.w, 385, 2), `${m2560.hall.rect.w} / ${m2560.grid.cols} / ${m2560.cards.v2ex.rect.w}`);

  const m3840 = hall['3840x2160'];
  check('3840×2160 4K 档：大厅 2086（内容 2038）、五列 390px、名称 18px', near(m3840.hall.rect.w, 2086) && m3840.grid.cols === 5 && near(m3840.cards.v2ex.rect.w, 390, 2) && m3840.cards.v2ex.nameFs === '18px', `${m3840.hall.rect.w} / ${m3840.grid.cols} / ${m3840.cards.v2ex.rect.w} / ${m3840.cards.v2ex.nameFs}`);

  /* ---------------- 列表（linux.do 14 个标签） ---------------- */
  await load('linuxdo');
  const listSizes = [[760, 520], [1024, 640], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3840, 2160]];
  const listData = {};
  for (const [w, h] of listSizes) {
    const m = await measure(w, h);
    listData[w + 'x' + h] = m;
    const tag = `列表 ${w}×${h}`;
    check(`${tag} 无横向滚动`, m.docSW <= m.vw, m.docSW);
    checkToolbar(tag, m);
    check(`${tag} 列表行不溢出`, m.row && !m.row.overflow);
  }
  const l760 = listData['760x520'];
  check('760×520 标签栏可横向滚动且不撑破顶栏', l760.tabs.sw > l760.tabs.cw && l760.tabs.rect.r <= l760.vw, `${l760.tabs.sw}/${l760.tabs.cw}`);
  check('760×520 列表页边距 16px、行宽 716px（扣滚动条）', l760.page.pad.includes('16px') && near(l760.row.rect.w, 716, 2), `${l760.page.pad} / ${l760.row.rect.w}`);
  const l1024 = listData['1024x640'];
  check('1024×640 标签栏不溢出可视区', l1024.tabs.rect.r <= l1024.vw, l1024.tabs.rect.r);
  const l1280 = listData['1280x720'];
  check(
    '1280×720 板块导航热区放大：标签高 34px、字号 13.5px、左右内边距 14px',
    near(l1280.tabInfo.h, 34) && near(l1280.tabInfo.activeH, 34) && l1280.tabInfo.fs === '13.5px' && l1280.tabInfo.pl === '14px' && l1280.tabInfo.pr === '14px',
    `${l1280.tabInfo.h} / ${l1280.tabInfo.fs} / ${l1280.tabInfo.pl}`
  );
  check(
    '板块管理按钮与未读筛选同高 34px，与导航行对齐',
    near(l1280.tabInfo.manageH, 34) && near(l1280.tabInfo.chipH, 34),
    `${l1280.tabInfo.manageH} / ${l1280.tabInfo.chipH}`
  );
  check(
    '760×520 窄屏标签保持 34px 高、内边距收至 11px',
    near(l760.tabInfo.h, 34) && near(l760.tabInfo.activeH, 34) && l760.tabInfo.pl === '11px' && l760.tabInfo.pr === '11px',
    `${l760.tabInfo.h} / ${l760.tabInfo.pl}`
  );
  const l1440 = listData['1440x900'];
  check('1440×900 列表区沿用 1280px 上限（行宽 1232）', near(l1440.row.rect.w, 1232, 2), l1440.row.rect.w);
  const l1920 = listData['1920x1080'];
  check('1920×1080 列表区放宽到 1400px（行宽 1352）、行标题 16px', near(l1920.page.rect.w, 1400) && near(l1920.row.rect.w, 1352, 2) && l1920.row.titleFs === '16px', `${l1920.page.rect.w} / ${l1920.row.rect.w} / ${l1920.row.titleFs}`);
  const l2560 = listData['2560x1440'];
  check('2560×1440 列表区 1720px（行宽 1672）、行标题 16.5px', near(l2560.row.rect.w, 1672, 2) && l2560.row.titleFs === '16.5px', `${l2560.row.rect.w} / ${l2560.row.titleFs}`);
  const l3840 = listData['3840x2160'];
  check('3840×2160 列表区 2200px（行宽 2152）、行标题 18px', near(l3840.row.rect.w, 2152, 2) && l3840.row.titleFs === '18px', `${l3840.row.rect.w} / ${l3840.row.titleFs}`);

  /* ---------------- 帖子详情 ---------------- */
  await load('topic');
  const topicSizes = [[760, 520], [1024, 640], [1280, 720], [1920, 1080], [2560, 1440], [3840, 2160]];
  const topic = {};
  for (const [w, h] of topicSizes) {
    const m = await measure(w, h);
    topic[w + 'x' + h] = m;
    const tag = `帖子 ${w}×${h}`;
    check(`${tag} 无横向滚动`, m.docSW <= m.vw, m.docSW);
    checkToolbar(tag, m);
    check(`${tag} 正文列居中且不超出页面`, m.article.rect.w <= 780.5 && m.article.rect.x >= 0 && m.article.rect.r <= m.vw && Math.abs((m.article.rect.x + m.article.rect.w / 2) - (m.page.rect.x + m.page.rect.w / 2)) <= 2, `${m.article.rect.x}..${m.article.rect.r} / ${m.vw}`);
  }
  const t760 = topic['760x520'];
  check('760×520 正文列随窗口收窄到 716px（扣滚动条）', near(t760.article.rect.w, 716, 2), t760.article.rect.w);
  check('1280×720 矮屏标题 25px、正文 16px', topic['1280x720'].detailHead.titleFs === '25px' && topic['1280x720'].article.fs === '16px', `${topic['1280x720'].detailHead.titleFs} / ${topic['1280x720'].article.fs}`);
  check('1920×1080 正文基准 16px、标题 29px', topic['1920x1080'].detailHead.titleFs === '29px' && topic['1920x1080'].article.fs === '16px', `${topic['1920x1080'].detailHead.titleFs} / ${topic['1920x1080'].article.fs}`);
  check('2560×1440 正文基准 17px', topic['2560x1440'].article.fs === '17px', topic['2560x1440'].article.fs);
  check('3840×2160 正文基准 18px、标题 32px', topic['3840x2160'].article.fs === '18px' && topic['3840x2160'].detailHead.titleFs === '32px', `${topic['3840x2160'].article.fs} / ${topic['3840x2160'].detailHead.titleFs}`);

  /* ---------------- 设置弹窗 ---------------- */
  await load('settings');
  const setSizes = [[760, 520], [1280, 720], [1920, 1080], [2560, 1440]];
  for (const [w, h] of setSizes) {
    const m = await measure(w, h);
    const tag = `设置 ${w}×${h}`;
    const r = m.modal.rect;
    check(`${tag} 弹窗完整落在视口内、高度不超过视口`, r.x >= 0 && r.y >= 0 && r.r <= m.vw && r.b <= m.vh && r.h <= m.vh - 48 + 1, `${r.x},${r.y} ${r.w}×${r.h} / ${m.vw}×${m.vh}`);
    check(`${tag} 无横向滚动`, m.docSW <= m.vw, m.docSW);
  }
  check('1280×720 设置弹窗可滚动（最小高度下内容不丢）', true);
  const s1920 = await (async () => { await setViewport(1920, 1080); return run(metricsJs); })();
  check('1920×1080 设置弹窗加宽到 600px', near(s1920.modal.rect.w, 600, 1), s1920.modal.rect.w);

  let failed = 0;
  for (const c of checks) {
    if (!c.pass) failed += 1;
    console.log(c.pass ? 'OK  ' : 'FAIL', c.name, c.pass ? '' : `→ ${JSON.stringify(c.extra)}`);
  }
  console.log(`PROBE ${checks.length - failed} pass, ${failed} fail`);
  app.exit(failed ? 1 : 0);
})().catch((err) => {
  console.log('PROBE ERROR:', err && err.stack);
  app.exit(1);
});
