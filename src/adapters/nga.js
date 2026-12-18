'use strict';

// NGA（bbs.nga.cn）适配器。
// 该站有 JS 挑战 + 详情页广告跳转，纯 HTTP 请求会返回 403，
// 因此标记 render:'browser'，由主进程用隐藏浏览器窗口渲染后取 DOM。
module.exports = {
  id: 'nga',
  name: 'NGA',
  color: '#a8863f',
  desc: '艾泽拉斯国家地理',
  logo: 'logos/nga.png',
  baseUrl: 'https://bbs.nga.cn',
  // 首页由登录账号的收藏版面动态生成；未登录时不展示任何固定板块。
  homeUrl: 'https://bbs.nga.cn/thread.php?fid=-7',
  homeRequiresAuth: true,
  topicPath: 'read.php',
  hosts: ['bbs.nga.cn', 'nga.cn', 'img.nga.cn', 'img4.nga.cn'],
  render: 'browser',
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  // 由登录后的 forum_favor2 接口动态填充。
  tabs: [],
  list: {
    itemSelector: 'tr.topicrow',
    fields: {
      title: { selector: 'a.topic', pick: 'text' },
      url: { selector: 'a.topic', pick: 'href', resolve: true },
      author: { selector: 'a.author', pick: 'text' },
      time: { selector: '.postdate', pick: 'title' },
      replies: { selector: 'a.replies', pick: 'text' }
    },
    // NGA 的置顶用分隔标签标出；图标类名由解析器统一兜底，标题前缀也能兜住
    pinned: { selector: '.topic_sep, .topic-tag', match: '置顶' },
    // NGA 的“>”下一页链接带 title="加载下一页"。
    next: { selector: 'a[title="加载下一页"]', pick: 'href', resolve: true }
  },
  topic: {
    title: { selector: '#currentTopicName', pick: 'text' },
    author: { selector: '.posterInfoLine a.author', pick: 'text' },
    time: { selector: '.postdatec', pick: 'text' },
    content: { selector: '#postcontent0', pick: 'html' },
    // 回复分页：read.php?tid=xxx&page=2，下一页按钮 class="nxt"；
    // 第 2 页起页面不再有主帖，parseTopic 会按首行特征决定是否跳主帖。
    next: { selector: 'a.nxt, a[title="加载下一页"]', pick: 'href', resolve: true },
    replyItem: 'tr[id^="post1strow"]',
    replySkip: 1,
    replyFields: {
      author: { selector: '.posterInfoLine a.author', pick: 'text' },
      time: { selector: '.postdatec', pick: 'text' },
      floor: { selector: '.vertmod', pick: 'text' },
      content: { selector: '.postcontent', pick: 'html' }
    }
  },
  auth: {
    enabled: true,
    // 直接打开 NGA 账号登录页，登录后可同步收藏版面。
    loginUrl: 'https://bbs.nga.cn/login.php',
    // 未登录时站点也会下发 ngaPassportUid=guestXXXX，必须排除游客值与空值。
    cookiePattern: '^ngaPassportUid$',
    cookieReject: '^(?:guest|\\s*$)'
  },
  // 昵称与头像：NGA 的顶栏是 JS 渲染的，HTML 里拿不到；
  // 但它的用户资料接口是公开的（未登录也能查别人），
  // 用自己的 ngaPassportUid 换成 uid 就能取到 username / avatar。
  profile: {
    url: 'https://bbs.nga.cn/nuke.php?__lib=ucp&__act=get&uid={uid}&__output=8',
    uidCookie: 'ngaPassportUid',
    json: true,
    name: 'data.0.username',
    avatar: 'data.0.avatar',
    uid: 'data.0.uid'
  },
  partition: 'persist:forum-nga'
};
