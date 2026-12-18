(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const stored = () => JSON.parse(localStorage.getItem('forum-client:bookmarks') || '[]');
  const star = () => document.querySelector('.detail-star');
  const panelRows = () => document.querySelectorAll('#bmList .hist-row');
  const panelGroups = () => document.querySelectorAll('#bmList .bm-day');

  // 干净起点：别把上次跑留下的收藏带进来
  localStorage.removeItem('forum-client:bookmarks');
  bookshelf = [];
  bmQuery = '';
  document.getElementById('bmInput').value = '';

  // 1) 进站 → 打开帖子：星标应该在，且是未收藏状态
  window.selectForum('linuxdo');
  await wait(340);
  window.go('https://example.com/t/3', 'topic');
  await wait(380);
  const initial = {
    hasStar: Boolean(star()),
    on: star() && star().classList.contains('is-on'),
    count: bookshelf.length
  };

  // 2) 点星标收进去：内存、界面、存储三处都要变
  star().click();
  await wait(60);
  const added = {
    count: bookshelf.length,
    on: star().classList.contains('is-on'),
    pressed: star().getAttribute('aria-pressed'),
    stored: stored().length,
    url: bookshelf[0] && bookshelf[0].url,
    title: (bookshelf[0] && bookshelf[0].title) || '',
    node: (bookshelf[0] && bookshelf[0].node) || '',
    forum: bookshelf[0] && bookshelf[0].forumId
  };

  // 3) 同一个帖子再看一遍：不能多出一条（翻页地址归一）
  window.go('https://example.com/t/3', 'topic');
  await wait(320);
  const revisit = {
    on: star().classList.contains('is-on'),
    count: bookshelf.length,
    stored: stored().length
  };

  // 4) 再点一下取消，然后重新收
  star().click();
  await wait(50);
  const removed = { count: bookshelf.length, on: star().classList.contains('is-on'), stored: stored().length };
  star().click();
  await wait(50);

  // 5) 换一个论坛再收一篇 → 面板里应有两个分组
  window.selectForum('v2ex');
  await wait(320);
  window.go('https://example.com/t/9', 'topic');
  await wait(380);
  star().click();
  await wait(60);
  window.openBookmarks();
  await wait(80);
  const panel = {
    open: !document.getElementById('bmPanel').classList.contains('hidden'),
    rows: panelRows().length,
    groups: [].slice.call(panelGroups()).map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
    total: document.getElementById('bmTotal').textContent,
    clearShown: !document.getElementById('bmClear').classList.contains('hidden')
  };

  // 6) 搜索：按标题里的词过滤
  const input = document.getElementById('bmInput');
  input.value = 'electron';
  input.dispatchEvent(new Event('input'));
  await wait(60);
  const search = {
    rows: panelRows().length,
    titles: [].slice.call(document.querySelectorAll('#bmList .hist-title')).map((n) => n.textContent),
    total: document.getElementById('bmTotal').textContent,
    groups: panelGroups().length
  };
  input.value = '不存在的标题';
  input.dispatchEvent(new Event('input'));
  await wait(60);
  const searchEmpty = {
    rows: panelRows().length,
    empty: (document.querySelector('#bmList .hist-empty') || {}).textContent || ''
  };
  input.value = '';
  input.dispatchEvent(new Event('input'));
  await wait(60);

  // 7) 单条删除（点 ×）
  panelRows()[0].querySelector('.hist-del').click();
  await wait(60);
  const afterRowDelete = { count: bookshelf.length, stored: stored().length, rows: panelRows().length };

  // 8) 键盘 Delete 删一条
  const left = panelRows()[0];
  if (left) {
    left.focus();
    left.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await wait(60);
  }
  const afterKeyDelete = { count: bookshelf.length, stored: stored().length };

  // 9) 清空要点两下：第一下只变红，数据不动
  bookshelf = [
    { url: 'https://example.com/t/11', title: '清空测试 A', forumId: 'v2ex', forumName: 'V2EX', node: '', author: '', time: Date.now() },
    { url: 'https://example.com/t/12', title: '清空测试 B', forumId: 'linuxdo', forumName: 'LINUX DO', node: '', author: '', time: Date.now() - 1000 }
  ];
  window.saveBookmarks();
  window.renderBookmarks();
  await wait(40);
  const clearBtn = document.getElementById('bmClear');
  clearBtn.click();
  await wait(50);
  const firstClear = {
    armed: clearBtn.classList.contains('armed'),
    label: clearBtn.textContent,
    count: bookshelf.length,
    stored: stored().length
  };
  clearBtn.click();
  await wait(50);
  const secondClear = {
    armed: clearBtn.classList.contains('armed'),
    label: clearBtn.textContent,
    count: bookshelf.length,
    stored: stored().length,
    empty: (document.querySelector('#bmList .hist-empty') || {}).textContent || '',
    hidden: clearBtn.classList.contains('hidden')
  };

  // 10) 跨论坛点开一条：切站 + 直达帖子 + 栈底垫列表
  window.closeBookmarks();
  bookshelf = [
    {
      url: 'https://bbs.nga.cn/read.php?tid=998877',
      title: '第一次自己装机，踩了七个坑，记录一下',
      forumId: 'nga',
      forumName: 'NGA',
      node: 'PC 软硬件',
      author: '',
      time: Date.now()
    }
  ];
  window.saveBookmarks();
  window.openBookmarks();
  await wait(60);
  panelRows()[0].click();
  await wait(520);
  const cross = {
    forum: adapter && adapter.id,
    kind: current && current.kind,
    stack: historyStack.map((e) => e.kind),
    starred: star() && star().classList.contains('is-on'),
    panelClosed: document.getElementById('bmPanel').classList.contains('hidden')
  };

  // 11) b 快捷键开关面板（先在帖子页）
  const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  key('b');
  await wait(80);
  const openedByKey = !document.getElementById('bmPanel').classList.contains('hidden');
  key('b');
  await wait(60);
  const closedByKey = document.getElementById('bmPanel').classList.contains('hidden');

  // 12) s 快捷键：取消 / 收藏当前帖
  key('s');
  await wait(60);
  const afterS = { count: bookshelf.length, on: star().classList.contains('is-on') };
  key('s');
  await wait(60);
  const afterS2 = { count: bookshelf.length, on: star().classList.contains('is-on') };

  return {
    initial,
    added,
    revisit,
    removed,
    panel,
    search,
    searchEmpty,
    afterRowDelete,
    afterKeyDelete,
    firstClear,
    secondClear,
    cross,
    openedByKey,
    closedByKey,
    afterS,
    afterS2
  };
})();
