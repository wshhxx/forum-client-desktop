'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forumApi', {
  // Windows 下窗口用一体式标题栏（titleBarOverlay），渲染层据此给窗口按钮让位并启用拖动
  integratedChrome: process.platform === 'win32',
  list: () => ipcRenderer.invoke('forum:list'),
  page: (payload) => ipcRenderer.invoke('forum:page', payload),
  // 虎扑楼中楼：{ id, tid, pid } → 这层楼下面的评论
  comments: (payload) => ipcRenderer.invoke('forum:hupu-comments', payload),
  // 虎扑回复翻页：{ id, url } → 这一页的楼层（追加，不重载整篇）
  moreReplies: (payload) => ipcRenderer.invoke('forum:more-replies', payload),
  // 悬停预热：拿到结果也不回传，只为把页面放进主进程缓存
  warm: (id, url, kind) => ipcRenderer.invoke('forum:warm', { id, url, kind }),
  openExternal: (url) => ipcRenderer.invoke('forum:open-external', url),
  authStatus: (id) => ipcRenderer.invoke('forum:auth-status', id),
  login: (id) => ipcRenderer.invoke('forum:login', id),
  logout: (id) => ipcRenderer.invoke('forum:logout', id),
  profile: (id) => ipcRenderer.invoke('forum:profile', id),
  // 论坛管理：识别网址 → 保存 → 移除（自定义与内置都可移除，内置会记到设置里可恢复）
  discoverForum: (url) => ipcRenderer.invoke('forum:discover', url),
  addForum: (payload) => ipcRenderer.invoke('forum:add-adapter', payload),
  removeForum: (id) => ipcRenderer.invoke('forum:remove-adapter', id),
  // 自定义论坛图标：重新抓站点图标 / 从本地选图 / 后台补齐后通知界面
  refreshForumIcon: (id) => ipcRenderer.invoke('forum:refresh-icon', id),
  chooseForumIcon: (id) => ipcRenderer.invoke('forum:choose-icon', id),
  onAdapterUpdated: (callback) => {
    ipcRenderer.on('forum:adapter-updated', (_event, payload) => callback(payload));
  },
  // 恢复被移除的内置论坛（不传 ids 就是全部恢复）
  restoreForums: (ids) => ipcRenderer.invoke('forum:restore-forums', ids),
  // 设置：linux.do 内置代理开关、被移除的内置论坛等
  getSettings: () => ipcRenderer.invoke('forum:get-settings'),
  setSetting: (key, value) => ipcRenderer.invoke('forum:set-setting', { key, value }),
  // 只用来让窗口底色跟随主题，不需要返回值
  setTheme: (theme) => ipcRenderer.send('forum:set-theme', theme),
  // 自动更新：检查更新目录里的安装包 / 静默安装并重启
  version: () => ipcRenderer.invoke('forum:version'),
  checkUpdate: () => ipcRenderer.invoke('forum:update-check'),
  installUpdate: () => ipcRenderer.invoke('forum:update-install'),
  onUpdateFound: (callback) => {
    ipcRenderer.on('forum:update-found', (_event, payload) => callback(payload));
  },
  onUpdateProgress: (callback) => {
    ipcRenderer.on('forum:update-progress', (_event, payload) => callback(payload));
  },
  onAuthChanged: (callback) => {
    ipcRenderer.on('forum:auth-changed', (_event, payload) => callback(payload));
  }
});
