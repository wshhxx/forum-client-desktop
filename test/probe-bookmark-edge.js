(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

  localStorage.removeItem('forum-client:bookmarks');
  bookshelf = [];
  bmQuery = '';

  const merged = {
    hupu: historyKey('https://bbs.hupu.com/62345678-2.html'),
    hupuPageOne: historyKey('https://bbs.hupu.com/62345678.html'),
    ngaPage2: historyKey('https://bbs.nga.cn/read.php?tid=998877&page=2'),
    v2exP2: historyKey('https://global.v2ex.co/t/123456?p=2'),
    linuxFloor: historyKey('https://linux.do/t/abc/1200/4')
  };

  // 1) 列表页按 s：不该有任何反应（收藏只对帖子有意义）
  window.selectForum('linuxdo');
  await wait(360);
  const isList = current && current.kind === 'list';
  key('s');
  await wait(80);
  const onList = { kind: current && current.kind, count: bookshelf.length, starExists: Boolean(document.querySelector('.detail-star')) };

  // 2) 大厅里按 b：面板要能开
  window.openHall();
  await wait(300);
  key('b');
  await wait(90);
  const hallPanel = {
    inHall,
    open: !document.getElementById('bmPanel').classList.contains('hidden')
  };
  key('b');
  await wait(60);

  // 3) 帖子第 2 页（?p=2）仍认得是同一篇：星标保持点亮
  window.selectForum('linuxdo');
  await wait(340);
  window.go('https://example.com/t/3', 'topic');
  await wait(360);
  document.querySelector('.detail-star').click();
  await wait(60);
  window.go('https://example.com/t/3?p=2', 'topic');
  await wait(340);
  const onPage2 = {
    on: document.querySelector('.detail-star').classList.contains('is-on'),
    count: bookshelf.length,
    url: bookshelf[0] && bookshelf[0].url
  };

  // 4) 回列表再进来：星标还是亮的
  window.goBack();
  await wait(300);
  window.go('https://example.com/t/3', 'topic');
  await wait(320);
  const backAgain = { on: document.querySelector('.detail-star').classList.contains('is-on') };

  // 5) 帖子标题变了：书架里的标题跟着刷新
  const before = bookshelf[0].title;
  bookshelf[0].title = '旧标题';
  window.saveBookmarks();
  window.go('https://example.com/t/3', 'topic');
  await wait(320);
  const retitled = { before, after: bookshelf[0].title, changed: bookshelf[0].title !== '旧标题' };

  // 6) 论坛配置已删的收藏：点一下自动清掉，不留死链
  bookshelf = [
    { url: 'https://gone.example/t/1', title: '已经不存在的站', forumId: 'ghost', forumName: 'GHOST', node: '', author: '', time: Date.now() }
  ];
  window.saveBookmarks();
  window.openBookmarks();
  await wait(80);
  document.querySelector('#bmList .hist-row').click();
  await wait(200);
  const ghost = {
    count: bookshelf.length,
    panelClosed: document.getElementById('bmPanel').classList.contains('hidden'),
    stillOnSameTopic: current && current.kind === 'topic'
  };

  return { merged, isList, onList, hallPanel, onPage2, backAgain, retitled, ghost };
})();
