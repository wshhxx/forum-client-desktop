'use strict';

// 取样：原图是否沿水平方向有明暗变化（边缘更亮、中间更深）
const fs = require('fs');
const path = require('path');
const { app, nativeImage } = require('electron');

const file = path.join(__dirname, '..', 'build', 'logo-src', '4d4y-original.png');
const OUT = path.join(__dirname, 'logo-hprofile.json');

app.disableHardwareAcceleration();

app.whenReady().then(() => {
  const img = nativeImage.createFromPath(file);
  const { width: w, height: h } = img.getSize();
  const bmp = img.toBitmap();
  const at = (x, y) => {
    const i = (y * w + x) * 4;
    return [bmp[i + 2], bmp[i + 1], bmp[i]];
  };
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

  // y=8（文字上方）、y=48（文字带）、y=90（文字下方）三条横切线
  const profiles = {};
  for (const y of [4, 8, 48, 88, 92]) {
    const row = [];
    for (let x = 0; x < w; x += 16) row.push([x, at(x, y).join('/'), Math.round(lum(at(x, y)))]);
    profiles['y' + y] = row;
  }

  // 逐列中位数亮度（避开文字行），看是否左右对称
  const colLum = [];
  for (let x = 0; x < w; x += 16) {
    const vals = [];
    for (let y = 2; y < 14; y++) vals.push(lum(at(x, y)));
    for (let y = 84; y < 94; y++) vals.push(lum(at(x, y)));
    vals.sort((a, b) => a - b);
    colLum.push([x, Math.round(vals[Math.floor(vals.length / 2)])]);
  }

  fs.writeFileSync(OUT, JSON.stringify({ profiles, colLum }, null, 2));
  app.exit(0);
});
