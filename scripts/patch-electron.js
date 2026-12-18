'use strict';

// 打包前修改 Electron 源二进制的图标。
// electron-builder 从这个 exe 复制出 win-unpacked / NSIS / portable 的所有产物，
// 因此提前改源图标可以让安装包解开后的程序与桌面快捷方式都显示新图标。
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

if (process.platform !== 'win32') process.exit(0);

const root = path.join(__dirname, '..');
const icon = path.join(root, 'build', 'icon.ico');
const electronExe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');

if (!fs.existsSync(electronExe) || !fs.existsSync(icon)) {
  console.warn('PATCH_SKIP 源文件或图标不存在');
  process.exit(0);
}

function findRcedit() {
  const cache = path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'winCodeSign');
  try {
    for (const dir of fs.readdirSync(cache)) {
      if (!dir.startsWith('winCodeSign-')) continue;
      const candidate = path.join(cache, dir, 'rcedit-x64.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch (_) {
    // 忽略
  }
  return null;
}

const rcedit = findRcedit();
if (!rcedit) {
  console.warn('PATCH_SKIP 未找到 rcedit');
  process.exit(0);
}

execFileSync(rcedit, [electronExe, '--set-icon', icon], { stdio: 'ignore' });
console.log('PATCH_ELECTRON_ICON_OK');
