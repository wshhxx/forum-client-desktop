(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // 1) 走真实路径：进站 → 打开帖子 → 检查是否自动记了一条
  window.selectForum('v2ex');
  await wait(320);
  window.go('https://example.com/t/3', 'topic');
  await wait(420);
  const afterFirst = viewLog.slice();

  // 2) 同一篇再看一次：应该仍然只有一条，且排在最前
  window.go('https://example.com/t/3', 'topic');
  await wait(320);
  const afterAgain = viewLog.slice();

  // 3) 不同页的翻页地址（Discourse 楼层）要认成同一篇
  const keyA = historyKey('https://linux.do/t/abc/1200');
  const keyB = historyKey('https://linux.do/t/abc/1200/4');
  const keyC = historyKey('https://global.v2ex.co/t/123456');
  const keyD = historyKey('https://global.v2ex.co/t/123456?p=2');

  // 4) 铺一批历史，检查分组与跨论坛跳转
  const now = Date.now();
  viewLog = [
    { url: 'https://linux.do/t/abc/1200', title: '关于本站使用 ECH 直连的说明（不需要代理）', forumId: 'linuxdo', forumName: 'LINUX DO', node: '开发调优', time: now - 60e3 },
    { url: 'https://global.v2ex.co/t/123456', title: '用了三年 Electron 之后，我为什么又搬回了原生窗口', forumId: 'v2ex', forumName: 'V2EX', node: '技术', time: now - 3600e3 },
    { url: 'https://bbs.nga.cn/read.php?tid=998877', title: '第一次自己装机，踩了七个坑，记录一下', forumId: 'nga', forumName: 'NGA', node: 'PC 软硬件', time: now - 26 * 3600e3 },
    { url: 'https://bbs.hupu.com/62345678.html', title: '为什么现在的软件越来越不愿意让人好好读完一段话', forumId: 'hupu', forumName: '虎扑', node: '步行街', time: now - 3 * 86400e3 }
  ];
  window.openHistoryPanel();
  await wait(80);
  const panel = document.getElementById('histPanel');
  const rows = document.querySelectorAll('.hist-row');
  const days = [].slice.call(document.querySelectorAll('.hist-day')).map((n) => n.textContent);

  // 5) 删除一条
  rows[1].querySelector('.hist-del').click();
  await wait(50);
  const afterDelete = document.querySelectorAll('.hist-row').length;

  // 6) 关掉面板，回到真实阅读流，再点一条跨论坛的记录
  window.closeHistoryPanel();
  document.body.click();
  viewLog.unshift({
    url: 'https://bbs.nga.cn/read.php?tid=998877',
    title: '第一次自己装机，踩了七个坑，记录一下',
    forumId: 'nga',
    forumName: 'NGA',
    node: 'PC 软硬件',
    time: Date.now()
  });
  window.openHistoryPanel();
  await wait(60);
  document.querySelector('.hist-row').click();
  await wait(500);

  return {
    firstRecord: afterFirst.map((e) => e.url),
    sameUrlCount: afterAgain.length,
    dedupe: { keyA, keyB, keyC, keyD, floorMerged: keyA === keyB, v2exIntact: keyC === 'https://global.v2ex.co/t/123456', v2exPager: keyD === keyC },
    panel: { rows: rows.length, days, total: document.getElementById('histTotal').textContent },
    afterDelete,
    crossForum: {
      forum: adapter && adapter.id,
      view: current && current.kind,
      title: (document.querySelector('#detail h1') || {}).textContent,
      historyIndex,
      stack: historyStack.map((e) => e.kind)
    }
  };
})();
