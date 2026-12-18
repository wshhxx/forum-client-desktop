'use strict';

// 验证 undici 以 all:true 调用 lookup 时，DoH 返回的地址数组能被正确使用。
const http = require('http');
const assert = require('assert');
const doh = require('../src/services/doh');
const { fetchPage } = require('../src/services/fetcher');

const original = doh.resolveAll;
doh.resolveAll = async () => ['127.0.0.1'];

const server = http.createServer((_req, res) => {
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end('doh-lookup-ok');
});

server.listen(0, '127.0.0.1', async () => {
  try {
    const adapter = {
      id: 'mock-lookup',
      baseUrl: 'http://mock.local',
      hosts: ['mock.local'],
      userAgent: 'Mozilla/5.0',
      doh: { enabled: true, hosts: ['mock.local'], provider: 'http://127.0.0.1/dns-query' }
    };
    const body = await fetchPage(adapter, `http://mock.local:${server.address().port}/`);
    assert.strictEqual(body, 'doh-lookup-ok');
    console.log('DOH_LOOKUP_MOCK_OK');
  } catch (error) {
    console.error('DOH_LOOKUP_MOCK_FAIL', error.message);
    process.exitCode = 1;
  } finally {
    doh.resolveAll = original;
    server.close();
  }
});
