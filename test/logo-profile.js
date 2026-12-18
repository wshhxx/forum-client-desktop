'use strict';

// 为重构 4D4Y 底板做测量：圆角半径、逐行底色、文字包围盒、文字峰值色
const fs = require('fs');
const path = require('path');
const { app, nativeImage } = require('electron');

const OUT = path.join(__dirname, 'logo-profile.json');
const file = path.join(__dirname, '..', 'renderer', 'logos', '4d4y.png');

app.disableHardwareAcceleration();

app.whenReady().then(() => {
  const img = nativeImage.createFromPath(file);
  const { width: w, height: h } = img.getSize();
  const bmp = img.toBitmap();
  const at = (x, y) => {
    const i = (y * w + x) * 4;
    return [bmp[i + 2], bmp[i + 1], bmp[i]]; // RGB
  };
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

  // 每行的底色：取左侧 8..40px 的中位数（文字从这里之后才开始）
  const rowPlate = [];
  for (let y = 0; y < h; y++) {
    const samples = [];
    for (let x = 8; x < 40; x++) samples.push(at(x, y));
    samples.sort((a, b) => lum(a) - lum(b));
    rowPlate.push(samples[Math.floor(samples.length / 2)]);
  }

  // 圆角半径：从左上角沿对角线找第一个“明显是底板色”的点
  let radius = 0;
  for (let d = 0; d < 40; d++) {
    const c = at(d, d);
    if (lum(c) < lum(at(30, 48)) + 30) {
      radius = d;
      break;
    }
  }

  // 文字包围盒（亮度高于该行底色 40 以上）
  let minX = w, minY = h, maxX = -1, maxY = -1;
  let peak = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (lum(c) > lum(rowPlate[y]) + 40) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (lum(c) > lum(peak)) peak = c;
      }
    }
  }

  // 校验行底色是否均匀（看上下是否明显渐变）
  const sampleRows = [2, 12, 24, 36, 48, 60, 72, 84, 93].map((y) => ({
    y,
    color: rowPlate[y],
    corner: at(2, y)
  }));

  fs.writeFileSync(
    OUT,
    JSON.stringify(
      {
        size: { w, h },
        radius,
        textBox: { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 },
        textPeak: peak,
        rowSamples: sampleRows,
        rowPlate: rowPlate.filter((_, i) => i % 8 === 0)
      },
      null,
      2
    )
  );
  app.exit(0);
});
