'use strict';

// 用隐藏的 Chromium 窗口渲染那些必须用真实浏览器才能访问的论坛。
// NGA 会对纯 HTTP 请求返回 403（JS 挑战），详情页还有广告跳转页，
// 因此这里用独立分区的浏览器窗口加载、过广告、等待正文、再取 DOM。
const { BrowserWindow } = require('electron');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 详情页正文就绪的判断（NGA 广告页的标题是“欢迎访问NGA玩家社区”）。
function contentReadyJS() {
  return `(() => {
    const hasContent = Boolean(document.querySelector('#postcontent0, #postlist, tr.topicrow'));
    const welcome = /欢迎访问/.test(document.title);
    if (!hasContent && typeof getJump === 'function') { try { getJump(); } catch (_) {} }
    return hasContent && !welcome;
  })()`;
}

// options:
//   readyJS         判断“渲染完成”的表达式（默认用 NGA 的正文规则）
//   timeout         等待上限，默认 20s
//   tolerateTimeout 超时也返回当前 DOM（用于结构宽松、可以接受空结果的场景，如取导航）
//   scrollPasses    就绪后往下滚几次（知乎这类站点，登录后滚到底会继续加载回答）
//   scrollWait      每次滚动之后等多久，默认 800ms
//   expandText      先点开这些按钮再取 DOM（「显示全部」「阅读全文」），
//                   长正文默认是折起的，不点开只剩半句话
async function renderPage(adapter, url, options = {}) {
  const opts = typeof options === 'string' ? {} : options;
  const readyJS = opts.readyJS || contentReadyJS();
  const timeout = opts.timeout || 20000;
  const scrollPasses = Math.max(0, Number(opts.scrollPasses) || 0);
  const scrollWait = Number(opts.scrollWait) || 800;
  const expandText = Array.isArray(opts.expandText) ? opts.expandText.filter(Boolean) : [];

  const win = new BrowserWindow({
    show: false,
    width: 1024,
    height: 768,
    webPreferences: {
      partition: adapter.partition || `persist:forum-${adapter.id}`,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  try {
    // 用站点自己的 UA，避免被 WAF 判定为客户端。
    win.webContents.setUserAgent(adapter.userAgent || UA);
    await win.loadURL(url, { userAgent: adapter.userAgent || UA });

    const deadline = Date.now() + timeout;
    let ready = false;
    while (Date.now() < deadline) {
      try {
        ready = await win.webContents.executeJavaScript(readyJS);
      } catch (_) {
        ready = false;
      }
      if (ready) break;
      await wait(700);
    }

    if (!ready && !opts.tolerateTimeout) throw new Error('页面加载超时或被站点拦截');

    // 正文多为异步填充，稳定后再取 DOM。
    await wait(ready ? 600 : 200);

    // 折起的正文先点开：知乎的长问题描述 / 长回答都藏在「显示全部」「阅读全文」后面，
    // 按钮文字前面带有零宽字符，比对前必须去掉，否则一个都点不中。
    if (expandText.length) {
      try {
        await win.webContents.executeJavaScript(`(() => {
          const tokens = ${JSON.stringify(expandText.map(String))};
          const clean = (text) => String(text || '').replace(/[\\u200b-\\u200d\\ufeff]/g, '').trim();
          let clicked = 0;
          for (const el of document.querySelectorAll('button, a, [role="button"]')) {
            const text = clean(el.innerText);
            if (text && tokens.includes(text)) {
              el.click();
              clicked++;
            }
          }
          return clicked;
        })()`);
      } catch (_) {
        // 点不开就按折起状态取，正文短一点但不影响阅读
      }
      await wait(opts.expandWait || 900);
    }

    // 边滚边等：懒加载的正文、图片、以及「滚到底才继续拉」的回答列表都靠这一步。
    // 滚完回到顶部，后面取整个 DOM，位置不影响结果。
    for (let pass = 0; pass < scrollPasses; pass++) {
      try {
        await win.webContents.executeJavaScript(
          `window.scrollTo(0, document.documentElement.scrollHeight); 'ok'`
        );
      } catch (_) {
        break;
      }
      await wait(scrollWait);
    }
    if (scrollPasses) {
      try {
        await win.webContents.executeJavaScript(`window.scrollTo(0, 0); 'ok'`);
      } catch (_) {
        // 页面已销毁就跳过
      }
    }

    return await win.webContents.executeJavaScript('document.documentElement.outerHTML');
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

module.exports = { renderPage };
