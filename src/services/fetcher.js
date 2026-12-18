'use strict';

// 由主进程直接请求页面，避开浏览器指纹触发的 Cloudflare 挑战。
// Cookie 按论坛隔离保存；需要 DoH 的论坛走独立连接器。
const dns = require('dns');
const undici = require('undici');
const doh = require('./doh');

const jars = new Map();
const dohAgents = new Map();
const proxyDispatchers = new Map();

// 所有普通请求共用一个长连接池。
// Node 默认的连接池空闲 4 秒就断开，而点进帖子/返回通常隔几秒，
// 于是每次都要重新 TCP + TLS 握手（4D4Y 实测 1.4s，复用后 0.6s）。
const keepAliveAgent = new undici.Agent({
  keepAliveTimeout: 60000,
  keepAliveMaxTimeout: 180000,
  connections: 8
});

// 给用户配置的单独代理复用连接，避免每次请求重建。
function proxyDispatcher(url) {
  if (!proxyDispatchers.has(url)) {
    proxyDispatchers.set(url, new undici.ProxyAgent(url));
  }
  return proxyDispatchers.get(url);
}

function dohAgent(adapter) {
  if (dohAgents.has(adapter.id)) return dohAgents.get(adapter.id);

  const agent = new undici.Agent({
    keepAliveTimeout: 60000,
    keepAliveMaxTimeout: 180000,
    connections: 6,
    connect: {
      lookup(hostname, options, callback) {
        const fallback = () => dns.lookup(hostname, options, callback);
        if (!doh.shouldResolve(adapter, hostname)) return fallback();
        doh
          .resolveAll(hostname, { providers: doh.providersOf(adapter) })
          .then((ips) => {
            if (!ips.length) return fallback();
            // Node 18+/undici 默认以 all:true 调用 lookup，必须返回地址数组，
            // 否则会直接抛 ERR_INVALID_IP_ADDRESS，表现为“配置了 DoH 仍连不上”。
            if (options && options.all) {
              callback(null, ips.map((ip) => ({ address: ip, family: 4 })));
            } else {
              callback(null, ips[0], 4);
            }
          })
          .catch(fallback);
      }
    }
  });

  dohAgents.set(adapter.id, agent);
  return agent;
}

// 简短 UA 不会被该站点的 Cloudflare 规则拦截。
const USER_AGENT = 'Mozilla/5.0';

// 走 Chromium 网络栈的站点（network: 'chromium'）。
// 这类站点的 TLS 握手必须启用 ECH，而 ECH 只在 Chromium 里可用：
// Node 的 TLS 栈不支持，明文 SNI 会被中间设备直接 RST。
// 同时它复用登录窗口的 partition，Cookie 天然共享，登录后无需再手工同步。
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

