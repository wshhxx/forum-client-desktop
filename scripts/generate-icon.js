'use strict';

// 生成 256x256 应用图标：蓝色圆角底板 + 白色对话气泡。
// 纯 Node 实现，不依赖图像库。输出 build/icon.png 与 build/icon.ico。
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 256;
const SS = 2; // 超采样抗锯齿
const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function inRoundRect(px, py, x0, y0, x1, y1, r) {
  const cx = clamp(px, x0 + r, x1 - r);
  const cy = clamp(py, y0 + r, y1 - r);
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

function inCapsule(px, py, x0, y0, x1, y1, r) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? clamp(((px - x0) * dx + (py - y0) * dy) / len2, 0, 1) : 0;
  const qx = x0 + t * dx;
  const qy = y0 + t * dy;
  return (px - qx) ** 2 + (py - qy) ** 2 <= r * r;
}

function inTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  return (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
}

function coverage(x, y, hit) {
  let count = 0;
  for (let sy = 0; sy < SS; sy++) {
    for (let sx = 0; sx < SS; sx++) {
      if (hit(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS)) count++;
    }
  }
  return count / (SS * SS);
}

function mix(dst, src, a) {
  dst[0] = lerp(dst[0], src[0], a);
  dst[1] = lerp(dst[1], src[1], a);
  dst[2] = lerp(dst[2], src[2], a);
  dst[3] = lerp(dst[3], src[3], a);
}

const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const row = y * (1 + SIZE * 4);
  raw[row] = 0;
  for (let x = 0; x < SIZE; x++) {
    const px = [0, 0, 0, 0];

    // 底板：圆角矩形 + 对角线渐变
    const bg = coverage(x, y, (a, b) => inRoundRect(a, b, 6, 6, 250, 250, 52));
    if (bg > 0) {
      const t = clamp((x + y) / (SIZE * 2), 0, 1);
      mix(px, [lerp(52, 29, t), lerp(126, 78, t), lerp(235, 160, t), 255], bg);
    }

    // 气泡主体
    const bubble = coverage(x, y, (a, b) => inRoundRect(a, b, 48, 62, 208, 166, 22));
    const tail = coverage(x, y, (a, b) => inTriangle(a, b, 90, 160, 84, 194, 126, 160));
    const white = clamp(bubble + tail, 0, 1);
    if (white > 0) mix(px, [255, 255, 255, 255], white);

    // 气泡内三条短线
    const lines = [
      [80, 96, 176, 96, 6],
      [80, 120, 156, 120, 6],
      [80, 144, 134, 144, 6]
    ];
    for (const [x0, y0, x1, y1, r] of lines) {
      const c = coverage(x, y, (a, b) => inCapsule(a, b, x0, y0, x1, y1, r));
      if (c > 0) mix(px, [37, 99, 235, 255], c);
    }

    const off = row + 1 + x * 4;
    raw[off] = Math.round(px[0]);
    raw[off + 1] = Math.round(px[1]);
    raw[off + 2] = Math.round(px[2]);
    raw[off + 3] = Math.round(px[3]);
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);
fs.writeFileSync(path.join(outDir, 'icon.png'), png);

// 多尺寸 ICO：桌面快捷方式常用 16/32/48，必须提供对应尺寸的位图条目，
// 否则 Windows 可能退回默认图标。小尺寸用 BMP(DIB)，大尺寸用 PNG。
function resizeRGBA(src, srcSize, dstSize) {
  const out = Buffer.alloc(dstSize * dstSize * 4);
  const scale = srcSize / dstSize;
  for (let y = 0; y < dstSize; y++) {
    const y0 = Math.floor(y * scale);
    const y1 = Math.min(srcSize, Math.ceil((y + 1) * scale));
    for (let x = 0; x < dstSize; x++) {
      const x0 = Math.floor(x * scale);
      const x1 = Math.min(srcSize, Math.ceil((x + 1) * scale));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const o = (sy * srcSize + sx) * 4;
          const alpha = src[o + 3] / 255;
          r += src[o] * alpha;
          g += src[o + 1] * alpha;
          b += src[o + 2] * alpha;
          a += src[o + 3];
          n++;
        }
      }
      if (!n) continue;
      const d = (y * dstSize + x) * 4;
      const aa = a / n;
      const factor = aa ? 255 / aa : 0;
      out[d] = Math.min(255, Math.round(r * factor / n));
      out[d + 1] = Math.min(255, Math.round(g * factor / n));
      out[d + 2] = Math.min(255, Math.round(b * factor / n));
      out[d + 3] = Math.round(aa);
    }
  }
  return out;
}

function encodePng(rgba, size) {
  const stride = size * 4;
  const scanlines = Buffer.alloc(size * (1 + stride));
  for (let y = 0; y < size; y++) {
    scanlines[y * (1 + stride)] = 0;
    rgba.copy(scanlines, y * (1 + stride) + 1, y * stride, (y + 1) * stride);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8;
  head[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(scanlines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function encodeDib(rgba, size) {
  const maskStride = Math.ceil(size / 32) * 4;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(size * size * 4 + maskStride * size, 20);

  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const srcRow = (size - 1 - y) * size * 4;
    for (let x = 0; x < size; x++) {
      const s = srcRow + x * 4;
      const d = (y * size + x) * 4;
      pixels[d] = rgba[s + 2];
      pixels[d + 1] = rgba[s + 1];
      pixels[d + 2] = rgba[s];
      pixels[d + 3] = rgba[s + 3];
    }
  }
  return Buffer.concat([header, pixels, Buffer.alloc(maskStride * size)]);
}

const sizes = [16, 32, 48, 64, 128, 256];
const images = sizes.map((size) => {
  const rgba = resizeRGBA(raw, SIZE, size);
  return { size, data: encodePng(rgba, size) };
});

// rcedit 只接受单条目 ICO，exe 资源仍用 256x256 PNG。
const singleHeader = Buffer.alloc(6);
singleHeader.writeUInt16LE(0, 0);
singleHeader.writeUInt16LE(1, 2);
singleHeader.writeUInt16LE(1, 4);
const singleEntry = Buffer.alloc(16);
singleEntry[0] = 0;
singleEntry[1] = 0;
singleEntry.writeUInt16LE(1, 4);
singleEntry.writeUInt16LE(32, 6);
singleEntry.writeUInt32LE(png.length, 8);
singleEntry.writeUInt32LE(22, 12);
fs.writeFileSync(
  path.join(outDir, 'icon.ico'),
  Buffer.concat([singleHeader, singleEntry, png])
);

// 桌面快捷方式显式指向多尺寸 ICO，提供 16/32/48 等 Windows 常用尺寸。
const multiHeader = Buffer.alloc(6);
multiHeader.writeUInt16LE(0, 0);
multiHeader.writeUInt16LE(1, 2);
multiHeader.writeUInt16LE(images.length, 4);
let offset = 6 + images.length * 16;
const entries = images.map((image) => {
  const entry = Buffer.alloc(16);
  entry[0] = image.size === 256 ? 0 : image.size;
  entry[1] = image.size === 256 ? 0 : image.size;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(image.data.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += image.data.length;
  return entry;
});
const shortcutPath = path.join(outDir, 'shortcut.ico');
fs.writeFileSync(
  shortcutPath,
  Buffer.concat([multiHeader, ...entries, ...images.map((image) => image.data)])
);

console.log('ICON_OK', png.length, 'shortcut sizes', sizes.join(','));
