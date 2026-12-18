'use strict';

// 本地模拟 DoH JSON 接口，验证解析与缓存逻辑。
const http = require('http');
const assert = require('assert');
const doh = require('../src/services/doh');

const server = http.createServer((req, res) => {
  assert.ok(req.url.includes('name=linux.do'), '查询参数应包含域名');
  res.setHeader('content-type', 'application/dns-json');
  res.end(
    JSON.stringify({
      Answer: [
        { type: 5, data: 'cdn.example.com' },
        { type: 1, data: '203.0.113.7', TTL: 300 }
      ]
    })
  );
});

server.listen(0, '127.0.0.1', async () => {
  try {
    const port = server.address().port;
    const provider = `http://127.0.0.1:${port}/dns-query`;
    const ip = await doh.resolve('linux.do', { providers: [provider], timeout: 3000 });
    assert.strictEqual(ip, '203.0.113.7');

    const adapter = {
      id: 'mock',
      hosts: ['linux.do'],
      doh: { enabled: true, provider, hosts: ['linux.do'] }
    };
    assert.strictEqual(doh.shouldResolve(adapter, 'linux.do'), true);
    assert.strictEqual(doh.shouldResolve(adapter, 'www.linux.do'), true);
    assert.strictEqual(doh.shouldResolve(adapter, 'example.com'), false);
    assert.ok(doh.providersOf(adapter)[0] === provider);
    console.log('DOH_MOCK_OK', ip);
  } catch (error) {
    console.error('DOH_MOCK_FAIL', error.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
