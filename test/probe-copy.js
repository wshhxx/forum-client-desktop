(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const selectText = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };

  window.selectForum('linuxdo');
  await wait(360);
  const rows = [...document.querySelectorAll('.row')].filter((r) => !r.querySelector('.pin'));
  (rows[0] || document.querySelector('.row')).click();
  await wait(520);
  const detailUrl = current && current.url;

  // A) 详情页：选中正文里的链接（`<a>` 压在选区内）后点击，不该跳浏览器
  const body = document.querySelector('.article');
  const link = document.createElement('a');
  link.href = 'https://example.com/should-not-open';
  link.textContent = '示例链接';
  body.appendChild(link);
  let external = '';
  const original = window.forumApi.openExternal;
  window.forumApi.openExternal = (u) => ((external = u), Promise.resolve());
  selectText(link);
  link.click();
  await wait(120);
  const afterLinkClick = { external, stillTopic: current && current.kind === 'topic', url: current && current.url };

  // B) 列表页：选中标题后点击该行，不该进帖子
  window.goBack();
  await wait(460);
  const listUrl = current && current.url;
  const row = document.querySelector('.row');
  const titleNode = row.querySelector('.row-title') || row;
  selectText(titleNode);
  row.click();
  await wait(700);
  const afterRowClick = { url: current && current.url, kind: current && current.kind, moved: (current && current.url) !== listUrl };

  // C) 回到详情，留一段选中给截图看高亮
  window.go('https://linux.do/t/1200', 'topic');
  await wait(500);
  selectText(document.querySelector('.article p'));

  return {
    detailUrl,
    afterLinkClick,
    listUrl,
    afterRowClick,
    selection: String(window.getSelection()).trim().slice(0, 40),
    userSelect: getComputedStyle(document.querySelector('.article')).userSelect
  };
})();
