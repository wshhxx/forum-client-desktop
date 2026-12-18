(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const now = Date.now();

  window.selectForum('v2ex');
  await wait(320);

  viewLog = [
    { url: 'https://linux.do/t/abc/1200', title: '关于本站使用 ECH 直连的说明（不需要代理，附完整配置与自测方法）', forumId: 'linuxdo', forumName: 'LINUX DO', node: '开发调优', time: now - 60e3 },
    { url: 'https://global.v2ex.co/t/123456', title: '用了三年 Electron 之后，我为什么又搬回了原生窗口，以及踩过的那些坑', forumId: 'v2ex', forumName: 'V2EX', node: '技术', time: now - 3600e3 },
    { url: 'https://global.v2ex.co/t/654321', title: '有没有人和我一样，把论坛当 RSS 读', forumId: 'v2ex', forumName: 'V2EX', node: '问与答', time: now - 5 * 3600e3 },
    { url: 'https://bbs.nga.cn/read.php?tid=998877', title: '第一次自己装机，踩了七个坑，记录一下', forumId: 'nga', forumName: 'NGA', node: 'PC 软硬件', time: now - 26 * 3600e3 },
    { url: 'https://bbs.hupu.com/62345678.html', title: '为什么现在的软件越来越不愿意让人好好读完一段话', forumId: 'hupu', forumName: '虎扑', node: '步行街', time: now - 3 * 86400e3 }
  ];
  window.openHistoryPanel();
  await wait(120);

  const rows = document.querySelectorAll('.hist-row');
  const panel = document.getElementById('histPanel').getBoundingClientRect();
  const btn = document.getElementById('histBtn').getBoundingClientRect();
  return {
    rows: rows.length,
    panel: { left: Math.round(panel.left), top: Math.round(panel.top), width: Math.round(panel.width), height: Math.round(panel.height) },
    btnLeft: Math.round(btn.left),
    inlineOverflow: [].slice.call(document.querySelectorAll('.hist-row')).map((row) => row.scrollWidth > row.clientWidth + 1)
  };
})();
