'use strict';

// 把 4D4Y 的 448×96 长条底板重绘成 448×141（≈3.17:1，正好填满大厅卡片的 114×36 底框）。
// 做法：底板按测得的纯色重画（带同样的极浅竖向渐变与浅描边），文字从原图按亮度抠成
// alpha 蒙版后原尺寸贴回中心 —— 文字不会被拉伸变形。
// 原图备份在 build/logo-src/4d4y-original.png，可随时重跑本脚本。
// 运行：electron scripts/make-4d4y-logo.js

const fs = require('fs');
const path = require('path');
const { app, nativeImage } = require('electron');

const root = path.resolve(__dirname, '..');
const SRC = path.join(root, 'build/logo-src/4d4y-original.png');
const OUT = path.join(root, 'renderer/logos/4d4y.png');

const TARGET_W = 448;
const TARGET_H = 141; // 448/141 ≈ 3.18，卡片底框 114/36 ≈ 3.17
const RADIUS = 36; // 渲染时约 9px，与 .card-logo 的圆角对齐
// 文字占底板的比例。横向是唯一的上限：原字宽 346，448 的底板留 12px 边
// （渲染到卡片上只有 3px），再大就顶到圆角。纵向在此基础上再拉 8%，
// 这点纵向拉伸肉眼看不出来，却能把 141 高的板子填得更满、不至于上下空一条。
const MARGIN_X = 12;
const STRETCH_Y = 1.08;

app.disableHardwareAcceleration();

