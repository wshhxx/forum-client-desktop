'use strict';

// 分析 4D4Y 图标的空白构成：四角是否透明、有效像素的包围盒、底板自身的边界
const fs = require('fs');
const path = require('path');
const { app, nativeImage } = require('electron');

const OUT = path.join(__dirname, 'logo-box.json');
const file = path.join(__dirname, '..', 'renderer', 'logos', '4d4y.png');

app.disableHardwareAcceleration();

app.whenReady().then(() => {
  const img = nativeImage.createFromPath(file);
  const size = img.getSize();
  const bmp = img.toBitmap(); // BGRA
  const { width: w, height: h } = size;

  const at = (x, y) => {
    const i = (y * w + x) * 4;
    return { b: bmp[i], g: bmp[i + 1], r: bmp[i + 2], a: bmp[i + 3] };
  };

  // 1) 四角与边缘取样
  const corners = {
    tl: at(0, 0),
    tr: at(w - 1, 0),
    bl: at(0, h - 1),
    br: at(w - 1, h - 1),
    midLeft: at(0, Math.floor(h / 2)),
    midCenter: at(Math.floor(w / 2), Math.floor(h / 2))
  };

  // 2) 完全透明像素的包围盒（alpha < 8 视为透明）
  let transparent = 0;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      if (p.a < 8) {
        transparent++;
      } else {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  // 3) 行/列方向的“非背景”分布：统计每行有多少像素与中心色差异明显
  const center = at(Math.floor(w / 2), Math.floor(h / 2));
  const isDiff = (p) =>
    Math.abs(p.r - center.r) + Math.abs(p.g - center.g) + Math.abs(p.b - center.b) > 60;
  const rows = [];
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) if (isDiff(at(x, y))) n++;
    rows.push(n);
  }
  const cols = [];
  for (let x = 0; x < w; x++) {
    let n = 0;
    for (let y = 0; y < h; y++) if (isDiff(at(x, y))) n++;
    cols.push(n);
  }

  // 文字（与底板不同色）的包围盒
  let tMinX = w, tMinY = h, tMaxX = -1, tMaxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      if (p.a >= 8 && isDiff(p)) {
        if (x < tMinX) tMinX = x;
        if (y < tMinY) tMinY = y;
        if (x > tMaxX) tMaxX = x;
        if (y > tMaxY) tMaxY = y;
      }
    }
  }

  fs.writeFileSync(
    OUT,
    JSON.stringify(
      {
        size,
        corners,
        transparentPixels: transparent,
        transparentRatio: +(transparent / (w * h)).toFixed(3),
        opaqueBox: { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 },
        plateColor: center,
        textBox: { minX: tMinX, minY: tMinY, maxX: tMaxX, maxY: tMaxY, w: tMaxX - tMinX + 1, h: tMaxY - tMinY + 1 },
        rowsDiff: rows,
        colsDiff: cols.slice(0, 8).concat(cols.slice(-8))
      },
      null,
      2
    )
  );
  app.exit(0);
});
