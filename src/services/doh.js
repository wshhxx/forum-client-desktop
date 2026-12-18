'use strict';

// DNS over HTTPS 解析器。
// 部分论坛（如 linux.do）在国内网络下需要 DoH 才能解析到正确 IP，
// 这里用 DoH JSON API 解析 A 记录，并给 undici / Chromium 提供可用地址。
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { fetch: undiciFetch, EnvHttpProxyAgent } = require('undici');

// 国内可达的 DoH 端点优先：Cloudflare / Google 的端点在国内普遍不可直连，
// 之前把它们排在首位导致解析失败、回退到被污染的本地 DNS。
const DEFAULT_PROVIDERS = [
  'https://doh.pub/dns-query',
  'https://dns.alidns.com/resolve',
  'https://chrome.cloudflare-dns.com/dns-query',
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/resolve'
];

// 允许用户用自己网络可达的 DoH 端点（如 Cloudflare Gateway 私人节点）。
// 配置放在 %APPDATA%/forum-client/doh.json：{"providers":["https://.../dns-query"]}
function configFiles() {
  if (!app || typeof app.getPath !== 'function') return [];
  const userData = app.getPath('userData');
  const appData = app.getPath('appData');
  // 兼容多个位置：userData 根目录、“添加论坛”打开的 adapters 子目录，
  // 以及按安装版/开发版不同命名的数据目录。用户当前使用的是 forum-client/adapters。
  return [
    path.join(appData, 'forum-client', 'adapters', 'doh.json'),
    path.join(appData, 'forum-client', 'doh.json'),
    path.join(userData, 'adapters', 'doh.json'),
    path.join(userData, 'doh.json'),
    path.join(appData, 'Forum Client', 'adapters', 'doh.json'),
    path.join(appData, 'Electron', 'adapters', 'doh.json')
  ];
}

function userConfig() {
  for (const file of configFiles()) {
    try {
      if (!fs.existsSync(file)) continue;
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && typeof data === 'object') return data;
    } catch (_) {
      // 单个文件解析失败不影响其它位置
    }
  }
  return null;
}

function userProviders() {
  const data = userConfig();
  if (!data) return [];
  const list = Array.isArray(data.providers)
    ? data.providers
    : data.provider
      ? [data.provider]
      : [];
  return list.filter((item) => typeof item === 'string' && /^https:\/\//i.test(item));
}

// 可选：当用户网络无法直连 Cloudflare IP 时，给 linux.do 单独走 HTTP/SOCKS 代理。
function userProxy() {
  const data = userConfig();
  if (!data) return '';
  const value = data.proxy || data.httpsProxy || '';
  return typeof value === 'string' && /^(https?|socks5):\/\//i.test(value) ? value : '';
}


const cache = new Map();
// DoH 服务本身也可能要走系统代理：读取 HTTP_PROXY/HTTPS_PROXY/NO_PROXY。
const proxyAgent = new EnvHttpProxyAgent();

function providerUrl(provider, host) {
  const base = String(provider || '').replace(/\/$/, '');
  if (!base) return '';
  if (/dns\.google/i.test(base)) {
    return `${base}${base.includes('?') ? '&' : '?'}name=${encodeURIComponent(host)}&type=A`;
  }
  if (base.includes('?')) return `${base}&name=${encodeURIComponent(host)}&type=A`;
  return `${base}?name=${encodeURIComponent(host)}&type=A`;
}

async function queryOnce(url, signal, dispatcher) {
  const response = await undiciFetch(url, {
    signal,
    ...(dispatcher ? { dispatcher } : {}),
    headers: {
      accept: 'application/dns-json',
      'User-Agent': 'Mozilla/5.0'
    }
  });
  if (!response.ok) return null;
  const data = JSON.parse(await response.text());
  const answers = Array.isArray(data.Answer) ? data.Answer : [];
  // 保留全部 A 记录：CDN 返回的第一个 IP 在部分网络下会被重置，
  // Node/Chromium 需要有机会尝试其余地址。
  const ips = [];
  let ttl = 3600;
  for (const item of answers) {
    if (!item || item.type !== 1) continue;
    const ip = String(item.data || '');
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ips.includes(ip)) continue;
    ips.push(ip);
    ttl = Math.min(ttl, Math.max(60, Number(item.TTL) || 300));
  }
  if (!ips.length) return null;
  return { ips, ttl };
}

