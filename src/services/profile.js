'use strict';

// 登录用户资料（昵称 / 头像）解析。
//
// 各站暴露昵称的方式差别很大，因此按适配器声明走不同路径：
//   1) Discourse（linux.do）：/session/current.json 里就是 current_user；
//   2) Cookie 自带明文（Discuz 的 cUserAuth / cKholder）：零请求，最快；
//   3) 站内接口（NGA / 虎扑）：页面是 JS 渲染的，HTML 里没有当前用户，
//      但站内接口会返回，声明 profile.json + 点号路径即可；
//   4) 页面节点（4D4Y 老模板）：顶栏服务端渲染，按选择器挑。
//
// 任何一步失败都只返回 null —— 界面回退成「已登录」，
// 绝不能把「登录 / 退出」这类相邻按钮的文字当成账号名。

const { session } = require('electron');
const cheerio = require('cheerio');
const { fetchPage } = require('./fetcher');
const { nameFromCookies } = require('./auth');

function sessionOf(adapter) {
  return session.fromPartition(adapter.partition || `persist:forum-${adapter.id}`);
}

function firstField($, selectors, attr) {
  const list = String(selectors || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  for (const selector of list) {
    let node;
    try {
      node = $(selector).first();
    } catch (_) {
      continue;
    }
    if (!node.length) continue;
    const value = attr ? node.attr(attr) : node.text();
    if (value && String(value).trim()) return String(value).trim();
  }
  return '';
}

function safeAbsolute(value, base) {
  try {
    return new URL(value, base).href;
  } catch (_) {
    return '';
  }
}

// 某条 Cookie 的值（NGA 的昵称接口要带自己的 uid）
async function cookieValue(adapter, name) {
  if (!name) return '';
  try {
    const list = await sessionOf(adapter).cookies.get({ name });
    return (list[0] && String(list[0].value || '')) || '';
  } catch (_) {
    return '';
  }
}

// 按点号路径取 JSON 字段：'data.userInfo.username'
function pickPath(json, path) {
  const keys = String(path || '')
    .split('.')
    .filter(Boolean);
  if (!keys.length) return undefined;
  return keys.reduce((node, key) => (node == null ? undefined : node[key]), json);
}

// 模板里「登录 / 退出 / 注册」常常就是昵称旁边的链接，
// 选择器放宽后容易误取，因此取到的文本必须过这一关。
const NOT_A_NAME = /^(?:登录|登陆|注册|新会员|退出|注销|我的|个人中心|消息|提醒|首页|space|home|login|logout|register|guest|已登录|未登录)$/i;

function usableName(value) {
  const name = String(value || '').trim();
  if (!name || name.length > 40) return '';
  if (NOT_A_NAME.test(name)) return '';
  if (/[%\u0000-\u001f]/.test(name)) return '';
  return name;
}

// 返回 { name, avatar, uid } 或 null（拿不到就是 null，不编造）
async function resolveProfile(adapter) {
  if (!adapter || !adapter.auth || !adapter.auth.enabled) return null;

  // Discourse：Cookie 里没有明文，顶栏也是 JS 渲染的，只能问接口
  if (adapter.format === 'discourse') {
    try {
      const raw = await fetchPage(adapter, `${adapter.baseUrl}/session/current.json`);
      const user = (JSON.parse(raw) || {}).current_user;
      if (!user || !user.username) return null;
      const avatar = user.avatar_template ? user.avatar_template.replace('{size}', '96') : '';
      return {
        // 这里的用户名来自接口字段，不存在“抓到按钮文字”的风险，不做词表过滤
        name: String(user.username).trim(),
        avatar: avatar ? safeAbsolute(avatar, adapter.baseUrl) : '',
        uid: String(user.id || '')
      };
    } catch (_) {
      return null;
    }
  }

  let profile = null;

  // 先看 Cookie 里有没有明文用户名（Discuz / Discuz X）
  try {
    const cookies = await sessionOf(adapter).cookies.get({});
    const name = usableName(nameFromCookies(cookies));
    if (name) profile = { name, avatar: '', uid: '' };
  } catch (_) {
    // 读分区 Cookie 失败时继续走下面的接口 / 页面
  }

  const conf = adapter.profile;
  if (conf && conf.url) {
    try {
      let url = conf.url;
      // 需要 uid 的接口（NGA）：uid 写在登录 Cookie 里，游客值直接放弃
      if (url.includes('{uid}')) {
        const uid = await cookieValue(adapter, conf.uidCookie);
        url = uid && !/^guest/i.test(uid) ? url.replace('{uid}', encodeURIComponent(uid)) : '';
      }

      if (url) {
        const raw = await fetchPage(adapter, url, { referer: adapter.baseUrl });

        if (conf.json) {
          const data = JSON.parse(raw);
          const name = usableName(pickPath(data, conf.name));
          const avatar = String(pickPath(data, conf.avatar) || '');
          if (name || avatar) {
            profile = {
              name: name || (profile && profile.name) || '',
              avatar: avatar ? safeAbsolute(avatar, conf.url) : '',
              uid: String(pickPath(data, conf.uid) || '')
            };
          }
        } else {
          const $ = cheerio.load(raw);
          const name = usableName(firstField($, conf.name));
          const avatar = firstField($, conf.avatar, 'src');
          if (name || avatar) {
            profile = {
              name: name || (profile && profile.name) || '',
              avatar: avatar ? safeAbsolute(avatar, conf.url) : '',
              uid: ''
            };
          }
        }
      }
    } catch (_) {
      // 接口/页面都失败时保留 Cookie 结果
    }
  }

  if (!profile || !profile.name) return null;
  return profile;
}

module.exports = { resolveProfile, usableName, firstField, safeAbsolute, pickPath };
