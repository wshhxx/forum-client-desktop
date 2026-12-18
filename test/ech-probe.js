'use strict';

// PoC：Electron 用 DoH + ECH 直连 linux.do。
// 关键接口是 app.configureHostResolver（必须在 ready 之前调用），
// Chromium 通过安全 DNS 拿到 HTTPS 记录里的 ech= 配置后，ClientHello 里的 SNI 会被加密。
// /cdn-cgi/trace 会返回 sni=encrypted|plaintext，用来确认 ECH 是否真的生效。
const { app, net } = require('electron');

const DOH = process.env.DOH_URL || 'https://test.ddd.oaifree.com/query-dns';

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('enable-features', 'EncryptedClientHello');

function get(url, timeout = 15000) {
  return new Promise((resolve) => {
    const request = net.request({ url, redirect: 'follow' });
    const timer = setTimeout(() => {
      try { request.abort(); } catch (_) {}
      resolve({ url, error: 'timeout' });
    }, timeout);
    request.on('response', (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk.toString('utf8'); });
      response.on('end', () => {
        clearTimeout(timer);
        resolve({ url, status: response.statusCode, body: body.slice(0, 400) });
      });
    });
    request.on('error', (error) => {
      clearTimeout(timer);
      resolve({ url, error: error.message });
    });
    request.end();
  });
}

app.whenReady().then(async () => {
  // Electron 42 要求 ready 之后才能配置解析器
  app.configureHostResolver({
    secureDnsMode: process.env.DNS_MODE || 'automatic',
    secureDnsServers: [DOH]
  });

  const result = { doh: DOH };
  const trace = await get('https://linux.do/cdn-cgi/trace');
  if (trace.error) result.trace = 'FAIL ' + trace.error;
  else {
    const pick = trace.body.split('\n').filter((l) => /^(sni|http|ip|loc|tls)=/.test(l));
    result.trace = `status ${trace.status} | ${pick.join(' ')}`;
  }

  const latest = await get('https://linux.do/latest.json');
  if (latest.error) result.latest = 'FAIL ' + latest.error;
  else {
    let topics = -1;
    try { topics = JSON.parse(latest.body).topic_list.topics.length; } catch (_) {}
    result.latest = `status ${latest.status} len ${latest.body.length} topics ${topics}`;
  }

  require('fs').writeFileSync(
    require('path').join(__dirname, 'ech-result.json'),
    JSON.stringify(result, null, 2)
  );
  app.exit(0);
});
