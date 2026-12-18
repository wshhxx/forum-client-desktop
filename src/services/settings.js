'use strict';

// 用户级开关，统一存到 %APPDATA%/forum-client/settings.json。
//   · linuxdoBuiltinProxy —— linux.do 是否走内置 DoH + ECH 通道（默认开；
//     开了 VPN / 能直连的用户可以关掉，改走系统网络）
//   · hiddenForums —— 被用户从大厅移除的内置论坛 id（可随时恢复）
//   · closeToTray —— 点窗口关闭按钮时隐藏到托盘而不是退出（默认开）
//   · readWidth —— 帖子详情正文栏宽度比例（%，60–140，默认 100）
//   · readFont —— 帖子详情正文字号比例（%，85–130，默认 100）
// 与 window-state.json / auth.json 一样放在 userData 根目录，升级不丢。
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULTS = {
  linuxdoBuiltinProxy: true,
  hiddenForums: [],
  closeToTray: true,
  readWidth: 100,
  readFont: 100
};

function clampNumber(value, fallback, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

// 与 adapters/index.js 保持一致：Electron 里走 app.getPath('userData')，
// 单测/脚本用 FC_USER_DATA 指定，避免依赖 electron 模块。
function userDataDir() {
  if (process.env.FC_USER_DATA) return process.env.FC_USER_DATA;
  try {
    const { app } = require('electron');
    if (app && typeof app.getPath === 'function') return app.getPath('userData');
  } catch (_) {
    // 忽略
  }
  return path.join(os.tmpdir(), 'forum-client-data');
}

function settingsPath() {
  return path.join(userDataDir(), 'settings.json');
}

function normalize(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const hidden = Array.isArray(data.hiddenForums)
    ? Array.from(new Set(data.hiddenForums.filter((id) => typeof id === 'string' && id)))
    : [];
  return {
    linuxdoBuiltinProxy: data.linuxdoBuiltinProxy !== false,
    hiddenForums: hidden,
    closeToTray: data.closeToTray !== false,
    readWidth: clampNumber(data.readWidth, DEFAULTS.readWidth, 60, 140),
    readFont: clampNumber(data.readFont, DEFAULTS.readFont, 85, 130)
  };
}

function read() {
  try {
    return normalize(JSON.parse(fs.readFileSync(settingsPath(), 'utf8')));
  } catch (_) {
    return normalize(DEFAULTS);
  }
}

function write(value) {
  const data = normalize(value);
  try {
    fs.mkdirSync(userDataDir(), { recursive: true });
    fs.writeFileSync(settingsPath(), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  } catch (_) {
    // 磁盘不可写时本次运行仍然生效
  }
  return data;
}

function getAll() {
  return read();
}

// 合并写入：只改传进来的字段，其余保持原值。
function update(patch) {
  const next = Object.assign(read(), patch && typeof patch === 'object' ? patch : {});
  return write(next);
}

function set(key, value) {
  return update({ [key]: value });
}

function hiddenForums() {
  return read().hiddenForums.slice();
}

function hideForum(id) {
  const value = String(id || '');
  if (!value) return false;
  const current = read();
  if (current.hiddenForums.includes(value)) return false;
  current.hiddenForums.push(value);
  write(current);
  return true;
}

function restoreForums(ids) {
  const current = read();
  const want = Array.isArray(ids) ? ids.map(String) : null;
  const restored = current.hiddenForums.filter((id) => !want || want.includes(id));
  if (!restored.length) return [];
  current.hiddenForums = current.hiddenForums.filter((id) => !restored.includes(id));
  write(current);
  return restored;
}

module.exports = {
  DEFAULTS,
  clampNumber,
  userDataDir,
  settingsPath,
  getAll,
  update,
  set,
  hiddenForums,
  hideForum,
  restoreForums
};