app.whenReady().then(() => {
  const img = nativeImage.createFromPath(SRC);
  const { width: sw, height: sh } = img.getSize();
  const src = img.toBitmap(); // BGRA
  const at = (x, y) => {
    const i = (y * sw + x) * 4;
    return { r: src[i + 2], g: src[i + 1], b: src[i], a: src[i + 3] };
  };
  const lum = (c) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;

  // 1) 底板本来就不是一个纯色：中间深（亮度 147）、两端亮（175），
  //    是一条左右对称的渐变。取 y=8 这一行（文字上方）逐列上色，才能还原它的层次，
  //    顺便让白字在中间区域有足够对比度。
  const colColor = [];
  for (let x = 0; x < sw; x++) colColor.push(at(x, 8));
  const plateLumAt = (x) => lum(colColor[Math.min(sw - 1, Math.max(0, x))]);

  // 文字蒙版：亮度明显高于所在列的底板色才算
  const alphaWith = (c, plateLum) => {
    const v = (lum(c) - plateLum) / (255 - plateLum);
    return v <= 0.06 ? 0 : Math.min(1, v);
  };
  const alphaOf = (c, x) => alphaWith(c, plateLumAt(x));

  let minX = sw, minY = sh, maxX = -1, maxY = -1;
  // 原图四角是白的（不是透明），半径约 20px；这些白角亮度与文字相同，
  // 定包围盒时必须排除，否则会把整张图都算成“文字”。
  const inCorner = (x, y) =>
    (x < 26 || x >= sw - 26) && (y < 26 || y >= sh - 26);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (inCorner(x, y)) continue;
      // 阈值要低：0.55 会把字形边缘那一圈抗锯齿像素判成底板，
      // 包围盒因此往里缩 2～3px，放大后第一个「4」就像被切了平口。
      if (alphaOf(at(x, y), x) > 0.18) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  minX = Math.max(0, minX - 1);
  minY = Math.max(0, minY - 1);
  maxX = Math.min(sw - 1, maxX + 1);
  maxY = Math.min(sh - 1, maxY + 1);
  const textW = maxX - minX + 1;
  const textH = maxY - minY + 1;

  // 2) 新画布：圆角矩形底板，逐列用原图的真实配色（中间深、两端亮的渐变）
  const W = TARGET_W;
  const H = TARGET_H;
  const out = Buffer.alloc(W * H * 4);
  const inRounded = (x, y) => {
    const cx = Math.min(Math.max(x + 0.5, RADIUS), W - RADIUS);
    const cy = Math.min(Math.max(y + 0.5, RADIUS), H - RADIUS);
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - cy;
    return dx * dx + dy * dy <= RADIUS * RADIUS;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const c = colColor[Math.min(sw - 1, x)]; // 两侧都按 1:1 对齐原图列
      out[i] = c.b;
      out[i + 1] = c.g;
      out[i + 2] = c.r;
      out[i + 3] = inRounded(x, y) ? 255 : 0;
    }
  }

  // 3) 文字：按 TEXT_SCALE 双线性采样原图蒙版，贴到新画布中心（白色）
  // 按“目标宽度”反推缩放比例：包围盒随阈值略有浮动时，两侧留白仍然固定。
  const scaleX = (W - MARGIN_X * 2) / textW;
  const dstW = W - MARGIN_X * 2;
  const dstH = Math.round(textH * scaleX * STRETCH_Y);
  const scaleY = dstH / textH;
  const ox = Math.round((W - dstW) / 2);
  const oy = Math.round((H - dstH) / 2);

  const maskAt = (fx, fy) => {
    // 原图坐标的浮点采样
    const x = Math.min(sw - 1, Math.max(0, fx));
    const y = Math.min(sh - 1, Math.max(0, fy));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(sw - 1, x0 + 1);
    const y1 = Math.min(sh - 1, y0 + 1);
    const tx = x - x0;
    const ty = y - y0;
    const a00 = alphaOf(at(x0, y0), x0);
    const a10 = alphaOf(at(x1, y0), x1);
    const a01 = alphaOf(at(x0, y1), x0);
    const a11 = alphaOf(at(x1, y1), x1);
    return (
      a00 * (1 - tx) * (1 - ty) + a10 * tx * (1 - ty) + a01 * (1 - tx) * ty + a11 * tx * ty
    );
  };

  // 3) 文字：从原图蒙版重采样后贴到新画布中心（白色）。
  // 原字是细笔画的衬线体，直接双线性放大，笔画覆盖率会被摊薄成半透明灰。
  // 这里在目标像素周围取一圈偏移点求最大值（相当于向外扩 0.35px），
  // 笔画才会实；再对覆盖率做一次对比拉伸，边缘保持干净。
  const SPREAD = [
    [0, 0],
    [0.38, 0],
    [-0.38, 0],
    [0, 0.38],
    [0, -0.38],
    [0.27, 0.27],
    [-0.27, 0.27],
    [0.27, -0.27],
    [-0.27, -0.27]
  ];

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const sx = minX + (x + 0.5) / scaleX;
      const sy = minY + (y + 0.5) / scaleY;
      let a = 0;
      for (const [dx, dy] of SPREAD) {
        const v = maskAt(sx + dx / scaleX, sy + dy / scaleY);
        if (v > a) a = v;
      }
      // 对比拉伸：低覆盖直接归零，中高覆盖拉满，避免整片发灰
      const k = Math.min(1, Math.max(0, (a - 0.1) / 0.72));
      if (k <= 0.02) continue;
      const px = ox + x;
      const py = oy + y;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const i = (py * W + px) * 4;
      if (out[i + 3] === 0) continue; // 圆角外不画
      out[i] = Math.round(out[i] * (1 - k) + 255 * k);
      out[i + 1] = Math.round(out[i + 1] * (1 - k) + 255 * k);
      out[i + 2] = Math.round(out[i + 2] * (1 - k) + 255 * k);
    }
  }

  const result = nativeImage.createFromBitmap(out, { width: W, height: H, scaleFactor: 1 });
  fs.writeFileSync(OUT, result.toPNG());
  console.log(
    'written',
    OUT,
    `${W}x${H}`,
    'text',
    `${textW}x${textH}@${minX},${minY}`,
    '->',
    `${dstW}x${dstH}@${ox},${oy}`
  );
  app.exit(0);
});
