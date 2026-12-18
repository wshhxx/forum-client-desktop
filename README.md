# Forum Client

Windows 本地论坛客户端 —— 一个窗口同时逛 V2EX / 4D4Y / NGA / 虎扑 / LINUX DO / 知乎，也可以自己添加其他论坛。

基于 Electron，无服务器、无账号体系：所有页面直接抓原站，登录态用应用内自带的登录窗口完成（Cookie 只存在本机）。

## 下载

到 [Releases](../../releases) 页下载最新版：

| 文件 | 说明 |
| --- | --- |
| `ForumClient-<版本>.exe` | 安装版。可以自选安装目录，装完桌面有快捷方式，支持应用内自动更新 |
| `ForumClient-<版本>-portable.exe` | 便携版。单文件双击即用，不写注册表，适合放 U 盘 |

要求：Windows 10 / 11 x64。

## 功能

- **多站合一**：顶栏切换站点，每个站保留自己的板块标签页（V2EX 全部/技术/创意…、4D4Y 各版块、NGA 各子版…）
- **自定义添加论坛**：大厅右上角「添加论坛」，输入网址自动识别 Discourse / Discuz!（含 Discuz! X）/ RSS·Atom 订阅源（也支持 RSSHub 路由），自动生成板块并支持登录；会自动抓取站点图标和主题色，没图标时回退成首字母方块
- **论坛自由增删**：所有论坛（包括内置的六个）都能从大厅移除，自定义的直接删除，内置的在「设置」里可随时恢复；大厅顺序可拖动保存
- **板块自由管理**：进入任意论坛后，点标签栏右侧的滑杆按钮可显示 / 隐藏板块、上下调整顺序、手动添加任意板块地址（名称 + 链接），也可以一键恢复默认板块；顶栏同样支持拖动排序
- **linux.do 内置代理可选**：「设置」里开关 linux.do 的内置 DoH + ECH 通道——没开 VPN 时用它直连，已经开了 VPN / 能直接访问 linux.do 时可以关掉，改走系统网络
- **关闭最小化**：点右上角关闭默认把窗口收进系统托盘（托盘图标右键可退出）；「设置 → 窗口」里可以改成关闭直接退出
- **阅读比例可调**：「设置 → 阅读」里可以调节帖子详情正文栏宽度比例（60%–140%）和正文 / 回复字号比例（85%–130%）
- **读帖体验**：楼中楼展开、引用跳转、图片灯箱、视频直链、代码块高亮、楼层复制
- **回复分页追加**：帖子回复超过一页时，点「加载更多回复」接着往下加，不整页重载
- **已读 / 历史 / 收藏**：本地记录，按帖子归一地址（`sid`、页码等噪声参数不会造成重复记录）
- **搜索 / 置顶 / 悬停预热**：列表页悬停即预加载，点开几乎瞬开
- **自动更新**：安装版启动后同时检查 GitHub Releases 和本地更新目录，发现新版本会在顶栏胶囊和大厅主页横幅提示，点「立即更新」即可静默升级（不换安装盘）；从 Release 下载安装的用户也能收到后续更新
- **深色 / 浅色主题**、快捷键（`R` 刷新、`J`/`K` 上下帖、`Esc` 返回…）

## 从源码运行

```bash
npm install
npm start
```

打包 Windows 安装包（产物在 `dist/`）：

```bash
npm run dist
```

需要 Node.js 20+。

## 目录结构

```
src/
  main.js            主进程：窗口、IPC、抓取调度、更新
  preload.js         预加载脚本：暴露给渲染层的 API
  adapters/          各站声明式适配器（列表/详情字段选择器、分页规则、登录规则）
  services/
    parser.js        列表 / 详情解析（cheerio）
    fetcher.js       抓取（UA、Cookie、编码处理）
    auth.js          登录态识别与保持
    discourse.js     LINUX DO（Discourse）专用接口解析
    hupu-topic.js    虎扑详情（__NEXT_DATA__）解析与楼中楼
    zhihu.js         知乎热榜 / 推荐 / 回答
    updater.js       自动更新（GitHub Releases / 本地更新目录 / 自定义更新源）
    discover.js      自定义论坛探测（Discourse / Discuz! / RSS、站点图标与主题色）
    settings.js      用户设置（linux.do 内置代理开关、关闭最小化、阅读比例、被移除的内置论坛）
renderer/            界面（index.html / app.js / style.css / url-keys.js）
build/               安装器脚本（installer.nsh）与图标
config/              适配器模板与 DoH 配置示例
test/                单元测试与页面探查脚本
```

## 测试

```bash
node test/replies-more-unit.js    # 回复分页
node test/read-unit.js            # 已读归一
node test/update-unit.js          # 自动更新
node test/zhihu-unit.js           # 知乎解析
node test/check-asar.js           # 打包产物静态检查（需先 npm run dist）
```

## 说明与限制

- 本项目仅供个人学习与浏览使用，帖子、图片、视频等所有内容的版权归原站与原作者所有，请遵守各站点的用户协议与 robots 规则。
- 各站页面结构随时可能变化，适配器失效时需要更新对应 `src/adapters/*.js` 的选择器。
- 知乎未登录时只能看到前几条回答；部分站点有反爬校验，抓取偶发失败属正常现象。
- 本项目未附加开源协议（默认保留所有权利）。
