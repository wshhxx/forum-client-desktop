'use strict';

// 生成一个可以独立打开的真实预览页：复用 renderer/index.html 的结构与 app.js，
// 只把 IPC 换成内存数据，用来截图检查版式（不参与打包）。
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
// 用真实站点图标（测试夹具）模拟抓取到的 52pojie / Chiphell 图标
const icon52pojie = `data:image/png;base64,${fs.readFileSync(path.join(__dirname, 'fixtures/icon-52pojie.png')).toString('base64')}`;
const iconChiphell = `data:image/png;base64,${fs.readFileSync(path.join(__dirname, 'fixtures/icon-chiphell.png')).toString('base64')}`;

const mock = `
<script>
(function () {
  // 原样带上 authOnly / action 等字段，预览才和真实适配器一致
  const tabs = (list) => list.map((x) => Object.assign({}, x));
  // 预览用的自定义站点图标（真实环境是抓取站点图标后转成的 data URL）
  const siteIcon = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgdmlld0JveD0iMCAwIDY0IDY0Ij48cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHJ4PSIxNCIgZmlsbD0iIzNiODJmNiIvPjxwYXRoIGQ9Ik0xNyA0MmM0LTE1IDEwLTIyIDE1LTIyczExIDcgMTUgMjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI1IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48Y2lyY2xlIGN4PSIzMiIgY3k9IjI0IiByPSI0LjUiIGZpbGw9IiNmZmYiLz48L3N2Zz4=';
  const forums = [
    {
      id: 'v2ex', name: 'V2EX', color: '#4a7299', desc: '创意工作者的社区', logo: '../renderer/logos/v2ex.png', homeUrl: 'https://global.v2ex.co/recent?p=1',
      authEnabled: true, loggedIn: true,
      tabs: tabs([
        { id: 'recent', label: '全部', url: 'https://global.v2ex.co/recent?p=1' },
        { id: 'hot', label: '最热', url: 'https://global.v2ex.co/?tab=hot' },
        { id: 'tech', label: '技术', url: 'https://global.v2ex.co/?tab=tech' },
        { id: 'creative', label: '创意', url: 'https://global.v2ex.co/?tab=creative' },
        { id: 'play', label: '好玩', url: 'https://global.v2ex.co/?tab=play' },
        { id: 'apple', label: 'Apple', url: 'https://global.v2ex.co/?tab=apple' },
        { id: 'jobs', label: '酷工作', url: 'https://global.v2ex.co/?tab=jobs' },
        { id: 'deals', label: '交易', url: 'https://global.v2ex.co/?tab=deals' },
        { id: 'city', label: '城市', url: 'https://global.v2ex.co/?tab=city' },
        { id: 'qna', label: '问与答', url: 'https://global.v2ex.co/?tab=qna' },
        { id: 'r2', label: 'R2', url: 'https://global.v2ex.co/?tab=r2' },
        { id: 'xna', label: 'VXNA', url: 'https://global.v2ex.co/xna' }
      ])
    },
    {
      id: '4d4y', name: '4D4Y', color: '#c0753c', desc: '掌上设备与数字生活', logo: '../renderer/logos/4d4y.png', homeUrl: 'https://www.4d4y.com/forum/forumdisplay.php?fid=7',
      authEnabled: true, loggedIn: true,
      tabs: tabs([
        { id: 'discovery', label: 'Discovery', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=2', authOnly: true },
        { id: 'geek', label: '奇客怪谈', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=7' },
        { id: 'phone', label: 'Smartphone', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=9' },
        { id: 'iphone', label: 'Apple', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=56' },
        { id: 'android', label: 'Android', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=60' },
        { id: 'palm', label: 'PalmOS', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=12' },
        { id: 'mac', label: '麦客爱苹果', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=22' },
        { id: 'wm', label: 'WM/PPC', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=14' },
        { id: 'gadgets', label: '数码', url: 'https://www.4d4y.com/forum/forumdisplay.php?fid=50' }
      ])
    },
    {
      id: 'nga', name: 'NGA', color: '#a8863f', desc: '艾泽拉斯国家地理', logo: '../renderer/logos/nga.png', homeUrl: 'https://bbs.nga.cn/thread.php?fid=-7',
      authEnabled: true, loggedIn: true,
      tabs: tabs([
        { id: 'fav', label: '网事杂谈', url: 'https://bbs.nga.cn/thread.php?fid=-7' },
        { id: 'pc', label: 'PC 软硬件', url: 'https://bbs.nga.cn/thread.php?fid=334' }
      ])
    },
    {
      id: 'hupu', name: '虎扑', color: '#b5433a', desc: '体育、步行街与专区', logo: '../renderer/logos/hupu.png', homeUrl: 'https://bbs.hupu.com/all-nba',
      authEnabled: true, loggedIn: false,
      tabs: tabs([
        { id: 'nba', label: 'NBA 版', url: 'https://bbs.hupu.com/all-nba' },
        { id: 'cav', label: '骑士专区', url: 'https://bbs.hupu.com/cavaliers' }
      ])
    },
    {
      id: 'linuxdo', name: 'LINUX DO', color: '#6a63b8', desc: '新的理想型社区', logo: '../renderer/logos/linuxdo.png', homeUrl: 'https://linux.do/latest',
      authEnabled: true, loggedIn: true,
      tabs: tabs([
        { id: 'latest', label: '最新', url: 'https://linux.do/latest' },
        { id: 'hot', label: '热门', url: 'https://linux.do/hot' },
        { id: 'top', label: '排行榜', url: 'https://linux.do/top' },
        { id: 'dev', label: '开发调优', url: 'https://linux.do/c/develop/4' },
        { id: 'gossip', label: '搞七捻三', url: 'https://linux.do/c/gossip/11' },
        { id: 'resource', label: '资源荟萃', url: 'https://linux.do/c/resource/14' },
        { id: 'cloud', label: '网盘资源', url: 'https://linux.do/c/cloud-asset/94' },
        { id: 'news', label: '前沿快讯', url: 'https://linux.do/c/news/34' },
        { id: 'welfare', label: '福利羊毛', url: 'https://linux.do/c/welfare/36' },
        { id: 'domestic', label: '国产替代', url: 'https://linux.do/c/domestic/98' },
        { id: 'wiki', label: '文档共建', url: 'https://linux.do/c/wiki/42' },
        { id: 'reading', label: '读书成诗', url: 'https://linux.do/c/reading/32' },
        { id: 'digest', label: '精华神帖', url: 'https://linux.do/tag/精华神帖' },
        { id: 'original', label: '原创', url: 'https://linux.do/tag/原创' }
      ])
    },
    {
      id: 'zhihu', name: '知乎', color: '#0066ff', desc: '有问题，就会有答案', logo: '../renderer/logos/zhihu.png', homeUrl: 'https://www.zhihu.com/hot',
      authEnabled: true, loggedIn: true,
      tabs: tabs([
        { id: 'hot', label: '热榜', url: 'https://www.zhihu.com/hot' },
        { id: 'recommend', label: '推荐', url: 'https://www.zhihu.com/recommend' },
        { id: 'daily', label: '日报', url: 'https://daily.zhihu.com/' }
      ])
    },
    {
      id: 'custom-forum-example-org', name: '示例社区', color: '#2f6fed', desc: '自定义添加的 Discourse 社区', logo: siteIcon, homeUrl: 'https://forum.example.org/latest',
      authEnabled: true, loggedIn: false, custom: true,
      tabs: tabs([
        { id: 'latest', label: '最新', url: 'https://forum.example.org/latest' },
        { id: 'hot', label: '热门', url: 'https://forum.example.org/hot' },
        { id: 'dev', label: '开发', url: 'https://forum.example.org/c/dev/4' }
      ])
    },
    {
      id: 'custom-52pojie-cn', name: '吾爱破解', color: '#e60012', desc: '软件安全与逆向交流', logo: '${icon52pojie}', homeUrl: 'https://www.52pojie.cn/forum-23-1.html',
      authEnabled: true, loggedIn: false, custom: true,
      tabs: tabs([
        { id: 'f23', label: '软件安全', url: 'https://www.52pojie.cn/forum-23-1.html' },
        { id: 'f24', label: '逆向资源', url: 'https://www.52pojie.cn/forum-24-1.html' }
      ])
    },
    {
      id: 'custom-chiphell-com', name: 'Chiphell', color: '#a90000', desc: '分享与交流用户体验', logo: '${iconChiphell}', homeUrl: 'https://www.chiphell.com/forum-317-1.html',
      authEnabled: true, loggedIn: false, custom: true,
      tabs: tabs([
        { id: 'f317', label: '快讯', url: 'https://www.chiphell.com/forum-317-1.html' },
        { id: 'f62', label: '电脑讨论', url: 'https://www.chiphell.com/forum-62-1.html' }
      ])
    }
  ];

  // 预览专用：?nologin=zhihu 把某个论坛切成未登录，用于检查登录提示一类的分支
  const offline = new URLSearchParams(location.search).get('nologin') || '';
  for (const forum of forums) if (forum.id === offline) forum.loggedIn = false;

  // 预览专用：?hidden=zhihu,hupu 模拟被移除的内置论坛；?empty=1 模拟大厅清空
  const builtinList = [
    { id: 'v2ex', name: 'V2EX', color: '#4a7299' },
    { id: '4d4y', name: '4D4Y', color: '#c0753c' },
    { id: 'nga', name: 'NGA', color: '#a8863f' },
    { id: 'hupu', name: '虎扑', color: '#b5433a' },
    { id: 'linuxdo', name: 'LINUX DO', color: '#6a63b8' },
    { id: 'zhihu', name: '知乎', color: '#0066ff' }
  ];
  const hiddenParam = (new URLSearchParams(location.search).get('hidden') || '').split(',').filter(Boolean);
  for (let i = forums.length - 1; i >= 0; i--) if (hiddenParam.includes(forums[i].id)) forums.splice(i, 1);
  if (new URLSearchParams(location.search).get('empty') === '1') forums.length = 0;

  const titles = [
    '用了三年 Electron 之后，我为什么又搬回了原生窗口',
    '有没有人和我一样，把论坛当 RSS 读',
    '求推荐一个能长时间看不累的背景配色',
    '关于机械键盘轴体的争论，是不是该有个结论了',
    '第一次自己装机，踩了七个坑，记录一下',
    '这个季度最值得读的五篇技术长文',
    '深夜提问：你们都在用什么笔记软件',
    '把十年前的旧笔记本装上了 Linux，居然还很流畅',
    '分享一个自己写的命令行工具，欢迎试用',
    '关于「已读」这件事，大家是怎么管理的',
    '为什么现在的软件越来越不愿意让人好好读完一段话',
    '搬家整理出来一箱旧杂志，有人要吗'
  ];

  const list = (base) => ({
    title: base,
    items: titles.map((title, i) => ({
      title: i < 2 ? ['版规与发帖须知', '【置顶】客户端使用与反馈'][i] : title,
      url: 'https://example.com/t/' + i,
      node: ['讨论', '分享', '求助', '闲谈'][i % 4],
      author: ['wshhxx', 'kernel', 'mori', 'lemon', 'delta', 'amber'][i % 6],
      time: '2026-11-26 09:' + String(12 + i).padStart(2, '0') + ':00 +08:00',
      replies: String([3, 12, 47, 168, 291, 8, 24, 76, 1, 15, 39, 205][i]),
      pinned: i < 2
    })),
    nextUrl: 'https://example.com/next'
  });

  // linux.do 走 Discourse，列表只给 category_id，分类名靠适配器的 nodeNames 翻
  const linuxNodes = ['开发调优', '搞七捻三', '资源荟萃', '前沿快讯', '福利羊毛', '国产替代', '文档共建'];
  const linuxTitles = [
    '关于本站使用 ECH 直连的说明（不需要代理）',
    '【公告】社区规则更新与举报处理流程',
    '有没有人和我一样，把论坛当 RSS 读',
    '自建 DoH 网关踩坑记录：ECH 记录到底怎么取',
    '求推荐一个能长时间看不累的背景配色',
    'Claude 又更新了，这次上下文长度有点意思',
    '第一次给老笔记本装 Linux，踩了七个坑',
    '这个季度最值得读的五篇技术长文',
    '深夜提问：你们都在用什么笔记软件',
    '分享一个自己写的命令行工具，欢迎试用',
    '为什么现在的软件越来越不愿意让人好好读完一段话',
    '搬家整理出来一箱旧杂志，有人要吗'
  ];
  const linuxList = () => ({
    title: '最新',
    items: linuxTitles.map((title, i) => ({
      title,
      url: 'https://linux.do/t/' + (1200 + i),
      node: linuxNodes[i % linuxNodes.length],
      author: ['Neo', 'James', 'mori', 'lemon', 'delta', 'amber'][i % 6],
      time: '2026-11-26 ' + String(9 + (i % 9)).padStart(2, '0') + ':' + String(11 + i).padStart(2, '0') + ':00 +08:00',
      replies: String([0, 12, 47, 168, 291, 8, 24, 76, 1, 15, 39, 205][i]),
      pinned: i < 2
    })),
    nextUrl: 'https://linux.do/latest?page=2'
  });

  // 真实话题内容（test/topic-real.json，由 fetch-topic.js 抓取）
  const realTopic = (() => {
    const node = document.getElementById('realtopic');
    if (!node || !node.textContent.trim()) return null;
    try { return JSON.parse(node.textContent); } catch (_) { return null; }
  })();
  window.__realTopic = realTopic;

  // 虎扑详情夹具（test/hupu-topic-real.json，由 src/services/hupu-topic 解析后落盘）
  const hupuTopic = (() => {
    const node = document.getElementById('hupurealtopic');
    if (!node || !node.textContent.trim()) return null;
    try { return JSON.parse(node.textContent); } catch (_) { return null; }
  })();
  // 带视频的虎扑帖（test/hupu-video-topic.json），用来看播放器和外链视频卡片的版式
  const hupuVideo = (() => {
    const node = document.getElementById('hupuvideotopic');
    if (!node || !node.textContent.trim()) return null;
    try { return JSON.parse(node.textContent); } catch (_) { return null; }
  })();
  // 虎扑转发的站外视频（正文里只有 qb:// 那种）
  const hupuLink = (() => {
    const node = document.getElementById('hupulinktopic');
    if (!node || !node.textContent.trim()) return null;
    try { return JSON.parse(node.textContent); } catch (_) { return null; }
  })();
  // 知乎热榜与问题页夹具（test/zhihu-hot.json / zhihu-topic.json）
  const fixture = (id) => {
    const node = document.getElementById(id);
    if (!node || !node.textContent.trim()) return null;
    try { return JSON.parse(node.textContent); } catch (_) { return null; }
  };
  const zhihuHot = fixture('zhihuhot');
  const zhihuTopic = fixture('zhihutopic');
  const zhihuRec = fixture('zhihurec');
  const zhihuDaily = fixture('zhihudaily');
  const zhihuStory = fixture('zhihustory');

  // 默认走占位数据：端到端测试（右键菜单等）依赖占位正文，
  // 要真实内容得在 URL 上显式写 real=hupu、real=hupuvideo、real=hupulink 或 real=1。
  const REAL = new URLSearchParams(location.search).get('real') || '';
  // more=1：模拟「回复还有下一页」，用来验证详情页的追加加载
  const moreDemo = new URLSearchParams(location.search).get('more') === '1';
  const picked =
    REAL === 'hupu'
      ? hupuTopic
      : REAL === 'hupuvideo'
        ? hupuVideo || hupuTopic
        : REAL === 'hupulink'
          ? hupuLink || hupuTopic
          : REAL
            ? realTopic
            : null;

  window.forumApi = {
    list: async () => forums,
    discoverForum: async (url) => ({
      ok: true,
      kind: 'discourse',
      kindLabel: 'Discourse',
      name: '示例社区',
      host: 'forum.example.org',
      adapter: {
        enabled: true,
        id: 'custom-forum-example-org',
        name: '示例社区',
        format: 'discourse',
        homeUrl: 'https://forum.example.org/latest',
        hosts: ['forum.example.org'],
        tabs: [
          { id: 'latest', label: '最新', url: 'https://forum.example.org/latest' },
          { id: 'hot', label: '热门', url: 'https://forum.example.org/hot' },
          { id: 'dev', label: '开发', url: 'https://forum.example.org/c/dev/4' }
        ],
        auth: { enabled: true }
      }
    }),
    addForum: async ({ adapter, name }) => {
      const entry = {
        id: adapter.id,
        name,
        color: '',
        desc: '',
        logo: siteIcon,
        homeUrl: adapter.homeUrl,
        tabs: adapter.tabs,
        authEnabled: Boolean(adapter.auth && adapter.auth.enabled),
        loggedIn: false,
        custom: true
      };
      if (!forums.some((item) => item.id === entry.id)) forums.push(entry);
      return { ok: true, entry };
    },
    removeForum: async (id) => {
      const index = forums.findIndex((item) => item.id === id);
      if (index >= 0) forums.splice(index, 1);
      return { ok: true };
    },
    restoreForums: async () => ({ ok: true, restored: [] }),
    getSettings: async () => {
      const q = new URLSearchParams(location.search);
      return {
        linuxdoBuiltinProxy: true,
        closeToTray: true,
        readWidth: Number(q.get('read')) || 100,
        readFont: Number(q.get('font')) || 100,
        autoCheckUpdate: true,
        hidden: builtinList.filter((item) => hiddenParam.includes(item.id)),
        builtins: builtinList
      };
    },
    setSetting: async (key, value) => ({
      linuxdoBuiltinProxy: key === 'linuxdoBuiltinProxy' ? Boolean(value) : true,
      closeToTray: key === 'closeToTray' ? Boolean(value) : true,
      readWidth: key === 'readWidth' ? Number(value) : 100,
      readFont: key === 'readFont' ? Number(value) : 100,
      autoCheckUpdate: key === 'autoCheckUpdate' ? Boolean(value) : true,
      hidden: builtinList.filter((item) => hiddenParam.includes(item.id)),
      builtins: builtinList
    }),
    refreshForumIcon: async (id) => {
      const item = forums.find((f) => f.id === id);
      return { ok: true, id, logo: (item && item.logo) || siteIcon, color: (item && item.color) || '' };
    },
    chooseForumIcon: async () => ({ ok: false, canceled: true }),
    onAdapterUpdated: () => {},
    page: async ({ id, kind, url }) => {
      if (id === 'zhihu') {
        const link = String(url || '');
        // 日报是另一个站：故事页 → 正文，首页 → 列表
        // 这里只能用 indexOf：脚本是拼进模板字符串的，正则里的 \/ 会被吃掉
        if (link.indexOf('daily.zhihu.com/story/') >= 0 && zhihuStory) return zhihuStory;
        if (link.indexOf('daily.zhihu.com') >= 0 && kind !== 'topic') return zhihuDaily || { items: [], nextUrl: '' };
        if (link.indexOf('/recommend') >= 0 && kind !== 'topic') return zhihuRec || { items: [], nextUrl: '' };
        if (kind === 'topic') return zhihuTopic || { title: '（没有知乎问题页夹具）', content: '', replies: [] };
        return zhihuHot || { items: [], nextUrl: '' };
      }
      return kind === 'topic' ? (picked || Object.assign({
      title: titles[0],
      node: '讨论',
      author: 'wshhxx',
      time: '2026-11-26 09:12',
      content: '<p>这里只是版式预览用的占位正文。</p><img src="../renderer/logos/4d4y.png" alt="示例配图"><p>配图下面还有一段文字，用来检查大图浮层的层级。</p>',
      replies: [
        { author: 'kernel', time: '09:18', floor: '2', content: '<p>同感。原生窗口在小机器上确实轻，但排版和国际化要自己啃。</p>' },
        {
          author: 'lemon',
          time: '09:24',
          floor: '3',
          replyTo: '2',
          // 引用块由 parser 归一后就是这个形状（.q / .q-h / .q-b），这里直接写成品
          content:
            '<div class="q"><div class="q-h">引用 @kernel</div><div class="q-b"><p>同感。原生窗口在小机器上确实轻，但排版和国际化要自己啃。</p></div></div>' +
            '<p>关键是内存条价格，Electron 一开就是三四百兆。</p>'
        },
        {
          author: 'amber',
          time: '09:47',
          floor: '4',
          replyTo: '1',
          content:
            '<div class="q"><div class="q-h">引用 @wshhxx</div><div class="q-b">' +
            '<p>这里只是版式预览用的占位正文。</p>' +
            '<p>这一层把被引用的原文整段摊开，用来检查长引用默认收起、底部渐隐和「展开引用」按钮。</p>' +
            '<p>再补一段，确保高度一定超过四行：引用原文往往不止一两句话，长贴里甚至会整段复述前文。</p>' +
            '<p>最后一段，让引用块明显超出折叠高度。</p></div></div>' +
            '<p>同意，日常刷论坛确实够用。</p>'
        },
        { author: 'wshhxx', time: '09:52', floor: '5', content: '<p>补一个结论放在最后。</p>' },
        {
          author: 'zeta',
          time: '10:03',
          floor: '6',
          content: '<p>问一句：这类客户端在 8G 内存的小机器上开十几个标签，会不会直接卡死？</p>'
        },
        {
          author: 'kappa',
          time: '10:07',
          floor: '7',
          replyTo: '6',
          content:
            '<div class="q"><div class="q-h">引用 @zeta</div><div class="q-b"><p>这类客户端在 8G 内存的小机器上开十几个标签，会不会直接卡死？</p></div></div>' +
            '<p>8G 有点紧，但只开两三个窗口没问题。</p>'
        },
        {
          author: 'sigma',
          time: '10:11',
          floor: '8',
          replyTo: '6',
          content: '<p>看你怎么用，纯看图多的楼确实会吃满。</p>'
        },
        {
          author: 'omega',
          time: '10:15',
          floor: '9',
          replyTo: '6',
          content: '<p>我 16G 都不太敢开太多，主要还是图片缓存。</p>'
        },
        {
          author: 'zeta',
          time: '10:19',
          floor: '10',
          replyTo: '9',
          content: '<p>那我先开着试试，卡了再回来反馈。</p>'
        }
      ]
    }, moreDemo ? { nextUrl: 'https://www.4d4y.com/forum/viewthread.php?tid=1&page=2', replyTotal: 11 } : {})) : (id === 'linuxdo' ? linuxList() : list('列表'));
    },
    // 4D4Y 模拟「登录了但拿不到昵称」的情况，界面应回退成「已登录」并说明原因
    profile: async (id) => (id === '4d4y' ? null : { name: 'wshhxx' }),
    // 虎扑楼中楼：预览页把抓下来的一份真实评论塞在 #hupucomments 里
    comments: async () => {
      const node = document.getElementById('hupucomments');
      if (!node || !node.textContent.trim()) return [];
      try { return JSON.parse(node.textContent); } catch (_) { return []; }
    },
    moreReplies: async () => {
      if (moreDemo) {
        return {
          replies: [
            { author: 'lambda', time: '10:22', floor: '11', content: '<p>第二页第一楼：翻页后接上来的回复。</p>' },
            { author: 'mu', time: '10:30', floor: '12', replyTo: '6', content: '<p>第二页第二楼：回第 6 楼的那条。</p>' }
          ],
          nextUrl: '',
          replyTotal: 11
        };
      }
      return { replies: [], nextUrl: '' };
    },
    warm: async () => {},
    openExternal: async () => {},
    authStatus: async () => true,
    login: async () => {},
    logout: async () => {},
    setTheme: () => {},
    onAuthChanged: () => {},
    // 自动更新：带 ?updater=1 才模拟「有新版本」，免得每张预览图都挂着胶囊
    version: async () => '1.1.37',
    checkUpdate: async () =>
      new URLSearchParams(location.search).get('updater') === '1'
        ? {
            current: '1.1.37',
            latest: '1.1.38',
            hasUpdate: true,
            size: 104993623,
            source: 'github',
            notes: '适配 760 最小窗口到 4K：窄窗口收紧顶栏与页边距，大屏卡片、图标与字号按档放大。',
            dir: 'C:/Users/demo/AppData/Roaming/forum-client/updates'
          }
        : { current: '1.1.37', latest: '1.1.37', hasUpdate: false },
    installUpdate: async () => ({ ok: true, version: '1.1.38' }),
    onUpdateFound: () => {},
    onUpdateProgress: () => {}
  };
})();
</script>
`;

