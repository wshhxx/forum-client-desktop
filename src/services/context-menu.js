'use strict';

// 右键菜单的内容。
// 单独成文件是为了能脱离 Electron 单测：这里只产出「菜单模板」这种纯数据，
// 剪贴板、外链打开由调用方注入，因此不需要真的弹一个窗口才能验证。
//
// 取舍：菜单项只放此刻真正用得上的东西。
// 输入框里是剪切/复制/粘贴/全选；正文里是复制/复制整篇/全选；
// 点在链接或图片上才多出地址相关的两条，别的时候不出现。
// 右键落在正文空白处时，给一条「复制整篇正文」：
// 拼成「标题 / 链接 / 空行 / 正文」，粘到聊天窗口里可直接引用。
function articleText(article) {
  if (!article) return '';
  const head = [article.title, article.url].filter(Boolean).join('\n');
  return head ? `${head}\n\n${article.text}` : article.text || '';
}

function buildContextMenu(params, options = {}) {
  const copy = typeof options.copy === 'function' ? options.copy : () => {};
  const openExternal = typeof options.openExternal === 'function' ? options.openExternal : () => {};
  const article = options.article || null;
  const selected = String(params.selectionText || '').trim();
  // Electron 在“没点中图片”时给的是 'none' 而不是空串，别拿它当真值用
  const media = params.mediaType && params.mediaType !== 'none' ? params.mediaType : '';
  const items = [];

  if (params.isEditable) {
    items.push(
      { role: 'cut', label: '剪切' },
      { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' },
      { type: 'separator' },
      { role: 'selectAll', label: '全选' }
    );
    return items;
  }

  if (selected) {
    // 选了一段：浏览器原生复制走 role，保留富文本
    items.push({ role: 'copy', label: '复制' });
    items.push({ type: 'separator' });
  }

  if (params.linkURL) {
    items.push({ label: '复制链接地址', click: () => copy(params.linkURL) });
    items.push({ label: '在浏览器中打开链接', click: () => openExternal(params.linkURL) });
    items.push({ type: 'separator' });
  }

  if (media === 'image' && params.srcURL) {
    items.push({ label: '复制图片地址', click: () => copy(params.srcURL) });
    items.push({ label: '在浏览器中打开图片', click: () => openExternal(params.srcURL) });
    items.push({ type: 'separator' });
  }

  // 没有选中、也没点在链接/图片上，才给“整段复制”。
  // 点在某一层回复里就多一条“复制这条回复”——引楼是最常用的复制场景。
  if (!selected && !params.linkURL && !media) {
    if (article && article.reply) {
      items.push({ label: '复制这条回复', click: () => copy(article.reply) });
    }
    if (article && article.text) {
      items.push({ label: '复制整篇正文', click: () => copy(articleText(article)) });
    }
    if (items.length) items.push({ type: 'separator' });
  }

  // 顶栏、标签栏这些地方没有文字可选，也不该弹出只有「全选」的菜单
  if (!selected && !params.linkURL && !media && !article) return [];

  items.push({ role: 'selectAll', label: '全选' });

  // 末尾分隔线要清掉，否则菜单底部会多出一条悬空的横线
  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  return items;
}

module.exports = { buildContextMenu, articleText };
