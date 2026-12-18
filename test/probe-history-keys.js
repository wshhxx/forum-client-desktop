(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const now = Date.now();
  const press = (key) =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  window.selectForum('v2ex');
  await wait(320);
  viewLog = [
    { url: 'https://global.v2ex.co/t/1', title: '一', forumId: 'v2ex', forumName: 'V2EX', node: '技术', time: now - 60e3 },
    { url: 'https://global.v2ex.co/t/2', title: '二', forumId: 'v2ex', forumName: 'V2EX', node: '技术', time: now - 120e3 }
  ];

  press('h');
  await wait(60);
  const openedByH = !document.getElementById('histPanel').classList.contains('hidden');

  const clear = document.getElementById('histClear');
  clear.click();
  const armed = clear.classList.contains('armed') && clear.textContent === '确认清空';
  const stillTwo = document.querySelectorAll('.hist-row').length;
  clear.click();
  await wait(60);
  const afterClear = {
    rows: document.querySelectorAll('.hist-row').length,
    text: clear.textContent,
    stored: JSON.parse(localStorage.getItem('forum-client:history') || '[]').length,
    emptyShown: Boolean(document.querySelector('.hist-empty'))
  };

  // 键盘再按一次 h 收面板
  press('h');
  await wait(40);
  const closedByH = document.getElementById('histPanel').classList.contains('hidden');

  // Esc 也能收
  press('h');
  await wait(40);
  press('Escape');
  await wait(40);
  const closedByEsc = document.getElementById('histPanel').classList.contains('hidden');

  // 空态下重新铺几条，留给截图
  viewLog = [
    { url: 'https://global.v2ex.co/t/11', title: '用了三年 Electron 之后，我为什么又搬回了原生窗口，以及踩过的那些坑', forumId: 'v2ex', forumName: 'V2EX', node: '技术', time: now - 20 * 60e3 },
    { url: 'https://linux.do/t/abc/1200', title: '关于本站使用 ECH 直连的说明（不需要代理，附完整配置）', forumId: 'linuxdo', forumName: 'LINUX DO', node: '开发调优', time: now - 4 * 3600e3 },
    { url: 'https://bbs.nga.cn/read.php?tid=998877', title: '第一次自己装机，踩了七个坑，记录一下', forumId: 'nga', forumName: 'NGA', node: 'PC 软硬件', time: now - 30 * 3600e3 }
  ];
  window.openHistoryPanel();
  await wait(100);
  const rect = document.getElementById('histPanel').getBoundingClientRect();

  return {
    openedByH,
    armed,
    stillTwo,
    afterClear,
    closedByH,
    closedByEsc,
    rect: { left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), height: Math.round(rect.height) },
    viewport: { w: window.innerWidth, h: window.innerHeight }
  };
})();