let realTopicBlock = '';
try {
  const realTopic = JSON.parse(fs.readFileSync(path.join(root, 'test/topic-real.json'), 'utf8'));
  realTopicBlock =
    '<script type="application/json" id="realtopic">' +
    JSON.stringify(realTopic).replace(/<\/script/gi, '<\\/script') +
    '</script>';
} catch (_) {
  // 没抓过真实话题就退回占位正文
}

try {
  const hupu = fs.readFileSync(path.join(root, 'test/hupu-topic-real.json'), 'utf8');
  realTopicBlock +=
    '<script type="application/json" id="hupurealtopic">' +
    hupu.replace(/<\/script/gi, '<\\/script') +
    '</script>';
} catch (_) {
  // 没有虎扑夹具时 real=hupu 会退回占位正文
}

try {
  const comments = fs.readFileSync(path.join(root, 'test/hupu-comments-real.json'), 'utf8');
  realTopicBlock +=
    '<script type="application/json" id="hupucomments">' +
    comments.replace(/<\/script/gi, '<\\/script') +
    '</script>';
} catch (_) {
  // 没有评论夹具就不注入，点「N 条评论」会走到空列表
}

try {
  const video = fs.readFileSync(path.join(root, 'test/hupu-video-topic.json'), 'utf8');
  realTopicBlock +=
    '<script type="application/json" id="hupuvideotopic">' +
    video.replace(/<\/script/gi, '<\\/script') +
    '</script>';
} catch (_) {
  // 没有视频夹具时 real=hupuvideo 退回普通虎扑夹具
}

