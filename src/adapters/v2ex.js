'use strict';

// 内置适配器：用声明式选择器描述页面结构。
// 新增论坛时复制 config/adapters/_template.json 并填写自己的选择器即可，无需改主程序。
module.exports = {
  id: 'v2ex',
  name: 'V2EX',
  // 顶栏色点与列表左缘用，取站点品牌色的低饱和版本
  color: '#4a7299',
  desc: '创意工作者的社区',
  // 大厅卡片用的 logo，放在 renderer/logos/ 下
  logo: 'logos/v2ex.png',
  baseUrl: 'https://global.v2ex.co',
  // “全部”用 /recent，它是唯一带页码分页的全站主题列表；
  // ?tab=all 只是首页混合流，站方没有给页码，无法翻页。
  homeUrl: 'https://global.v2ex.co/recent?p=1',
  topicPath: '/t/',
  hosts: ['global.v2ex.co', 'v2ex.co', 'www.v2ex.co', 'v2ex.com', 'www.v2ex.com'],
  tabs: [
    { id: 'recent', label: '全部', url: 'https://global.v2ex.co/recent?p=1' },
    {
      id: 'hot',
      label: '最热',
      url: 'https://global.v2ex.co/?tab=hot',
      // 最热只有一屏：?tab=hot&p=2 服务端不认（两页内容一模一样，看着像翻不动）。
      // 官方翻页是列表底部的「更多新主题」，它指向全部列表的第 2 页——
      // /recent?p=1 就是这份最新列表，所以按钮直接给 p=2 避免重复。
      // 这里写死同一个地址：不依赖按钮的 class 结构，版式微调也不会失效。
      next: { url: '/recent?p=2' }
    },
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
  ],
  list: {
    itemSelector: '.cell.item',
    fields: {
      title: { selector: '.item_title a', pick: 'text' },
      url: { selector: '.item_title a', pick: 'href', resolve: true },
      avatar: { selector: 'img.avatar', pick: 'src', resolve: true },
      node: { selector: 'a.node', pick: 'text' },
      author: { selector: '.topic_info strong a', pick: 'text' },
      time: { selector: '.topic_info span[title]', pick: 'title' },
      replies: { selector: '.count_livid', pick: 'text' }
    },
    // V2EX 没有“下一页”链接，只有页码输入框（value=当前页，max=总页数），按页码推算。
    // 页码是 query 里的 p：/recent?p=2、/?tab=tech&p=2、/go/节点?p=2 都成立，
    // 所以在当前地址上改 p 就行。以前写成固定模板 /recent?p={page}，
    // 结果只有「全部」能翻页，其它板块一翻就跳回全部最新。
    next: {
      pageParam: 'p',
      // 页面没给 max 时用条数判断末页：V2EX 每页 20 条
      pageSize: 20,
      current: { selector: 'input.page_input', pick: 'value' },
      max: { selector: 'input.page_input', pick: 'max' }
    }
  },
  topic: {
    title: { selector: 'h1', pick: 'text' },
    node: { selector: '.header a[href^="/go/"]', pick: 'text' },
    author: { selector: '.header small.gray a[href^="/member/"]', pick: 'text' },
    time: { selector: '.header small.gray span[title]', pick: 'title' },
    content: { selector: '.topic_content', pick: 'html' },
    // 回复分页和列表一样：页码在 p 上，页面底部有 input.page_input（value 当前页、max 总页数）。
    // 以前这里没写 next，主题超过一页时后面的回复根本拿不到。
    next: {
      pageParam: 'p',
      // 页面没给 max（分页输入框没渲染出来）时，回复不满 10 条就当作末页，
      // 免得单页帖也一直冒出「加载更多」越翻越空
      pageSize: 10,
      current: { selector: 'input.page_input', pick: 'value' },
      max: { selector: 'input.page_input', pick: 'max' }
    },
    replyItem: '#topic-replies .cell[data-reply-id]',
    replyFields: {
      author: { selector: 'strong a', pick: 'text' },
      time: { selector: '.ago', pick: 'title' },
      floor: { selector: '.no', pick: 'text' },
      avatar: { selector: 'img.avatar', pick: 'src', resolve: true },
      content: { selector: '.reply_content', pick: 'html' }
    }
  },
  // 登录能力预留：把 enabled 改为 true 并填写 loginUrl 即可启用登录按钮。
  auth: {
    enabled: false,
    loginUrl: 'https://global.v2ex.co/signin'
  },
  // 每个论坛独立 Cookie 分区，后续接入登录时不会互相串号。
  partition: 'persist:forum-v2ex'
};
