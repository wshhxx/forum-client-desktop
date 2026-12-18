'use strict';

// LINUX DO —— Discourse 站点，走 JSON 接口（/latest.json、/t/{id}.json）。
//
// 这个站有两个网络层特性，决定了它必须特殊处理：
//   1. 域名被 DNS 污染：普通 DNS 会把 linux.do 解析到完全无关的地址；
//   2. TLS ClientHello 里的明文 SNI 被针对：即使拿到真实 IP，握手也会被 RST。
// 单靠 DoH 解决不了第 2 点（老版本就卡在这里），必须配合 ECH：
// 由 DoH 返回 HTTPS 记录里的 ech= 配置，Chromium 把 SNI 加密后才连得上。
// 所以这里声明 network: 'chromium'，走浏览器网络栈而不是 Node 的 TLS。
module.exports = {
  id: 'linuxdo',
  name: 'LINUX DO',
  color: '#6a63b8',
  desc: '新的理想型社区',
  logo: 'logos/linuxdo.png',
  baseUrl: 'https://linux.do',
  homeUrl: 'https://linux.do/latest',
  topicPath: '/t/',
  hosts: ['linux.do', 'cdn3.ldstatic.com'],
  format: 'discourse',
  // 用 Chromium 的网络栈抓取：支持 ECH，并与登录窗口共享 Cookie。
  network: 'chromium',
  doh: {
    enabled: true,
    // 能返回 HTTPS(ECH) 记录的 DoH，是直连的关键。两个子域指向不同的边缘节点，
    // 单个节点响应慢（实测 0.4s～8s 波动）时由 Chromium 择优。
    // 可在 %APPDATA%/forum-client/doh.json 里用 providers 覆盖掉。
    provider: 'https://test.ddd.oaifree.com/query-dns',
    providers: [
      'https://test.ddd.oaifree.com/query-dns',
      'https://a.ddd.oaifree.com/query-dns'
    ]
  },
  // Discourse 的列表接口只给 category_id，不给分类对象，
  // 这里把常用分类的 id 固定下来，列表行才能显示“开发调优”这样的归属标签。
  // 数值取自 /site.json 的 categories（含二级分类：网盘资源挂在资源荟萃下）。
  nodeNames: {
    2: '运营反馈',
    4: '开发调优',
    11: '搞七捻三',
    14: '资源荟萃',
    27: '非我莫属',
    30: '活动',
    32: '读书成诗',
    34: '前沿快讯',
    36: '福利羊毛',
    42: '文档共建',
    49: '公告',
    92: '网络记忆',
    94: '网盘资源',
    98: '国产替代',
    110: '虫洞广场',
    123: '悬赏',
    124: '模板'
  },
  // 顺序按“看的内容”排：先是全站视角（最新/热门/排行榜），
  // 再是分类，最后是靠标签圈起来的精华与原创。
  tabs: [
    { id: 'latest', label: '最新', url: 'https://linux.do/latest' },
    // 热门 = 按近期热度排的列表（Discourse 的 /hot），与「最新」是两套排序
    { id: 'hot', label: '热门', url: 'https://linux.do/hot' },
    // 排行榜 = /top，Discourse 中文界面把 top 译作排行榜
    { id: 'top', label: '排行榜', url: 'https://linux.do/top' },
    { id: 'develop', label: '开发调优', url: 'https://linux.do/c/develop/4' },
    { id: 'gossip', label: '搞七捻三', url: 'https://linux.do/c/gossip/11' },
    { id: 'resource', label: '资源荟萃', url: 'https://linux.do/c/resource/14' },
    // 网盘资源是资源荟萃的二级分类（/c/{slug}/{id} 两段路径照样走 .json）
    { id: 'cloud', label: '网盘资源', url: 'https://linux.do/c/cloud-asset/94' },
    { id: 'news', label: '前沿快讯', url: 'https://linux.do/c/news/34' },
    { id: 'welfare', label: '福利羊毛', url: 'https://linux.do/c/welfare/36' },
    { id: 'domestic', label: '国产替代', url: 'https://linux.do/c/domestic/98' },
    { id: 'wiki', label: '文档共建', url: 'https://linux.do/c/wiki/42' },
    { id: 'reading', label: '读书成诗', url: 'https://linux.do/c/reading/32' },
    // 标签页：Discourse 的中文标签 slug 就是标签名本身，地址里的中文会被 URL 编码
    { id: 'digest', label: '精华神帖', url: 'https://linux.do/tag/精华神帖' },
    { id: 'original', label: '原创', url: 'https://linux.do/tag/原创' }
  ],
  auth: {
    enabled: true,
    loginUrl: 'https://linux.do/login',
    // _t 是“记住我”令牌，只有登录成功才会下发；匿名访客只有 _forum_session。
    cookiePattern: '^_t$',
    cookieMinLength: 16,
    verify: {
      url: 'https://linux.do/session/current.json',
      // 已登录返回 current_user.username，未登录返回 {} 或 404
      loggedIn: '"username"',
      loggedOut: '^\\s*\\{\\s*\\}',
      statusLoggedOut: true
    }
  },
  profile: null,
  partition: 'persist:forum-linuxdo'
};