try {
  const link = fs.readFileSync(path.join(root, 'test/hupu-link-topic.json'), 'utf8');
  realTopicBlock +=
    '<script type="application/json" id="hupulinktopic">' +
    link.replace(/<\/script/gi, '<\\/script') +
    '</script>';
} catch (_) {
  // 没有外链视频夹具时 real=hupulink 退回普通虎扑夹具
}

// 知乎夹具（由 test/zhihu-fixtures.js 抓取落盘）
for (const [file, id] of [
  ['test/zhihu-hot.json', 'zhihuhot'],
  ['test/zhihu-topic.json', 'zhihutopic'],
  ['test/zhihu-rec.json', 'zhihurec'],
  ['test/zhihu-daily.json', 'zhihudaily'],
  ['test/zhihu-daily-story.json', 'zhihustory']
]) {
  try {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    realTopicBlock +=
      `<script type="application/json" id="${id}">` + text.replace(/<\/script/gi, '<\\/script') + '</script>';
  } catch (_) {
    // 没有夹具时预览页会走「没有知乎夹具」的占位
  }
}

let html = source
  .replace('./style.css', '../renderer/style.css')
  .replace('./url-keys.js', '../renderer/url-keys.js')
  .replace('<script src="./app.js"></script>', `${realTopicBlock}<script>
  (function () {
    var t = new URLSearchParams(location.search).get('theme');
    if (t) { try { localStorage.setItem('forum-client:theme', t); } catch (_) {} }
    var recent = new URLSearchParams(location.search).get('recent');
    if (recent) { try { localStorage.setItem('forum-client:last-forum', recent); } catch (_) {} }
  })();
</script>
${mock}<script src="../renderer/app.js"></script>
<script>
  (function () {
    var view = new URLSearchParams(location.search).get('view') || 'hall';
    var theme = new URLSearchParams(location.search).get('theme');
    if (theme) {
      document.documentElement.dataset.theme = theme;
      document.body.dataset.theme = theme;
    }
    setTimeout(function () {
      // renderer 里的函数是模块私有的，预览只能走真实点击路径
      var clickCard = function (id) {
        var card = document.querySelector('.forum-card[data-forum-id="' + id + '"]');
        if (card) card.click();
        return !!card;
      };
      if (view === 'list') clickCard('hupu');
      if (view === 'linuxdo') clickCard('linuxdo');
      if (view === 'discovery') window.selectForum('4d4y');
      if (view === 'panel') { window.selectForum('v2ex'); setTimeout(window.toggleForumPanel, 260); }
      if (view === 'night') { window.selectForum('nga'); }
      if (view === 'search') {
        window.selectForum('v2ex');
        setTimeout(function () {
          window.openSearch();
          var input = document.getElementById('searchInput');
          input.value = new URLSearchParams(location.search).get('q') || '求';
          input.dispatchEvent(new Event('input'));
        }, 420);
      }
      if (view === 'topic' || view === 'lightbox') {
        window.selectForum('4d4y');
        setTimeout(function () { window.go('https://example.com/t/0', 'topic'); }, 380);
        if (view === 'lightbox') {
          setTimeout(function () {
            var img = document.querySelector('.article img');
            if (img) img.click();
          }, 900);
        }
      }
      if (view === 'realtopic') {
        clickCard('linuxdo');
        // 走真实路径：点列表里的第一行进详情
        setTimeout(function () {
          var rows = document.querySelectorAll('.row');
          var target = null;
          for (var i = 0; i < rows.length; i++) {
            if (!rows[i].querySelector('.pin')) { target = rows[i]; break; }
          }
          (target || rows[0] || { click: function () {} }).click();
        }, 500);
      }
      if (view === 'hupu') {
        clickCard('hupu');
        setTimeout(function () {
          window.go('https://bbs.hupu.com/644135998.html', 'topic');
        }, 380);
      }
      if (view === 'zhihu') clickCard('zhihu');
      if (view === 'zhihu-rec') {
        clickCard('zhihu');
        setTimeout(function () {
          window.go('https://www.zhihu.com/recommend', 'list');
        }, 380);
      }
      if (view === 'zhihu-daily') {
        clickCard('zhihu');
        setTimeout(function () {
          window.go('https://daily.zhihu.com/', 'list');
        }, 380);
      }
      if (view === 'zhihu-story') {
        clickCard('zhihu');
        setTimeout(function () {
          var node = document.getElementById('zhihustory');
          var url = 'https://daily.zhihu.com/story/9794344';
          try { url = JSON.parse(node.textContent).url || url; } catch (_) {}
          window.go(url, 'topic');
        }, 380);
      }
      if (view === 'zhihu-topic') {
        clickCard('zhihu');
        setTimeout(function () {
          var json = document.getElementById('zhihutopic');
          var url = 'https://www.zhihu.com/question/2110045059974426625';
          try { url = JSON.parse(json.textContent).url || url; } catch (_) {}
          window.go(url, 'topic');
        }, 380);
      }
      if (view === 'hall') {
        var cards = [].slice.call(document.querySelectorAll('.forum-card'));
        document.title = 'H=' + cards.map(function (c) {
          var r = c.getBoundingClientRect();
          return Math.round(r.height) + '@' + Math.round(r.top);
        }).join(' ');
      }
      if (view === 'settings') {
        var setBtn = document.querySelector('.hall-settings');
        if (setBtn) setBtn.click();
      }
      if (view === 'tabs') {
        var v2 = document.querySelector('.forum-card[data-forum-id="v2ex"]');
        if (v2) v2.click();
        setTimeout(function () {
          var btn = document.getElementById('tabManageBtn');
          if (btn) btn.click();
        }, 420);
      }
      if (view === 'add' || view === 'add-result') {
        var addBtn = document.querySelector('.hall-add');
        if (addBtn) addBtn.click();
        if (view === 'add-result') {
          setTimeout(function () {
            var input = document.getElementById('addUrl');
            input.value = 'https://forum.example.org';
            document.getElementById('addForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          }, 160);
        }
      }
    }, 600);
  })();
</script>`);

fs.writeFileSync(path.join(root, 'test/preview-app.html'), html, 'utf8');
console.log('preview written:', path.join(root, 'test/preview-app.html'));
