'use strict';

// 虎扑社区（bbs.hupu.com）适配器。
// 站点有两套列表模板，这里用同一份声明同时兼容：
//   1) 「版」页面（/all-nba、/all-soccer）：.list-item，只有亮数/回复数，没有作者与时间；
//   2) 「专区/话题」页面（/cavaliers、/topic-daily）：.bbs-sl-web-post-body，带作者与时间。
// 注意：虎扑会拒绝过短的 User-Agent（直接返回 405），必须带完整 Chrome UA。
module.exports = {
  id: 'hupu',
  name: '虎扑',
  color: '#b5433a',
  desc: '体育、步行街与专区',
  logo: 'logos/hupu.png',
  baseUrl: 'https://bbs.hupu.com',
  // 未登录时的默认板块；登录后会被「我的关注」替换（见 services/hupu.js）。
  homeUrl: 'https://bbs.hupu.com/topic-daily',
  topicPath: '.html',
  hosts: ['bbs.hupu.com', 'hupu.com', 'www.hupu.com', 'my.hupu.com', 'passport.hupu.com'],
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  tabs: [
    { id: 'daily', label: '步行街', url: 'https://bbs.hupu.com/topic-daily' },
    { id: 'nba', label: 'NBA', url: 'https://bbs.hupu.com/all-nba' },
    { id: 'soccer', label: '国际足球', url: 'https://bbs.hupu.com/all-soccer' },
    { id: 'cba', label: 'CBA', url: 'https://bbs.hupu.com/all-cba' },
    { id: 'esports', label: '电竞', url: 'https://bbs.hupu.com/all-gg' },
    { id: 'ent', label: '影视娱乐', url: 'https://bbs.hupu.com/all-ent' },
    { id: 'digital', label: '数码', url: 'https://bbs.hupu.com/all-digital' }
  ],
  list: {
    itemSelector: '.list-item, .bbs-sl-web-post-body',
    fields: {
      title: { selector: '.t-title, .p-title', pick: 'text' },
      url: { selector: '.t-info > a, .post-title a', pick: 'href', resolve: true },
      node: { selector: '.t-label a', pick: 'text' },
      author: { selector: '.post-auth', pick: 'text' },
      time: { selector: '.post-time', pick: 'text' },
      // 「版」是“1671回复”，专区是“4 / 2752”（回复/浏览），都只取第一个数字
      replies: { selector: '.t-replies, .post-datum', pick: 'text', match: '^\\s*(\\d+)' },
      lights: { selector: '.t-lights', pick: 'text' }
    },
    // 虎扑列表页没有置顶标记（标签只有版块名），这里不声明规则；
    // 万一某天标题里写「[置顶]」，解析器仍会靠标题前缀认出来。
    // 专区页的页码按钮没有 href，只能按路径页码 +1 推算（/cavaliers-2）。
    // 「版」页面没有分页控件，选择器匹配不到就不会出现“下一页”。
    next: { selector: '.hupu-rc-pagination-next[aria-disabled="false"]', pageFromPath: true }
  },
  topic: {
    // 虎扑不显示楼号，但楼层顺序稳定；补一个内部序号，楼中楼才有「第几楼」可挂
    replySeq: true,
    title: { selector: 'h1', pick: 'text' },
    node: { selector: '[class*="post-user-comp-info-bottom-link"]', pick: 'text' },
    author: { selector: '[class*="post-user-comp-info-top-name"]', pick: 'text' },
    time: { selector: '[class*="post-user-comp-info-top-time"]', pick: 'text' },
    // 页面里还藏着一份 .seo-dom 的重复正文，取第一个（真实的那份）即可
    content: { selector: '.thread-content-detail', pick: 'html' },
    // 回复按 644193879-2.html 分页；最后一页的“下一页”没有 href
    next: { selector: '.hupu-rc-pagination-next[aria-disabled="false"] a', pick: 'href', resolve: true },
    replyItem: '.post-reply-list-container',
    replyFields: {
      author: { selector: '[class*="user-info-top-name"]', pick: 'text' },
      time: { selector: '[class*="user-info-top-time"]', pick: 'text' },
      // 引用块（「回复 xxx 的发言」）和正文是两个容器：只取 .m-c 会把引用整块丢掉，
      // 楼层之间就只剩平铺的正文、看不出谁在回谁。这里单独取出来，parser 会拼到正文前面
      quote: { selector: '.quote-thread', pick: 'outer' },
      content: { selector: '.m-c .thread-content-detail', pick: 'html' }
    }
  },
  auth: {
    enabled: true,
    // 官方 PC 登录页（手机号/扫码），登录成功后 Cookie 落在 .hupu.com
    loginUrl: 'https://passport.hupu.com/pc/login.action',
    // 关注接口需要登录：未登录直接 401，是现成的登录探针
    verify: {
      url: 'https://bbs.hupu.com/api/v2/topics/follow',
      referer: 'https://bbs.hupu.com/',
      loggedIn: '"topicId"|"code"\\s*:\\s*200',
      loggedOut: 'Unauthorized',
      statusLoggedOut: true
    },
    // 接口判断不出来时（返回结构变化）退回 Cookie 初判；访客不会拿到这两个 Cookie
    cookiePattern: '_HUPUSSOID|_hupu_uid',
    cookieReject: '^\\s*$'
  },
  // 昵称：虎扑的页面是前端渲染的，HTML 里没有当前用户；
  // 站内红点接口会顺带返回登录者信息（未登录时 code=0「用户未登录」）。
  // 与前端同一请求：GET /pcmapi/pc/space/v1/getReddot → data.userInfo.username
  profile: {
    url: 'https://bbs.hupu.com/pcmapi/pc/space/v1/getReddot',
    json: true,
    name: 'data.userInfo.username',
    avatar: 'data.userInfo.header',
    uid: 'data.userInfo.euid'
  },
  partition: 'persist:forum-hupu'
};
