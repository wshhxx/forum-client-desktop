(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const now = Date.now();

  localStorage.removeItem('forum-client:bookmarks');
  bookshelf = [
    {
      url: 'https://global.v2ex.co/t/1000001',
      title: '用了三年 Electron 之后，我为什么又搬回了原生窗口',
      forumId: 'v2ex',
      forumName: 'V2EX',
      node: '程序员',
      author: 'Livid',
      time: now - 40e3
    },
    {
      url: 'https://global.v2ex.co/t/1000002',
      title: '一个人维护六个小工具，我是怎么把发布流程压到十分钟的',
      forumId: 'v2ex',
      forumName: 'V2EX',
      node: '分享创造',
      author: 'Clerk',
      time: now - 2 * 3600e3
    },
    {
      url: 'https://bbs.nga.cn/read.php?tid=998877',
      title: '第一次自己装机，踩了七个坑，记录一下（含配置单）',
      forumId: 'nga',
      forumName: 'NGA',
      node: 'PC 软硬件',
      author: '灰烬',
      time: now - 26 * 3600e3
    },
    {
      url: 'https://bbs.nga.cn/read.php?tid=998878',
      title: '关于键盘轴体的一段碎碎念',
      forumId: 'nga',
      forumName: 'NGA',
      node: '外设',
      author: '青轴',
      time: now - 3 * 86400e3
    },
    {
      url: 'https://linux.do/t/topic/1200',
      title: '自建 DoH + ECH 的完整配置，附各平台客户端写法',
      forumId: 'linuxdo',
      forumName: 'LINUX DO',
      node: '开发调优',
      author: 'neo',
      time: now - 5 * 86400e3
    },
    {
      url: 'https://bbs.hupu.com/62345678.html',
      title: '为什么现在的软件越来越不愿意让人好好读完一段话',
      forumId: 'hupu',
      forumName: '虎扑',
      node: '步行街',
      author: '路人甲',
      time: now - 9 * 86400e3
    }
  ];
  window.saveBookmarks();
  window.openBookmarks();
  await wait(120);

  const panel = document.getElementById('bmPanel').getBoundingClientRect();
  const input = document.getElementById('bmInput').getBoundingClientRect();
  const rows = document.querySelectorAll('#bmList .hist-row');
  const firstRow = rows[0] && rows[0].getBoundingClientRect();
  const day = document.querySelector('#bmList .bm-day');
  return {
    panel: {
      w: Math.round(panel.width),
      h: Math.round(panel.height),
      right: Math.round(panel.right),
      viewport: window.innerWidth
    },
    search: { w: Math.round(input.width), h: Math.round(input.height) },
    rows: rows.length,
    groups: [].slice.call(document.querySelectorAll('#bmList .bm-day')).map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
    firstRow: firstRow && { h: Math.round(firstRow.height), top: Math.round(firstRow.top) },
    dayText: day && day.textContent.replace(/\s+/g, ' ').trim(),
    total: document.getElementById('bmTotal').textContent,
    clipped: [].slice.call(document.querySelectorAll('#bmList .hist-title')).some((n) => n.scrollWidth > n.clientWidth + 1)
  };
})();