function chromiumFetch(adapter, url, options = {}) {
  return new Promise((resolve, reject) => {
    let electron;
    try {
      electron = require('electron');
    } catch (_) {
      reject(new Error('当前环境不支持 Chromium 网络通道'));
      return;
    }
    const { net, session } = electron;
    if (!net || !session) {
      reject(new Error('当前环境不支持 Chromium 网络通道'));
      return;
    }

    const controller = { aborted: false };
    const timer = setTimeout(() => {
      controller.aborted = true;
      try {
        request.abort();
      } catch (_) {
        // abort 失败交给 timeout 分支收尾
      }
      reject(new Error('请求超时，请稍后重试'));
    }, options.timeout || 30000);

    let request;
    try {
      request = net.request({
        url,
        method: 'GET',
        // 与登录窗口同一个分区：Cookie / 缓存 / 登录态完全共享
        session: session.fromPartition(adapter.partition || `persist:forum-${adapter.id}`),
        useSessionCookies: true,
        redirect: 'follow'
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error);
      return;
    }

    const headers = {
      'User-Agent': adapter.userAgent || CHROME_UA,
      Accept: 'text/html,application/xhtml+xml,application/json',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      ...(options.referer ? { Referer: options.referer } : {}),
      ...(options.xhr ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
      ...(options.headers || {})
    };
    for (const [name, value] of Object.entries(headers)) {
      try {
        request.setHeader(name, value);
      } catch (_) {
        // 个别非法头忽略即可
      }
    }
    if (adapter.userAgent === undefined && options.userAgent !== null) {
      // 与登录窗口保持一致，避免 Cloudflare 因 UA 变化重发挑战
      try {
        session.fromPartition(adapter.partition || `persist:forum-${adapter.id}`).setUserAgent(headers['User-Agent']);
      } catch (_) {
        // 忽略
      }
    }

    request.on('response', (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.on('end', () => {
        if (controller.aborted) return;
        clearTimeout(timer);
        const raw = response.headers['content-type'];
        const contentType = Array.isArray(raw) ? raw[0] : raw || '';
        const bytes = Buffer.concat(chunks);
        const charset = /charset\s*=\s*([\w-]+)/i.exec(contentType);
        let text;
        try {
          text = new TextDecoder(charset ? charset[1] : 'utf-8').decode(bytes);
        } catch (_) {
          text = bytes.toString('utf8');
        }

        const status = response.statusCode || 0;
        if (status >= 400) {
          const error = new Error(`页面请求失败（HTTP ${status}）`);
          error.status = status;
          reject(error);
          return;
        }
        if (/正在进行安全验证|cf-challenge-running|Attention Required/i.test(text)) {
          reject(new Error('网站要求进行安全验证，请稍后重试'));
          return;
        }
        resolve(text);
      });
    });

    request.on('error', (error) => {
      if (controller.aborted) return;
      clearTimeout(timer);
      reject(new Error(`网络连接失败：${error.message}`));
    });

    request.end();
  });
}

function parseCookies(header) {
  const map = new Map();
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0) map.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  return map;
}

function saveCookies(id, response) {
  const getSetCookie = response.headers.getSetCookie;
  if (typeof getSetCookie !== 'function') return;
  const cookies = getSetCookie.call(response.headers);
  if (!cookies || cookies.length === 0) return;

  const map = parseCookies(jars.get(id) || '');
  for (const raw of cookies) {
    const pair = raw.split(';')[0];
    const index = pair.indexOf('=');
    if (index > 0) map.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
  jars.set(id, Array.from(map, ([key, value]) => `${key}=${value}`).join('; '));
}

function setCookies(id, cookies) {
  const map = parseCookies(jars.get(id) || '');
  for (const cookie of cookies || []) {
    const pair = cookie.split(';')[0];
    const index = pair.indexOf('=');
    if (index > 0) map.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
  jars.set(id, Array.from(map, ([key, value]) => `${key}=${value}`).join('; '));
}

function getCookies(id) {
  return jars.get(id) || '';
}

async function fetchOnce(adapter, url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const cookie = jars.get(adapter.id);
    const useDoh = doh.configured(adapter);
    const proxy = useDoh ? doh.userProxy() : '';
    const request = {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': adapter.userAgent || USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/json',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        // 站点自己的接口通常校验来源，缺 Referer 时可能返回空数据
        ...(options.referer ? { Referer: options.referer } : {}),
        ...(options.xhr ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
        ...(options.headers || {}),
        ...(cookie ? { Cookie: cookie } : {})
      }
    };
    if (proxy) request.dispatcher = proxyDispatcher(proxy);
    else if (useDoh) request.dispatcher = dohAgent(adapter);
    else request.dispatcher = keepAliveAgent;
    const response = await (proxy || useDoh ? undici.fetch : fetch)(url, request);

    saveCookies(adapter.id, response);

    if (!response.ok) {
      const error = new Error(`页面请求失败（HTTP ${response.status}）`);
      // 上层需要区分“未登录 401”和真正的网络故障
      error.status = response.status;
      throw error;
    }

    // 按响应头声明的字符集解码，Discuz 老站通常使用 GBK。
    const bytes = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') || '';
    const charsetMatch = /charset\s*=\s*([\w-]+)/i.exec(contentType);
    let html;
    try {
      html = new TextDecoder(charsetMatch ? charsetMatch[1] : 'utf-8').decode(bytes);
    } catch (_) {
      html = bytes.toString('utf8');
    }

    if (/正在进行安全验证|cf-challenge-running|Attention Required/i.test(html)) {
      throw new Error('网站要求进行安全验证，请稍后重试');
    }
    return html;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('请求超时，请稍后重试');
    if (error instanceof Error && /^页面请求失败|网站要求/.test(error.message)) throw error;
    throw new Error('网络连接失败，请稍后重试');
  } finally {
    clearTimeout(timer);
  }
}

// 老站偶发连接超时，自动重试并只向界面暴露友好的中文提示。
// options: { referer, xhr, headers } —— 给站点接口补齐来源信息。
async function fetchPage(adapter, url, options = {}) {
  if (adapter.network === 'chromium') {
    let lastError;
    // ECH 依赖 DoH 查询 HTTPS 记录，这一步偶发失败（端点境外、延迟抖动），
    // 失败时 Chromium 会回退到明文 SNI 并立刻被 RST——立即重试往往就能成功。
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await chromiumFetch(adapter, url, options);
      } catch (error) {
        lastError = error;
        if (/安全验证|HTTP 4\d\d/.test(error.message)) break;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    throw lastError;
  }

  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetchOnce(adapter, url, options);
    } catch (error) {
      lastError = error;
      if (/安全验证|HTTP 4\d\d/.test(error.message)) break;
    }
  }
  throw lastError;
}

module.exports = { fetchPage, setCookies, getCookies };
