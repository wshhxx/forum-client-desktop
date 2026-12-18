'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forumApi', {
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
  // 自定义论坛：识别网址 → 保存 → 删除（内置论坛不允许删）
  discoverForum: (url) => ipcRenderer.invoke('forum:discover', url),
  addForum: (payload) => ipcRenderer.invoke('forum:add-adapter', payload),
  removeForum: (id) => ipcRenderer.invoke('forum:remove-adapter', id),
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
