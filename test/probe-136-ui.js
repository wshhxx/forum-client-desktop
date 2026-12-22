'use strict';

// 1.1.36 大厅卡片版式验证（真实 Electron 主进程 + 渲染层）：
//   两栏网格（文字列 / 120px 图标列）、卡片统一 174px、图标在文字区垂直居中且上下不动、
//   除虎扑外整体左移 10px（右边缘距卡边 28px）、虎扑保持 18px、无渐隐/遮罩、「最近」在标题行内。
//   env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE FC_SOFT_GL=1 npx electron test/probe-136-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

if (process.env.FC_SOFT_GL) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('no-sandbox');
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-136-ui-'));
process.env.FC_USER_DATA = temp;
// 不访问 GitHub，避免启动自查更新干扰
fs.writeFileSync(path.join(temp, 'update.json'), JSON.stringify({ github: false }));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (win, script) => win.webContents.executeJavaScript(script, true);

(async () => {
  require('../src/main.js');
  await app.whenReady();
  let win = null;
  for (let i = 0; i < 120 && !win; i += 1) {
    win = BrowserWindow.getAllWindows()[0] || null;
    if (!win) await sleep(100);
  }
  if (!win) {
    console.log('PROBE FAIL: 窗口没有创建');
    app.exit(1);
    return;
  }
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => {
      win.webContents.once('did-finish-load', resolve);
      setTimeout(resolve, 8000);
    });
  }
  await sleep(700);

  // 让大厅出现「最近」标记：写入上次访问的论坛后刷新一次
  await run(win, `localStorage.setItem('forum-client:last-forum', 'v2ex'); location.reload(); true`);
  await new Promise((resolve) => {
    win.webContents.once('did-finish-load', resolve);
    setTimeout(resolve, 8000);
  });
  await sleep(700);

  // 鼠标可能恰好停在某张卡上，hover 会把图标放大 1.035 倍（过渡 240ms）；
  // 这里按静止态测版式，注入覆盖样式并等过渡结束后再量，同时记录 hover 归属便于核对。
  await run(
    win,
    `(() => {
      const st = document.createElement('style');
      st.id = 'probe-136-rest';
      st.textContent = '.forum-card:hover > .card-logo, .forum-card:hover > .card-mark { transform: none !important; }';
      document.head.appendChild(st);
      return true;
    })()`
  );
  await sleep(350);

  // 默认内置论坛：大厅里应当有 v2ex / 4d4y / nga / hupu / linuxdo / zhihu
  const data = await run(
    win,
    `(() => {
      const ids = ['v2ex', '4d4y', 'nga', 'hupu', 'linuxdo', 'zhihu'];
      const out = {};
      for (const id of ids) {
        const card = document.querySelector('.forum-card[data-forum-id="' + id + '"]');
        if (!card) { out[id] = null; continue; }
        const cr = card.getBoundingClientRect();
        const img = card.querySelector('.card-logo img');
        const ir = img ? img.getBoundingClientRect() : null;
        const desc = card.querySelector('.card-desc');
        const dr = desc ? desc.getBoundingClientRect() : null;
        const foot = card.querySelector('.card-foot');
        const fr = foot ? foot.getBoundingClientRect() : null;
        const name = card.querySelector('.card-name');
        const cs = getComputedStyle(card);
        const imgCs = img ? getComputedStyle(img) : null;
        out[id] = {
          card: { w: cr.width, h: cr.height },
          hovered: card.matches(':hover'),
          img: ir ? { left: ir.left - cr.left, top: ir.top - cr.top, w: ir.width, h: ir.height, rightGap: cr.right - ir.right } : null,
          descRight: dr ? dr.right - cr.left : null,
          foot: fr ? { w: fr.width, rightGap: cr.right - fr.right, leftGap: fr.left - cr.left } : null,
          display: cs.display,
          cols: cs.gridTemplateColumns,
          after: getComputedStyle(card, '::after').display,
          mask: imgCs ? (imgCs.maskImage || imgCs.webkitMaskImage || 'none') : null,
          logoBg: getComputedStyle(card.querySelector('.card-logo')).backgroundImage,
          nameFlex: name ? getComputedStyle(name).display : null
        };
      }
      const recentHost = document.querySelector('.card-recent');
      const recentInfo = recentHost
        ? {
            parent: recentHost.parentElement.className,
            position: getComputedStyle(recentHost).position,
            inName: Boolean(recentHost.closest('.card-name'))
          }
        : null;
      return { ids: Object.keys(out), out, recentInfo, count: document.querySelectorAll('.forum-card').length };
    })()`
  );

  const near = (a, b, tol = 1.5) => typeof a === 'number' && Math.abs(a - b) <= tol;
  const cards = data.out;
  const allPresent = ['v2ex', '4d4y', 'nga', 'hupu', 'linuxdo', 'zhihu'].every((id) => cards[id]);
  const cardH = allPresent ? cards.v2ex.card.h : 0;

  const checks = {
    '大厅六张内置卡片齐全且为两栏网格': allPresent && cards.v2ex.display === 'grid' &&
      cards.v2ex.cols.trim().split(/\s+/).length === 2,
    '所有卡片高度统一为 174px': allPresent && ['v2ex', '4d4y', 'nga', 'hupu', 'linuxdo', 'zhihu'].every((id) => near(cards[id].card.h, 174)),
    '方形图标（知乎 / linux.do）保持原上下位置（顶边 22px）': allPresent && near(cards.zhihu.img.top, 22) && near(cards.linuxdo.img.top, 22) &&
      near(cards.zhihu.img.h, 72) && near(cards.linuxdo.img.h, 72),
    '虎扑上下不动（顶边 22px、高 72px）且右边缘距卡边 18px': allPresent && near(cards.hupu.img.top, 22) && near(cards.hupu.img.h, 72) &&
      near(cards.hupu.img.rightGap, 18),
    '方形图标整体左移：右边缘距卡边 28px': allPresent && near(cards.zhihu.img.rightGap, 28) && near(cards.linuxdo.img.rightGap, 28),
    '字标（V2EX / 4D4Y / NGA）左移：宽 110px、右边缘距卡边 28px': allPresent &&
      ['v2ex', '4d4y', 'nga'].every((id) => near(cards[id].img.w, 110) && near(cards[id].img.rightGap, 28)),
    '图标不做渐隐 / 遮罩，卡片无 ::after 遮罩层': allPresent &&
      ['v2ex', 'hupu', 'linuxdo', 'zhihu'].every((id) => cards[id].mask === 'none' && cards[id].after === 'none'),
    '图标不压文字：简介右缘与图标左缘留有间距': allPresent && ['v2ex', 'zhihu'].every((id) => cards[id].descRight <= cards[id].img.left - 8),
    '底部信息条通栏（左右各距 18px）': allPresent && near(cards.v2ex.foot.leftGap, 18) && near(cards.v2ex.foot.rightGap, 18),
    '「最近」标签在标题行内、非绝对定位': Boolean(data.recentInfo) && data.recentInfo.inName && data.recentInfo.position === 'static' &&
      /card-name/.test(data.recentInfo.parent)
  };

  let failed = 0;
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) failed += 1;
    console.log(pass ? 'OK  ' : 'FAIL', name);
  }
  console.log(JSON.stringify(data, null, 2));
  console.log(`PROBE ${Object.keys(checks).length - failed} pass, ${failed} fail`);

  try {
    fs.rmSync(temp, { recursive: true, force: true });
  } catch (_) {
    // 忽略
  }
  app.exit(failed ? 1 : 0);
})().catch((error) => {
  console.log('PROBE ERROR:', error && error.stack);
  app.exit(1);
});
