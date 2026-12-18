'use strict';

// 查各论坛分区里现有登录 Cookie 的名字（不打印值），用于确认有哪些身份线索。
//   electron test/probe-profile.js
const { app, session } = require('electron');

const PARTITIONS = ['4d4y', 'nga', 'hupu', 'v2ex', 'linuxdo'];

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  for (const id of PARTITIONS) {
    const ses = session.fromPartition(`persist:forum-${id}`);
    try {
      const cookies = await ses.cookies.get({});
      const names = cookies.map((c) => {
        const len = String(c.value || '').length;
        const flag = /guest/i.test(c.value) ? ':guest' : '';
        return `${c.name}(len=${len}${flag})`;
      });
      console.log(`== ${id}: ${cookies.length} 个`);
      console.log('  ', names.slice(0, 40).join(' '));
    } catch (error) {
      console.log(`== ${id}: ERR ${error.message}`);
    }
  }
  app.exit(0);
});
