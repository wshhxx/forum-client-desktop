'use strict';

// 知乎（www.zhihu.com）适配器。
//
// 知乎和前面几个站的取数方式都不一样，所以数据不靠这里的声明式选择器，
// 而是由 services/zhihu.js 负责（原因写在那份文件头部）：
//   - 热榜：走站内 app 接口，网页 HTML 里没有榜单；
//   - 问题页：首屏会返回 403 + JS 挑战，得在隐藏窗口里跑一遍才有正文；
//   - 未登录只放出 3 条回答，登录后同一页会多放出几屏。
// 这里的 list / topic 段仍然保留，作为改版后接口不可用时的兜底选择器。
module.exports = {
  id: 'zhihu',
  name: '知乎',
  color: '#0066ff',
  desc: '有问题，就会有答案',
  logo: 'logos/zhihu.png',
  baseUrl: 'https://www.zhihu.com',
  homeUrl: 'https://www.zhihu.com/hot',
  // 问题页是详情页；其它地址一律按列表处理
  topicPath: '/question/',
  hosts: [
    'www.zhihu.com',
    'zhihu.com',
    'api.zhihu.com',
    'static.zhihu.com',
    'picx.zhimg.com',
    // 日报是独立站点，接口和正文图都在自己的域名上
    'daily.zhihu.com',
    'news-at.zhihu.com'
  ],
  // 知乎的 WAF 会按 UA 和 TLS 指纹判定客户端，必须用完整 Chrome UA，
  // 并且登录窗、抓取器、渲染窗三处保持同一个 UA。
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  // 热榜接口走 Chromium 网络栈：和登录窗共用分区，登录后的 Cookie 直接生效，
  // 也避免 Node 的 TLS 指纹被当成脚本请求。
  network: 'chromium',
  // 登录页表单较宽（扫码 + 短信两栏），窗口给大一点
  loginSize: { width: 900, height: 760 },
  // 三个板块各用一套取数方式，但对外都是「列表」：
  //   热榜 —— api.zhihu.com 的榜单接口，一整张 30 条，没有分页
  //   推荐 —— api.zhihu.com 的推荐流，一次 6 条，可以一直往下翻
  //   日报 —— 独立站点 daily.zhihu.com，一天 4 篇，按日期往前翻
  // 顺序上热榜排第一：它是这个客户端原来的入口，别让老用户每次进来先找一遍。
  tabs: [
    { id: 'hot', label: '热榜', url: 'https://www.zhihu.com/hot' },
    { id: 'recommend', label: '推荐', url: 'https://www.zhihu.com/recommend' },
    { id: 'daily', label: '日报', url: 'https://daily.zhihu.com/' }
  ],
  list: {
    itemSelector: '.HotItem',
    fields: {
      title: { selector: '.HotItem-title', pick: 'text' },
      url: { selector: '.HotItem-content a', pick: 'href', resolve: true },
      lights: { selector: '.HotItem-metrics', pick: 'text' },
      avatar: { selector: '.HotItem-img img', pick: 'src', resolve: true }
    }
  },
  topic: {
    title: { selector: '.QuestionHeader-title', pick: 'text' },
    node: { selector: '.QuestionHeader-topics .TopicLink', pick: 'text' },
    content: { selector: '.QuestionRichText', pick: 'html' },
    replyItem: '.List-item .AnswerItem',
    replyFields: {
      author: { selector: '.AuthorInfo-name', pick: 'text' },
      content: { selector: '.RichText', pick: 'html' }
    }
  },
  auth: {
    enabled: true,
    // 扫码 / 短信 / 密码三种方式都在这个页面
    loginUrl: 'https://www.zhihu.com/signin',
    // z_c0 是知乎的登录票据：只有真正登录成功才会下发，游客既没有也不会有空值。
    // 站内 /api/v4/me 需要前端算出来的 x-zse-96 签名，纯请求过不去，所以不拿它当探针。
    cookiePattern: '^z_c0$',
    cookieReject: '^\\s*$'
  },
  partition: 'persist:forum-zhihu'
};
