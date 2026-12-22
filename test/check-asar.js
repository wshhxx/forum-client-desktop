'use strict';

// 核对打包产物里确实是新代码（asar 内部路径用反斜杠）。
const asar = require('@electron/asar');
const root = process.argv[2] || 'dist/win-unpacked/resources/app.asar';
const read = (p) => asar.extractFile(root, p.split('/').join('\\')).toString();

const adapter = read('src/adapters/4d4y.js');
const v2ex = read('src/adapters/v2ex.js');
const css = read('renderer/style.css');
const parser = read('src/services/parser.js');
const app = read('renderer/app.js');
const urlKeys = read('renderer/url-keys.js');
const main = read('src/main.js');

const checks = {
  '适配器 divider 规则': /divider: \{ selector: '#threadlist tbody'/.test(adapter),
  '解析器 collectRows': /function collectRows/.test(parser),
  '4D4Y 图标铺满底框': /\.card-logo img\[src\*='4d4y'\] \{[\s\S]{0,140}max-width: 114px/.test(css),
  '4D4Y 容器去底色': /\.card-logo:has\(> img\[src\*='4d4y'\]\),?[\s\S]{0,140}background: transparent/.test(css),
  '4D4Y 图标已重绘': (() => {
    try {
      const png = asar.extractFile(root, 'renderer\\logos\\4d4y.png');
      return png.readUInt32BE(16) === 448 && png.readUInt32BE(20) === 141;
    } catch (_) {
      return false;
    }
  })(),
  '底板 36px': /height: 36px/.test(css),
  '启动进大厅': /openHall\(\);\s*\}\s*$|lastForumId = localStorage[\s\S]{0,120}openHall\(\);/.test(app),
  '不再自动进上次论坛': !/const first = adapters\.find\(\(item\) => item\.id === saved\)/.test(app),
  '大厅预选最近卡片': /if \(recent >= 0\) focusHallCard\(recent\)/.test(app),
  '回车兜底': /const target = card \? card\.dataset\.forumId : lastForumId;/.test(app),
  '大厅收起死按钮': /#chrome\.is-hall #back,[\s\S]{0,120}#chrome\.is-hall #external/.test(css),
  'DoH 并发解析': /const rules = \(await Promise\.all\(tasks\)\)\.filter\(Boolean\)/.test(main),
  // 本轮：大图浮层 / 标题过滤 / 卡片登录 / 顶栏层级
  '大图浮层函数': /function openLightbox/.test(app) && /class="viewer hidden"/.test(read('renderer/index.html')),
  '图片优先于链接': /图片优先于链接/.test(app),
  '模糊匹配': /function fuzzyHit/.test(app),
  '过滤入口与计数': /id="searchInput"/.test(read('renderer/index.html')) && /searchCount/.test(app),
  '卡片登录按钮': /class="card-login"/.test(app) && /\.card-login \{/.test(css),
  '卡片改为 div': /<div class="forum-card[^"]*" role="button"/.test(app),
  '顶栏层级-胶囊底色': /color-mix\(in srgb, var\(--forum\) 8%, var\(--surface\)\)/.test(css),
  '标签栏发丝线': /padding-top: 10px;\s*border-top: 1px solid var\(--line-soft\)/.test(css),
  // 本轮：顶栏字号对齐 / 置顶胶囊 / 楼主标记 / 下一页实线
  // 大厅按钮已从左上角挪到右上角工具组（见 v1.1.4）
  '大厅按钮在右侧': /<span class="divider hall-sep"><\/span>\s*<button id="hallBtn"/.test(read('renderer/index.html')),
  '大厅按钮 32px': /\.hall-btn \{[\s\S]{0,320}height: 32px/.test(css),
  '大厅按钮窄窗收字': /@media \(max-width: 1024px\)[\s\S]{0,200}\.hall-btn span/.test(css),
  '浏览器图标是小写 e': /class="ext-icon"><path d="M14\.7 19\.5A8 8/.test(read('renderer/index.html')),
  // 列表行不再挂 title：鼠标停上去不该弹出原生 tooltip 盖住列表（v1.1.5）
  '列表行无 title': !/<button class="row[\s\S]{0,200}?title="\$\{escapeHtml\(item\.title\)\}"/.test(app),
  // V2EX 翻页要跟着当前板块走（?tab=xxx / /go/节点 / /recent），不能固定成 /recent
  'v2ex 翻页按 p 参数': /pageParam: 'p'/.test(v2ex) && !/template: '\/recent\?p=\{page\}'/.test(v2ex),
  '解析器支持 pageParam': /rule\.pageParam/.test(parser),
  '置顶行胶囊可见': /\.row\.is-pinned \.replies/.test(css),
  '回复数等宽': /min-width: 46px/.test(css),
  '楼主徽标': /reply-op/.test(app) && /\.reply-op \{/.test(css),
  '下一页实线': /\.more \{[\s\S]{0,320}border: 1px solid var\(--line\)/.test(css),
  '中文界面字体': /"Microsoft YaHei UI"/.test(css),
  // linux.do：Chromium 通道 + ECH
  'linuxdo 适配器': /network: 'chromium'/.test(read('src/adapters/linuxdo.js')),
  'linuxdo 在索引里': /require\('\.\/linuxdo'\)/.test(read('src/adapters/index.js')),
  'linuxdo 图标': asar.listPackage(root).some((p) => /logos[\\/]linuxdo\.png$/.test(p)),
  'Discourse 列表转接口': /latest\|top\|new\|unread\|hot\|c\\\//.test(read('src/services/discourse.js')),
  '分类名映射': /nodeNames/.test(read('src/adapters/linuxdo.js')),
  'Chromium 抓取通道': /function chromiumFetch/.test(read('src/services/fetcher.js')),
  '静默重试': /attempt < 3; attempt\+\+/.test(read('src/services/fetcher.js')),
  'secure DoH': /secureDnsMode: 'secure'/.test(read('src/services/secure-dns.js')),
  'ECH 预热': /function warmChromiumSites/.test(main),
  'DoH 端点白名单': /function secureServers/.test(read('src/services/doh.js')),
  // 本轮：DoH 只对 linux.do 生效
  '解析器按站切换': /function scopeSecureDns/.test(main) && /secureDns\.enter\(\)/.test(main),
  '离开即回系统 DNS': /secureDnsMode: 'off'/.test(read('src/services/secure-dns.js')),
  '后台核验不留常开': /function withSecureDns/.test(main),
  '大厅不占 DoH': /大厅不属于任何一个论坛/.test(main),
  // 本轮：正文配图外壳 / 看图层类名冲突 / 大厅拖动排序
  '看图层用 id 选择器': /#lightbox \{/.test(css) && !/^\.lightbox \{/m.test(css),
  '正文配图外壳已拆': /lightbox-wrapper/.test(read('src/services/parser.js')) && /\.meta'\)\.remove\(\)/.test(read('src/services/parser.js')),
  '配图描边': /\.article img,[\s\S]{0,200}box-shadow: 0 0 0 1px var\(--line\)/.test(css),
  '大厅可拖动排序': /draggable="true"/.test(app) && /function saveCurrentOrder/.test(app),
  '排序可持久化': /forum-client:order/.test(app) && /function applySavedOrder/.test(app),
  // 本轮：V2EX「最热」靠底部「更多新主题」翻页（?tab=hot&p=2 服务端不认）
  '最热板块单独翻页规则': /id: 'hot'[\s\S]{0,320}next: \{ url: '\/recent\?p=2' \}/.test(v2ex),
  '板块级 next 覆盖': /function nextRuleFor/.test(parser) && /nextRuleFor\(adapter, pageUrl\)/.test(parser),
  '固定地址翻页': /if \(rule\.url\) return absolute\(rule\.url, pageUrl\)/.test(parser),
  '板块高亮反查优先': /const hit = allTabsOf\(adapter\)\.find/.test(app) && !/const hit = tabId \? null :/.test(app),
  // 本轮：linux.do 补齐热门/排行榜/网盘资源/精华神帖/原创
  'linuxdo 热门与排行榜': /id: 'hot', label: '热门'/.test(read('src/adapters/linuxdo.js')) &&
    /id: 'top', label: '排行榜'/.test(read('src/adapters/linuxdo.js')),
  'linuxdo 二级分类网盘资源': /id: 'cloud', label: '网盘资源'[\s\S]{0,120}cloud-asset\/94/.test(read('src/adapters/linuxdo.js')),
  'linuxdo 标签板块': /tag\/精华神帖/.test(read('src/adapters/linuxdo.js')) && /tag\/原创/.test(read('src/adapters/linuxdo.js')),
  '网盘资源分类名映射': /94: '网盘资源'/.test(read('src/adapters/linuxdo.js')),
  '标签栏单行滚动': /flex-wrap: nowrap/.test(css) && /\.tabs \{[\s\S]{0,400}overflow-x: auto/.test(css),
  '标签栏滚轮横向': /ui\.tabs\.scrollLeft \+= event\.deltaY/.test(app),
  '当前板块滚进视野': /activeButton\.scrollIntoView\(\{ block: 'nearest', inline: 'nearest' \}\)/.test(app),
  // 本轮：板块标签可拖动排序，每个论坛各存一份
  '板块可拖动排序': /ui\.tabs\.addEventListener\('pointerdown'/.test(app) && /function saveTabOrder/.test(app),
  '板块顺序按论坛存': /forum-client:tabs:/.test(app) && /TAB_ORDER_PREFIX \+ adapter\.id/.test(app),
  '拖完忽略那次点击': /tabDragEndedAt < 250/.test(app),
  '板块拖动视觉': /\.tab\.dragging \{/.test(css) && /\.tabs\.is-reordering \{/.test(css),
  // 本轮：进入论坛默认打开排序后的第一个板块
  '默认板块取排序首位': /function entryUrl\(found\)/.test(app) && /go\(entryUrl\(found\), 'list'\)/.test(app),
  '没排过序仍走站点首页': /if \(!hasTabCustomization\(found\.id\)\) return found\.homeUrl/.test(app),
  '未登录跳过需登录板块': /item\.authOnly && !loggedIn/.test(app),
  // 本轮：其它论坛也显示账号名（各站昵称来源不同）
  '昵称解析独立成服务': /require\('\.\/services\/profile'\)/.test(main) && /function resolveProfile/.test(read('src/services/profile.js')),
  '支持接口型昵称': /if \(conf\.json\)/.test(read('src/services/profile.js')) && /function pickPath/.test(read('src/services/profile.js')),
  'NGA 昵称接口带 uid': /__lib=ucp&__act=get&uid=\{uid\}/.test(read('src/adapters/nga.js')) && /uidCookie: 'ngaPassportUid'/.test(read('src/adapters/nga.js')),
  '虎扑昵称走红点接口': /pcmapi\/pc\/space\/v1\/getReddot/.test(read('src/adapters/hupu.js')) && /data\.userInfo\.username/.test(read('src/adapters/hupu.js')),
  '4D4Y 资料页可达': /profile: \{[^}]{0,300}forumdisplay\.php\?fid=7/.test(read('src/adapters/4d4y.js')),
  '按钮文字不当昵称': /NOT_A_NAME/.test(read('src/services/profile.js')),
  // 本轮：观看历史（跨论坛、可回访、按天分组）
  '观看历史按钮': /id="histBtn"/.test(read('renderer/index.html')) && /id="histPanel"/.test(read('renderer/index.html')),
  '历史面板样式': /\.hist-panel \{/.test(css) && /\.hist-row:hover \.hist-del/.test(css),
  '打开帖子即记录': /recordView\(url, data\)/.test(app) && /function recordView/.test(app),
  '同一帖只留一条': /viewLog\.filter\(\(item\) => item\.url !== key\)/.test(app),
  '翻页地址归一': /function historyKey/.test(app) && /searchParams\.delete\('p'\)/.test(app),
  '历史按天分组': /function dayLabel/.test(app) && /class="hist-day"/.test(app),
  '跨论坛直达帖子': /selectForum\(found\.id, \{ url: entry\.url, kind: 'topic' \}\)/.test(app),
  '直达后仍可后退': /historyStack = \[\{ url: entryUrl\(found\), kind: 'list', scroll: 0 \}\]/.test(app),
  '清空需点两下': /classList\.contains\('armed'\)/.test(app) && /确认清空/.test(app),
  '大厅保留历史按钮': /#chrome\.is-hall #back,[\s\S]{0,160}#chrome\.is-hall #external \{\s*display: none;/.test(css),
  // 本轮：右键菜单（复制/粘贴/全选）+ 选中高亮 + 链接不接管窗口
  '右键菜单已接上': /attachContextMenu\(mainWindow\)/.test(main) && /webContents\.on\('context-menu'/.test(main),
  '菜单项是纯数据': /require\('\.\/services\/context-menu'\)/.test(main) && /function buildContextMenu/.test(read('src/services/context-menu.js')),
  '整篇复制带出处': /function articleText/.test(read('src/services/context-menu.js')) && /复制整篇正文/.test(read('src/services/context-menu.js')),
  '右键落点限定正文': /document\.elementFromPoint/.test(main) && /detail\.contains\(hit\)/.test(main),
  'mediaType 的 none 当空': /params\.mediaType !== 'none'/.test(read('src/services/context-menu.js')),
  '链接不接管窗口': /attachNavigationGuard\(mainWindow\)/.test(main) && /'will-navigate'/.test(main) && /setWindowOpenHandler/.test(main),
  '选中高亮可见': /::selection \{\s*background: color-mix\(in srgb, var\(--accent\) 28%, var\(--surface\)\)/.test(css),
  '拖选文字不误点': /刚在正文里拖选过一段/.test(app) && /刚在标题上拖选过一段/.test(app),
  // 本轮：收藏（详情页星标 + 跨论坛书架）
  '收藏按钮与面板': /id="bmBtn"/.test(read('renderer/index.html')) && /id="bmPanel"/.test(read('renderer/index.html')),
  '收藏存本地': /forum-client:bookmarks/.test(app) && /function saveBookmarks/.test(app),
  '收藏与历史同归一': /function bookmarkOf[\s\S]{0,160}historyKey\(url\)/.test(app),
  '虎扑分页归一': urlKeys.includes('hupu\\.com$/i.test(parsed.hostname)'),
  '详情页星标': /class="detail-star/.test(app) && /function paintDetailStar/.test(app),
  '星标收进去有回执': /star-bump/.test(css) && /classList\.add\('bump'\)/.test(app),
  '收藏按论坛分组': /class="hist-day bm-day"/.test(app) && /groups\.sort\(\(a, b\) => b\.items\[0\]\.time/.test(app),
  '收藏可搜索': /id="bmInput"/.test(read('renderer/index.html')) && /function renderBookmarks/.test(app),
  '清空收藏也点两下': /function clearBookmarks[\s\S]{0,160}armed/.test(app),
  '大厅保留收藏按钮': /#chrome\.is-hall #back,[\s\S]{0,160}#chrome\.is-hall #external \{\s*display: none;/.test(css),
  // 顶栏那个「+」只是打开一个要手写 JSON 的目录，点了等于没反应，已撤掉
  '顶栏无添加论坛按钮': !read('renderer/index.html').includes('id="addForum"') && !app.includes('openConfig'),
  // 引用块（回复层级）：parser 归一 + 前端折叠 + 跳楼
  '引用块归一': /function normalizeQuotes/.test(parser) && /class="q-b"/.test(parser),
  '虎扑取引用容器': /pick: 'outer'/.test(read('src/adapters/hupu.js')),
  'seo 副本被清': /\$\('\.seo-dom'\)\.remove\(\)/.test(parser),
  '长引用可收起': /function foldQuotes/.test(app) && /\.q\.is-folded \.q-b/.test(css),
  '回复可跳楼': /class="reply-to"/.test(app) && /function jumpToFloor/.test(app) && /replyTo: post\.reply_to_post_number/.test(read('src/services/discourse.js')),
  // 楼中楼：数据层算关系，渲染层收进父楼
  '引用关系归一': /function linkReplies/.test(parser) && /function quoteRef/.test(parser),
  'Discuz 引用按作者时间': /原帖由[\s\S]{0,60}发表/.test(parser),
  '虎扑补楼层序号': /replySeq: true/.test(read('src/adapters/hupu.js')) && /config\.replySeq/.test(parser),
  '子回复挂父层': /function buildReplyTree/.test(app) && /class="reply-kids"/.test(app),
  '子回复可收起': /function setReplyFold/.test(app) && /\.reply-kids \.reply-kids \.reply-kids/.test(css),
  '跳楼前先展开': /function revealFloor/.test(app),
  // 虎扑详情改读站点数据 + 楼中楼点开才拉
  '虎扑详情走数据源': /hupuTopic\.parseTopic/.test(main) && read('src/services/hupu-topic.js').includes('__NEXT_DATA__'),
  '虎扑楼层去重': /function mergeRows/.test(read('src/services/hupu-topic.js')),
  '虎扑评论走接口': /forum:hupu-comments/.test(main) && /api\/v2\/reply\/reply/.test(read('src/services/hupu-topic.js')) && /maxpid=\$\{maxpid\}/.test(read('src/services/hupu-topic.js')),
  '评论入口懒加载': /class="reply-comments/.test(app) && /function openComments/.test(app),
  // 楼中楼默认收起，点「展开 N 条回复」才看；标题右侧有总开关
  '子回复默认收起': /class="reply-kids"\$\{nestedOpen \? '' : ' hidden'\}/.test(app) && /\$\{nestedOpen \? '收起' : '展开'\} \$\{kids\.length\} 条回复/.test(app),
  '楼中楼可一键开合': /function setAllFolds/.test(app) && /class="replies-fold-all/.test(app),
  '展开态重画不丢': /const openNested = new Set\(\)/.test(app) && /openNested\.add\(key\)/.test(app),
  '收起态看得出能点': /\.reply-fold:not\(\.is-open\)/.test(css),
  // 从历史里直接打开 /tid-2.html 时楼号要从 22 起，不能又当 2 楼
  '楼号按页推算': /baseFloor/.test(read('src/services/hupu-topic.js')) && /floorBase/.test(read('src/services/hupu-topic.js')),
  '追加按时间重排': /merged\.sort/.test(app) && /floorByKey/.test(app),
  // 置顶帖折叠：默认收起，搜索时自动展开，键盘也能开合
  '置顶可折叠': /class="pin-fold/.test(app) && /function togglePins/.test(app),
  '置顶折叠态可记': /forum-client:pins-open/.test(app),
  '置顶不挡搜索': /pinsOpen \|\| Boolean\(keyword\)/.test(app),
  '置顶折叠区不漏行': /\.pin-rows\[hidden\]/.test(css),
  '置顶条可键盘操作': /\.pin-fold\.focused/.test(app),
  // 正文视频：虎扑主楼视频要自己拼播放器，站外视频换成卡片，iframe 不放进来
  '虎扑主楼视频可播': /function videoBlock/.test(read('src/services/hupu-topic.js')) && /data-alt=/.test(read('src/services/hupu-topic.js')),
  '外链视频换封面卡': /function externalVideoBlock/.test(read('src/services/hupu-topic.js')) && /class="video-link"/.test(read('src/services/hupu-topic.js')),
  'iframe 播放器变卡片': /VIDEO_SITES/.test(parser) && /video-embed/.test(parser),
  'video 去自动播补控件': /delete attrs\.autoplay/.test(parser) && /controls/.test(parser),
  '竖屏视频按比例收窄': /--ar:/.test(read('src/services/hupu-topic.js')) && /max-width: calc\(68vh \* var\(--ar/.test(css),
  '视频过期地址有兜底': /video\[data-alt\]/.test(app),
  // 知乎：热榜走站内接口，问题页在隐藏窗口过 JS 挑战后取 DOM
  '知乎适配器已内置': /id: 'zhihu'/.test(read('src/adapters/zhihu.js')) && /require\('\.\/zhihu'\)/.test(read('src/adapters/index.js')),
  '知乎热榜走接口': /topstory\/hot-lists\/total/.test(read('src/services/zhihu.js')),
  '知乎问题页渲染解析': /QuestionHeader-title/.test(read('src/services/zhihu.js')) && /scrollPasses: 4/.test(read('src/services/zhihu.js')),
  '知乎长正文先点开': /expandText: \['显示全部', '阅读全文'\]/.test(read('src/services/zhihu.js')) && /expandText/.test(read('src/services/browser-render.js')),
  '知乎登录按 z_c0': /cookiePattern: '\^z_c0\$'/.test(read('src/adapters/zhihu.js')),
  '知乎登录窗加宽': /loginSize/.test(read('src/adapters/zhihu.js')) && /adapter\.loginSize/.test(main),
  '知乎走专属解析分支': /adapter\.id === 'zhihu'/.test(main) && /zhihu\.fetchTopic/.test(main),
  '赞同数徽标': /class="reply-votes"/.test(app) && /\.reply-votes \{/.test(css),
  '知乎叫回答不叫回复': /adapter\.id === 'zhihu' \? '回答' : '回复'/.test(app),
  '知乎图标铺满底框': /\.card-logo img\[src\*='zhihu'\] \{[\s\S]{0,120}max-width: 36px/.test(css) && /\.card-logo:has\(> img\[src\*='zhihu'\]\)/.test(css),
  '知乎图标用 152px PNG': /logo: 'logos\/zhihu\.png'/.test(read('src/adapters/zhihu.js')) && (() => {
    try {
      const png = asar.extractFile(root, 'renderer\\logos\\zhihu.png');
      return png.readUInt32BE(16) === 152 && png.readUInt32BE(20) === 152;
    } catch (_) {
      return false;
    }
  })(),
  '点不开的评论数只当文字': /const canLoadComments = Boolean\(adapter && adapter\.id === 'hupu'\)/.test(app) && /\.reply-comment-count \{/.test(css),
  '未登录给登录入口': /class="reply-login-hint"/.test(app) && /\.reply-login-hint \{/.test(css),
  // 知乎三个板块：热榜（榜单接口）/ 推荐（推荐流，可翻页）/ 日报（独立站点）
  '知乎三个板块': /id: 'recommend', label: '推荐'/.test(read('src/adapters/zhihu.js')) && /id: 'daily', label: '日报'/.test(read('src/adapters/zhihu.js')),
  '知乎推荐走推荐流': /topstory\/recommend/.test(read('src/services/zhihu.js')) && /session_token/.test(read('src/services/zhihu.js')),
  '知乎推荐可翻页': /function nextRecommendUrl/.test(read('src/services/zhihu.js')) && /function recommendApiUrl/.test(read('src/services/zhihu.js')),
  '知乎日报走日报接口': /news-at\.zhihu\.com\/api\/4\/news/.test(read('src/services/zhihu.js')) && /function parseDailyStory/.test(read('src/services/zhihu.js')),
  '日报按日期往前翻': /function previousDay/.test(read('src/services/zhihu.js')) && /before=/.test(read('src/services/zhihu.js')),
  '日报正文不留回答数': /noReplies: true/.test(read('src/services/zhihu.js')) && /const noReplies = Boolean\(data\.noReplies\)/.test(app),
  '缺回帖数时右列留空': /item\.replies === null/.test(app) && /\.replies:empty \{/.test(css),
  // 自动更新：更新目录扫描 + 静默安装 + 顶栏胶囊
  '更新器已内置': /function compareVersion/.test(read('src/services/updater.js')) && /forum:update-check/.test(main),
  '更新目录按文件名取版本': /ForumClient-\$\{info\.latest\}-x64\.exe/.test(read('src/services/updater.js')),
  '静默安装并自动拉起': /'\/S', '--force-run'/.test(read('src/services/updater.js')),
  '启动后自动查更新': /forum:update-found/.test(main) && /onUpdateFound/.test(read('src/preload.js')),
  '顶栏更新胶囊': /id="updateChip"/.test(read('renderer/index.html')) && /\.update-chip \{/.test(css),
  '升级沿用原安装位置': (() => {
    try {
      const nsh = require('fs').readFileSync(require('path').join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
      return /customInit/.test(nsh) && /Software\\forum-client/.test(nsh) && /InstallLocation/.test(nsh);
    } catch (_) {
      return false;
    }
  })(),
  '安装前按文件锁判断是否在跑': (() => {
    try {
      const nsh = require('fs').readFileSync(require('path').join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
      return !/FIND_PROCESS/.test(nsh) && /FileOpen \$9/.test(nsh) && /resources\\app\.asar/.test(nsh);
    } catch (_) {
      return false;
    }
  })(),
  '老卸载器失败不中断安装': (() => {
    try {
      const nsh = require('fs').readFileSync(require('path').join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
      return /!macro customUnInstallCheck\b/.test(nsh) && /!macro customUnInstallCheckCurrentUser\b/.test(nsh);
    } catch (_) {
      return false;
    }
  })(),
  // 本轮：已读状态在刷新后丢失
  '地址归一模块已打进来': /function normalizeTopicUrl/.test(read('renderer/url-keys.js')) &&
    /<script src="\.\/url-keys\.js"><\/script>/.test(read('renderer/index.html')),
  '已读/历史/收藏共用归一': /function topicKey\(url\) \{\s*return normalizeTopicUrl\(url, location\.href\);/.test(app) &&
    /function historyKey\(url\) \{\s*return normalizeTopicUrl\(url, location\.href\);/.test(app),
  '老已读数据载入时迁移': /function loadReadMap/.test(app) && /migrated\[forumId\] = next/.test(app),
  'R 键刷新跳过缓存': /key === 'r' \|\| key === 'R'[\s\S]{0,220}fresh: true/.test(app),
  '点当前板块即刷新': /const refresh = button\.classList\.contains\('active'\)/.test(app) && /fresh: refresh/.test(app),
  // 本轮：详情页只看得到第一页回复
  '4D4Y 详情回复分页': /topic: \{[\s\S]*?next: \{[\s\S]*?selector: '\.pages a\.next'[\s\S]*?pageParam: 'page'[\s\S]*?pageSize: 49/.test(read('src/adapters/4d4y.js')),
  'V2EX 详情回复分页': /topic: \{[\s\S]*?next: \{[\s\S]*?pageParam: 'p'/.test(read('src/adapters/v2ex.js')),
  'NGA 详情回复分页': /topic: \{[\s\S]*?next: \{ selector: 'a\.nxt/.test(read('src/adapters/nga.js')),
  'Discourse 详情分页与追加': /function morePostsUrl/.test(read('src/services/discourse.js')) &&
    /function parseMore/.test(read('src/services/discourse.js')) &&
    /\/t\/\$\{topicId\}\.json\?page=/.test(read('src/services/discourse.js')),
  '更多回复覆盖全站': /adapter\.format === 'discourse'/.test(main) &&
    /adapter\.render === 'browser'[\s\S]{0,120}renderPage\(adapter, url, 'topic'\)/.test(main),
  '第 2 页不误删第一楼': /looksMain/.test(read('src/services/parser.js')) && /post1strow0/.test(read('src/services/parser.js')),
  '回复一律追加不整页翻': /adapter\.id !== 'zhihu'/.test(app) && /loadMoreFloors\(more\)/.test(app),
  // 本轮：自定义添加论坛（Discourse / Discuz! / RSS）
  '自定义论坛探测模块': /function tryDiscourse/.test(read('src/services/discover.js')) &&
    /function buildDiscuzAdapter/.test(read('src/services/discover.js')),
  '自定义论坛 RSS 解析': /function parseFeed/.test(read('src/services/feed.js')) &&
    /function parseTopic/.test(read('src/services/feed.js')),
  '主进程接入探测与增删': /ipcMain\.handle\('forum:discover'/.test(main) &&
    /ipcMain\.handle\('forum:add-adapter'/.test(main) &&
    /ipcMain\.handle\('forum:remove-adapter'/.test(main),
  'feed 格式走订阅解析': /adapter\.format === 'feed'/.test(main) && /feed\.parseFeed\(/.test(main),
  '自定义适配器可保存删除': /function saveUserAdapter/.test(read('src/adapters/index.js')) &&
    /function removeUserAdapter/.test(read('src/adapters/index.js')),
  '预加载暴露自定义接口': (() => {
    const preload = read('src/preload.js');
    return /discoverForum/.test(preload) && /addForum/.test(preload) && /removeForum/.test(preload);
  })(),
  '大厅添加论坛向导': /id="addModal"/.test(read('renderer/index.html')) &&
    /function openAddModal/.test(app) && /function confirmAddForum/.test(app) && /class="hall-add"/.test(app),
  '自定义卡片可移除': /class="card-del"/.test(app) && /\.card-del \{/.test(css),
  '弹窗与添加按钮样式': /\.hall-add \{/.test(css) && /\.modal-card \{/.test(css),
  // 本轮：所有论坛可移除、linux.do 内置代理可选、自定义站点图标
  '设置存储与内置隐藏恢复': /function hideBuiltinAdapter/.test(read('src/adapters/index.js')) &&
    /function restoreBuiltinAdapters/.test(read('src/adapters/index.js')) &&
    /linuxdoBuiltinProxy/.test(read('src/services/settings.js')),
  '所有论坛卡片都可移除': /data-del-id/.test(app) &&
    !/custom\s*\?\s*`<button class="card-del"/.test(app) &&
    /function removeForum\(/.test(app),
  '恢复内置与设置弹窗': /id="settingsModal"/.test(read('renderer/index.html')) &&
    /ipcMain\.handle\('forum:restore-forums'/.test(main) &&
    /ipcMain\.handle\('forum:set-setting'/.test(main),
  'linux.do 内置代理可关闭': /linuxdoBuiltinProxy/.test(read('src/adapters/index.js')) &&
    /doh: null/.test(read('src/adapters/index.js')),
  '自定义站点图标探测与下载': /function extractPageMeta/.test(read('src/services/discover.js')) &&
    /function fetchIconDataUrl/.test(read('src/services/discover.js')) &&
    /fetchIconDataUrl/.test(main),
  '管理与设置样式': /\.card-logo\.custom-icon \{/.test(css) && /\.switch \{/.test(css) && /\.hall-settings \{/.test(css),
  // 本轮：板块管理、GitHub 自动更新与大厅横幅、关闭最小化、阅读比例
  '板块管理弹窗与偏好存储': /id="tabsModal"/.test(read('renderer/index.html')) &&
    /function openTabsModal/.test(app) && /TAB_PREFS_PREFIX/.test(app) &&
    /function visibleTabsOf/.test(app) && /\.tabs-mgr-list \{/.test(css) && /id="tabManageBtn"/.test(read('renderer/index.html')),
  '自动更新接入 GitHub Releases': /releases\/latest/.test(read('src/services/updater.js')) &&
    /function parseRelease/.test(read('src/services/updater.js')) && /DEFAULT_REPO/.test(read('src/services/updater.js')) &&
    /source: 'github'/.test(read('src/services/updater.js')),
  '大厅主页更新横幅': /class="update-banner/.test(app) && /updateBannerHtml/.test(app) && /\.update-banner \{/.test(css) &&
    /function installPendingUpdate/.test(app) && /onUpdateProgress/.test(app),
  '关闭窗口最小化到托盘': /function createTray/.test(main) && /mainWindow\.hide\(\)/.test(main) &&
    /closeToTray/.test(main) && /id="setCloseToTray"/.test(read('renderer/index.html')) && /closeToTray/.test(read('src/services/settings.js')),
  '阅读页面比例可调': /--read-ratio/.test(css) && /--read-font-scale/.test(css) &&
    /function applyReadingPrefs/.test(app) && /id="setReadWidth"/.test(read('renderer/index.html')) && /readWidth/.test(read('src/services/settings.js')),
  // 本轮：自动更新更可靠（启动即查、失败重试、周期复查、设置里可关/手动查、GitHub 备用通道）
  '启动即查更新并可重试复查': /function scheduleAutoUpdate/.test(main) && /function runAutoUpdateCheck/.test(main) &&
    /UPDATE_MAX_RETRIES/.test(main) && /remoteTried/.test(main) && /autoUpdateEnabled/.test(main),
  '设置里可开关并手动检查更新': /id="setAutoUpdate"/.test(read('renderer/index.html')) && /id="setCheckUpdate"/.test(read('renderer/index.html')) &&
    /function toggleAutoCheckUpdate/.test(app) && /function runUpdateCheck/.test(app) && /function showUpdateInfo/.test(app) &&
    /autoCheckUpdate/.test(read('src/services/settings.js')) && /autoCheckUpdate/.test(main),
  'GitHub 备用通道（302 跳转）': /function parseLatestRedirect/.test(read('src/services/updater.js')) &&
    /function checkGitHubHtml/.test(read('src/services/updater.js')) && /redirect: 'manual'/.test(read('src/services/updater.js')) &&
    /parseLatestRedirect/.test(read('src/services/updater.js')),
  '设置更新分组样式': /\.set-ver \{/.test(css),
  // 本轮：Apple 视觉系统（macOS / SwiftUI）与一体式标题栏
  'Apple 设计令牌与主题': /--paper:\s+#f5f5f7/.test(css) && /--accent:\s+#0071e3/.test(css) &&
    /"SF Pro Text"/.test(css) && /html\[data-theme='night'\] \{[\s\S]*?--paper:\s+#161618/.test(css) &&
    /LEGACY_THEMES/.test(app),
  '默认主题 Apple 浅色': /id: 'apple'/.test(app) && /known = \{ apple: 1, night: 1, mint: 1, sepia: 1 \}/.test(read('renderer/index.html')) &&
    /localStorage\.getItem\(THEME_KEY\) \|\| 'apple'/.test(app),
  'Apple 组件视觉层': /\.forum-card \{[\s\S]*?border-radius: 20px/.test(css) && /\.switch\.on \{[\s\S]*?#34c759/.test(css) &&
    /\.set-range::-webkit-slider-thumb/.test(css) && /\.modal-card \{[\s\S]*?border-radius: 22px/.test(css) &&
    /--range-pct/.test(css) && /function syncRangeFill/.test(app),
  'Windows 一体式标题栏': /titleBarStyle: 'hidden'/.test(main) && /titleBarOverlay/.test(main) &&
    /setTitleBarOverlay/.test(main) && /integratedChrome/.test(read('src/preload.js')) &&
    /native-chrome/.test(app) && /\.native-chrome \.toolbar-row/.test(css),
  // 本轮：自定义论坛图标优化（启动补齐 / 重新抓取 / 选本地图片 / App 图标式展示）
  '自定义论坛图标自动补齐与刷新': /function fetchCustomLogo/.test(main) && /function backfillCustomLogos/.test(main) &&
    /ipcMain\.handle\('forum:refresh-icon'/.test(main) && /ipcMain\.handle\('forum:choose-icon'/.test(main) &&
    /refreshForumIcon/.test(read('src/preload.js')) && /onAdapterUpdated/.test(read('src/preload.js')) &&
    /function updateCustomIcon/.test(app),
  '设置里管理自定义论坛图标': /id="setCustomList"/.test(read('renderer/index.html')) && /id="setCustomHint"/.test(read('renderer/index.html')) &&
    /function renderSettingsCustomList/.test(app) && /\.set-custom-row \{/.test(css) && /\.set-icon-btn \{/.test(css),
  '自定义图标 App 式方形展示': /\.card-logo\.custom-icon \{[\s\S]*?width: 36px/.test(css) &&
    /\.card-mark,[\s\S]*?linear-gradient/.test(css) && /\.fp-mark\.fp-logo \{/.test(css) && /\.fp-mark\.fp-letter \{/.test(css),
  // 本轮：大厅卡片两栏网格排版（图标右侧完整陈列、不渐隐、除虎扑外左移 10px、「最近」进标题行）
  '大厅卡片两栏网格排版': /grid-template-columns: minmax\(0, 1fr\) 120px/.test(css) &&
    /\.card-name-text \{/.test(css) && /\.forum-card \.card-recent \{/.test(css) &&
    /\.forum-card \.card-recent \{[\s\S]*?position: static/.test(css) &&
    /<span class="card-name"><span class="card-name-text">/.test(app),
  '图标右侧对齐、虎扑不动其余左移': /\.forum-card > \.card-logo:not\(:has\(> img\[src\*='hupu'\]\)\) \{ translate: -10px 0; \}/.test(css) &&
    /width: 110px !important;/.test(css) && /\.forum-card::after \{ display: none; \}/.test(css) &&
    /\.forum-card > \.card-mark,[\s\S]*?translate: -10px 0;/.test(css),
  // 本轮：多分辨率适配（760 最小窗口 ~ 4K）
  '多分辨率断点齐全': /@media \(max-width: 1023px\)/.test(css) && /@media \(max-width: 920px\)/.test(css) &&
    /@media \(min-width: 1440px\)[\s\S]*?\.hall-grid \{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/.test(css) &&
    /@media \(min-width: 1800px\)/.test(css) && /@media \(min-width: 2200px\)/.test(css) &&
    /@media \(min-width: 3000px\)/.test(css) && /@media \(max-height: 800px\)/.test(css),
  '大屏卡片放大与多列栅格': /@media \(min-width: 1800px\)[\s\S]*?min-height: 184px/.test(css) &&
    /@media \(min-width: 1800px\)[\s\S]*?minmax\(0, 1fr\) 128px/.test(css) &&
    /@media \(min-width: 2200px\)[\s\S]*?grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/.test(css) &&
    /@media \(min-width: 3000px\)[\s\S]*?grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/.test(css),
  '窄窗顶栏收紧不溢出': /@media \(max-width: 920px\)[\s\S]*?\.account-name,[\s\S]*?display: none/.test(css) &&
    /@media \(max-width: 920px\)[\s\S]*?\.forum-btn \{[\s\S]*?max-width: 150px/.test(css),
  // 本轮：单实例运行 + 托盘图标清晰化
  '单实例锁与再次启动聚焦': /requestSingleInstanceLock/.test(main) && /app\.on\('second-instance'/.test(main) &&
    /pendingFocus/.test(main) && /flashFrame/.test(main) && /app\.quit\(\);\s*return;/.test(main),
  '托盘图标按倍率提供清晰 PNG': /function trayImage/.test(main) && /addRepresentation/.test(main) &&
    /tray-\$\{size\}\.png/.test(main) && /\[1, 16\]/.test(main) && /\[3, 48\]/.test(main),
  '托盘图标资源已打包': (() => {
    try {
      const p16 = asar.extractFile(root, 'build\\tray-16.png');
      const p32 = asar.extractFile(root, 'build\\tray-32.png');
      const ico = asar.extractFile(root, 'build\\icon.ico');
      return p16.readUInt32BE(16) === 16 && p32.readUInt32BE(16) === 32 && ico.readUInt16LE(4) >= 6;
    } catch (_) {
      return false;
    }
  })(),
  // 本轮：放大板块导航点击热区（27px → 34px）
  '板块导航热区放大到 34px': /\.tab \{[\s\S]{0,240}?height: 34px;[\s\S]{0,120}?padding: 0 14px;[\s\S]{0,160}?font-size: 13\.5px;/.test(css) &&
    /\.tab-manage \{[\s\S]{0,80}?width: 34px;[\s\S]{0,40}?height: 34px;/.test(css) &&
    /\.unread-chip \{[\s\S]{0,80}?height: 34px;/.test(css) &&
    /@media \(max-width: 920px\)[\s\S]*?\.tab \{[\s\S]{0,40}?padding: 0 11px;/.test(css),
  // 本轮：选中文字后不再吞掉展开/收起等点击
  '选中文字后仍可点展开/收起': /selectionBeforePress/.test(app) && /function isDragSelectionEnd/.test(app) &&
    /if \(isDragSelectionEnd\(target\)\) return;/.test(app) && /if \(isDragSelectionEnd\(event\.target\)\) return;/.test(app) &&
    !/const picked = String\(window\.getSelection\(\) \|\| ''\)\.trim\(\);/.test(app),
  // 本轮：托盘图标改走多尺寸 ICO（Windows GetHICON 按通知区实际像素取图，不再拉伸 16px 小图）
  'Windows 托盘走 ICO 路径图': /function trayImage\(\)[\s\S]{0,900}?createFromPath\(ico\)/.test(main) &&
    /process\.platform === 'win32'/.test(main),
  '托盘 ICO 含 16~256 十三档且小图为 BMP 条目': (() => {
    try {
      const ico = asar.extractFile(root, 'build\\tray.ico');
      const n = ico.readUInt16LE(4);
      const map = {};
      for (let i = 0; i < n; i += 1) {
        const o = 6 + i * 16;
        const size = ico[o] === 0 ? 256 : ico[o];
        const len = ico.readUInt32LE(o + 8);
        const off = ico.readUInt32LE(o + 12);
        map[size] = ico.slice(off, off + len);
      }
      const sizesOk = [16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 128, 256].every((s) => Boolean(map[s]));
      const bmpOk = [16, 24, 28, 32, 40, 48, 64].every((s) =>
        map[s].readUInt32LE(0) === 40 && map[s].readInt32LE(4) === s && map[s].readUInt16LE(14) === 32);
      return sizesOk && bmpOk;
    } catch (_) {
      return false;
    }
  })()
};
for (const [name, ok] of Object.entries(checks)) console.log(ok ? 'OK  ' : 'FAIL', name);