async function queryProvider(provider, host, timeout) {
  const url = providerUrl(provider, host);
  if (!url) return null;

  // 直连优先：多数场景不需要代理，直连能避免代理不可达时的长等待。
  // 直连失败（如公司网络必须走代理）再用系统代理重试一半时间。
  for (const [dispatcher, ratio] of [[undefined, 1], [proxyAgent, 0.5]]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, timeout * ratio));
    try {
      const result = await queryOnce(url, controller.signal, dispatcher);
      if (result) return result;
    } catch (_) {
      // 继续下一种连接方式
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

// 返回 IPv4 字符串；全部失败时返回 null，由调用方回退到系统 DNS。
async function resolve(host, options = {}) {
  if (!host || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === 'localhost') return null;

  const key = host.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.ips[0];

  const providers = Array.isArray(options.providers) && options.providers.length
    ? options.providers
    : DEFAULT_PROVIDERS;
  const timeout = Number(options.timeout) || 8000;

  for (const provider of providers) {
    const result = await queryProvider(provider, host, timeout);
    if (result) {
      cache.set(key, { ips: result.ips, expires: Date.now() + result.ttl * 1000 });
      return result.ips[0];
    }
  }
  return null;
}

// 返回全部可用 IPv4，供连接层逐个尝试；失败地址由调用方跳过。
async function resolveAll(host, options = {}) {
  if (!host || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === 'localhost') return [];

  const key = host.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.ips.slice();

  const providers = Array.isArray(options.providers) && options.providers.length
    ? options.providers
    : DEFAULT_PROVIDERS;
  const timeout = Number(options.timeout) || 8000;

  for (const provider of providers) {
    const result = await queryProvider(provider, host, timeout);
    if (result) {
      cache.set(key, { ips: result.ips, expires: Date.now() + result.ttl * 1000 });
      return result.ips.slice();
    }
  }
  return [];
}

function configured(adapter) {
  return Boolean(adapter && adapter.doh && adapter.doh.enabled);
}

function targetHosts(adapter) {
  if (!configured(adapter)) return [];
  if (Array.isArray(adapter.doh.hosts) && adapter.doh.hosts.length) return adapter.doh.hosts;
  return Array.isArray(adapter.hosts) ? adapter.hosts : [];
}

function shouldResolve(adapter, hostname) {
  if (!configured(adapter)) return false;
  const name = String(hostname || '').toLowerCase();
  return targetHosts(adapter).some((host) => {
    const value = String(host).toLowerCase().replace(/^\./, '');
    return name === value || name.endsWith(`.${value}`);
  });
}

function providersOf(adapter) {
  if (!configured(adapter)) return DEFAULT_PROVIDERS;
  const custom = adapter.doh.provider || adapter.doh.providers;
  const adapterList = Array.isArray(custom) ? custom : custom ? [custom] : [];
  // 用户自定义端点优先；配置文件里的排在适配器默认值之前。
  return Array.from(new Set([...userProviders(), ...adapterList, ...DEFAULT_PROVIDERS]));
}

// 只返回“站点自己声明的 + 用户配置的”端点，不掺公共默认值。
// 给 Chromium 的 secureDnsServers 用：那里塞进不可达的端点会拖慢甚至打断解析，
// 而 ECH 又完全依赖它，所以必须干净。
function secureServers(adapter) {
  const list = [];
  const push = (value) => {
    const url = String(value || '').trim();
    if (/^https:\/\//i.test(url) && !list.includes(url)) list.push(url);
  };
  userProviders().forEach(push);
  const custom = adapter && adapter.doh ? adapter.doh.providers || adapter.doh.provider : '';
  if (Array.isArray(custom)) custom.forEach(push);
  else push(custom);
  return list;
}

module.exports = {
  resolve,
  resolveAll,
  configured,
  shouldResolve,
  providersOf,
  secureServers,
  targetHosts,
  userProxy
};
