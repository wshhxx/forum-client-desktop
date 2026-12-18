'use strict';

// 关注/收藏列表的本地快照。
// 存在磁盘上的意义：今天的接口挂了、被限流了、或者开机时网络还没通，
// 界面也应该仍然显示「我关注的那些板块」，而不是退回默认板块——
// 后者看起来就像“账号又掉登录了”。
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let memory = null;

function storePath() {
  try {
    return path.join(app.getPath('userData'), 'tabs.json');
  } catch (_) {
    // 纯 Node 环境（跑测试）没有 app，退化成只用内存
    return '';
  }
}

function readAll() {
  if (memory) return memory;
  const file = storePath();
  if (!file) {
    memory = {};
    return memory;
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    memory = data && typeof data === 'object' ? data : {};
  } catch (_) {
    memory = {};
  }
  return memory;
}

function clean(tabs) {
  return (Array.isArray(tabs) ? tabs : [])
    .filter((tab) => tab && tab.label && tab.url)
    .map((tab) => ({
      id: String(tab.id || tab.url),
      label: String(tab.label),
      url: String(tab.url)
    }));
}

function save(id, tabs) {
  if (!id) return;
  const all = readAll();
  const list = clean(tabs);
  if (list.length) all[id] = list;
  else delete all[id];
  const file = storePath();
  if (!file) return;
  try {
    fs.writeFileSync(file, JSON.stringify(all, null, 2), 'utf8');
  } catch (_) {
    // 写盘失败只影响下次启动的首屏，不影响当前使用
  }
}

function load(id) {
  const list = readAll()[id];
  return Array.isArray(list) ? list.map((tab) => ({ ...tab })) : [];
}

function clear(id) {
  save(id, []);
}

module.exports = { save, load, clear };
