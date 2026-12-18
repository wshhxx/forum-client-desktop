'use strict';

// 4D4Y（Discuz! 7.x）适配器。
module.exports = {
  id: '4d4y',
  name: '4D4Y',
  color: '#c0753c',
  desc: '掌上设备与数字生活',
  logo: 'logos/4d4y.png',
  baseUrl: 'https://www.4d4y.com',
  homeUrl: 'https://www.4d4y.com/forum/forumdisplay.php?fid=7',
  // 登录后默认进 Discovery；未登录时落回有权限的奇客怪谈，避免一进来就是权限页。
  authHomeUrl: 'https://www.4d4y.com/forum/forumdisplay.php?fid=2',
  topicPath: 'viewthread.php',
  hosts: ['www.4d4y.com', '4d4y.com', 'img02.4d4y.com', 'img01.4d4y.com'],
  // 该站对短 UA 的连接会被重置，需要完整的浏览器 UA。
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  tabs: [
    // Discovery 是权限版块：只有登录后才能访问，未登录会返回“您无权访问该版块”。
    { id: 'discovery', label: 'Discovery', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=2', authOnly: true },
    { id: 'geek', label: '奇客怪谈', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=7' },
    { id: 'phone', label: 'Smartphone', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=9' },
    { id: 'iphone', label: 'Apple', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=56' },
    { id: 'android', label: 'Android', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=60' },
    { id: 'palm', label: 'PalmOS', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=12' },
    { id: 'mac', label: '麦客爱苹果', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=22' },
    { id: 'wm', label: 'WM/PPC', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=14' },
    { id: 'gadgets', label: '数码', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=50' }
  ],
  list: {
    // Discuz 把置顶帖放在独立的 tbody 里（原先是抛掉的），
    // 两份都取进来，置顶由分隔行位置识别（见下面的 divider）。
    itemSelector: '#threadlist tbody[id^="normalthread_"], #threadlist tbody[id^="stickthread_"]',
    fields: {
      title: { selector: 'th.subject span[id^="thread_"] a', pick: 'text' },
      url: { selector: 'th.subject span[id^="thread_"] a', pick: 'href', resolve: true },
      node: { selector: 'th.subject em a', pick: 'text' },
      author: { selector: 'td.author cite a', pick: 'text' },
      time: { selector: 'td.author em', pick: 'text' },
      replies: { selector: 'td.nums strong', pick: 'text' }
    },
    // 4D4Y 的置顶帖在列表里没有任何标记：id 依旧叫 normalthread_，
    // 没有 pin 图标，也没有「置顶」字样，只是排在「版块主题」这条分隔行前面。
    // 实测 fid=2/7/9/56 四个版块，分隔行之前的条数正好等于站内显示的置顶条数。
    divider: { selector: '#threadlist tbody', match: '^版块主题$' },
    // 少数版块仍保留标准 Discuz 的置顶图标，一并认掉。
    pinned: { selector: 'img[alt*="置顶"]' },
    next: { selector: '.pages a.next', pick: 'href', resolve: true }
  },
  topic: {
    title: { selector: 'h1', pick: 'text' },
    node: { selector: '.breadcrumb a', pick: 'text' },
    author: { selector: 'a.posterlink, .postauthor .postinfo a', pick: 'text' },
    time: { selector: 'em[id^="authorposton"]', pick: 'text' },
    content: { selector: '.postmessage', pick: 'html' },
    // 回复分页：viewthread.php?tid=xxx&page=2，下一页就是 .pages 里的 next；
    // 最后一页没有 next 链接。
    // 兜底：实测有抓回来的详情页整个分页控件都不在（只有帖子表格），
    // 这时按 Discuz 每页 50 帖（含主帖，所以第 1 页最多 49 条回复）推 page+1；
    // 分页控件在就只认 next 链接，末页满 50 楼也不会多翻一页。
    next: {
      selector: '.pages a.next',
      pick: 'href',
      resolve: true,
      pager: '.pages',
      pageParam: 'page',
      pageSize: 49
    },
    replyItem: '#postlist table[id^="pid"]',
    replySkip: 1,
    replyFields: {
      author: { selector: 'a.posterlink, .postauthor .postinfo a', pick: 'text' },
      time: { selector: 'em[id^="authorposton"]', pick: 'text' },
      floor: { selector: 'td.postcontent .postinfo strong a', pick: 'text' },
      content: { selector: '.postmessage', pick: 'html' }
    }
  },
  auth: {
    enabled: true,
    loginUrl: 'https://www.4d4y.com/forum/logging.php?action=login',
    // cdb_auth 才是 Discuz 真正的登录凭据（登录时勾选“记住我”后有效期 30 天）；
    // 4D4Y 登录后不一定下发 cUserAuth / cKholder，只认这两个会让兜底永远判成未登录，
    // 一旦页面校验赶上网络抖动，账号就被误判掉线。
    // 访客的 cdb_auth 是 "%09"（解码后是制表符），会被 cookieReject 挡掉。
    cookiePattern: '^cUserAuth$|^cKholder$|^cdb_auth$',
    cookieReject: '^(?:guest|\\s*)$',
    // Discuz 会给访客下发 auth 类 Cookie，且登录过期后旧 cdb_auth 仍残留，
    // 因此不能按 Cookie 名字判断，改为抓一个公开版块，看是“登录”还是“退出”链接。
    // 注意：index.php 对本机直接返回 403，必须用 forumdisplay.php。
    verify: {
      url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=7',
      loggedIn: 'logging\\.php\\?action=logout',
      loggedOut: 'logging\\.php\\?action=login'
    }
  },
  // 用户名与头像：优先读 Cookie（cUserAuth / cKholder），再抓页面兜底。
  // 以前指向 index.php，那个地址对本机直接 403，兜底等于从来没生效过；
  // 换成登录态校验用的版块页（公开版块，200），顶栏就在这页里。
  // 4D4Y 用的是老模板，顶栏是 #umenu（不是 Discuz X 的 #um），
  // 登录后那里会是「用户名 + 退出」，所以取带 uid / space 的那个链接的文字。
  profile: {
    url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=7',
    name:
      '#um .vwmy a, #um cite a, #um a[href*="uid="], #umenu a[href*="uid="], #umenu a[href*="space"], #umenu a[href*="home.php"]',
    avatar: '#um img.avatar, #umenu img.avatar, #um .vwmy img'
  },
  authWallMessage:
    'Discovery 板块需要登录后访问。请点击右上角头像登录，并在登录页勾选“记住我的登录状态”—— 4D4Y 的在线会话默认约 15 分钟过期，不勾选的话看一会就会重新变成无权访问。',
  partition: 'persist:forum-4d4y'
};
