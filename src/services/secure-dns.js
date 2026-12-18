'use strict';

// Chromium 的安全 DNS（DoH）是 **整个 app 全局** 的设置，没有“只对某个域名生效”的开关。
// 而 linux.do 又必须靠它拿 HTTPS 记录里的 ECH 配置才能直连（明文 SNI 被针对性重置）。
//
// 所以这里做的是「按需开启、闲置即关」：
//   · 只有当前在看的论坛是需要 ECH 的站点时，才把解析器切到 secure；
//   · 切走的瞬间恢复 off，其它论坛继续走系统 DNS，不背 DoH 的延迟；
//   · 抓取进行中用 hold/drop 顶住，避免请求打到一半被关掉解析器。
// 代价是每次切回 linux.do 会重新查一次 HTTPS 记录（Chromium 换 resolver 会丢缓存），
// 换来的是其余五个站点完全不受影响。

const { app } = require('electron');

let servers = [];
let on = false;
let busy = 0;
let sticky = false;
let pendingOff = null;
let idleMs = 15000;

function configure(list, options = {}) {
  const unique = [];
  for (const item of list || []) {
    if (item && !unique.includes(item)) unique.push(item);
  }
  servers = unique.slice(0, 3);
  if (Number.isFinite(options.idleMs)) idleMs = Math.max(0, options.idleMs);
}

function available() {
  return servers.length > 0;
}

function enabled() {
  return on;
}

function cancelPending() {
  if (pendingOff) {
    clearTimeout(pendingOff);
    pendingOff = null;
  }
}

function turnOn() {
  cancelPending();
  if (on || !servers.length) return;
  try {
    app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: servers });
    on = true;
  } catch (_) {
    // 配置失败就退回系统 DNS：需要 ECH 的站点打不开，其它站点不受影响
  }
}

function turnOff() {
  cancelPending();
  if (!on) return;
  try {
    app.configureHostResolver({ secureDnsMode: 'off', secureDnsServers: [] });
    on = false;
  } catch (_) {
    // 关不掉最多是多绕一圈 DoH，不影响可用性
  }
}

function scheduleOff() {
  if (pendingOff || busy || sticky) return;
  pendingOff = setTimeout(() => {
    pendingOff = null;
    if (!busy && !sticky) turnOff();
  }, idleMs);
}

// 当前论坛是需要 ECH 的站点：进站就开，并且一直开着（正文图片随时可能在解析域名）
function enter() {
  sticky = true;
  turnOn();
}

// 切到别的论坛：立刻让出，别让它多等一轮 DoH
function leave() {
  sticky = false;
  if (busy) {
    scheduleOff();
    return;
  }
  turnOff();
}

// 一次 Chromium 抓取期间必须保持开启
function hold() {
  busy += 1;
  turnOn();
}

function drop() {
  busy = Math.max(0, busy - 1);
  if (!busy && !sticky) scheduleOff();
}

module.exports = { configure, available, enabled, enter, leave, hold, drop };
