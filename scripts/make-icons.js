'use strict';
// 生成清晰的托盘图标：从 build/icon.png 做面积平均（预乘 alpha）缩放，
// 输出 build/tray-<size>.png，并打包成多尺寸 build/shortcut.ico / build/tray.ico
// 用法：node scripts/make-tray-icon.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function decodePng(buf) {
  if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not png');
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.slice(pos + 4, pos + 8).toString('ascii');
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('unsupported bit depth ' + bitDepth);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!channels) throw new Error('unsupported color type ' + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * channels);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      line[x] = v;
    }
    line.copy(out, y * stride);
    prev = line;
  }
  // 统一转 RGBA
  if (channels === 4) return { width, height, data: out };
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = out[i * 3]; rgba[i * 4 + 1] = out[i * 3 + 1]; rgba[i * 4 + 2] = out[i * 3 + 2]; rgba[i * 4 + 3] = 255;
  }
  return { width, height, data: rgba };
}

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// 预乘 alpha 的面积平均下采样：源为正方形 256，目标 size
function downscale(src, size) {
  const { width, height, data } = src;
  const out = Buffer.alloc(size * size * 4);
  const scale = width / size;
  for (let y = 0; y < size; y++) {
    const y0 = y * scale, y1 = (y + 1) * scale;
    for (let x = 0; x < size; x++) {
      const x0 = x * scale, x1 = (x + 1) * scale;
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        if (wy <= 0) continue;
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          if (wx <= 0) continue;
          const w = wx * wy;
          const i = (Math.min(sy, height - 1) * width + Math.min(sx, width - 1)) * 4;
          const al = data[i + 3] / 255;
          r += data[i] * al * w; g += data[i + 1] * al * w; b += data[i + 2] * al * w;
          a += al * w; wsum += w;
        }
      }
      const o = (y * size + x) * 4;
      const alpha = wsum ? a / wsum : 0;
      if (alpha > 0.0001) {
        out[o] = Math.round(r / (alpha * wsum));
        out[o + 1] = Math.round(g / (alpha * wsum));
        out[o + 2] = Math.round(b / (alpha * wsum));
      }
      out[o + 3] = Math.round(alpha * 255);
    }
  }
  return { width: size, height: size, data: out };
}

// 小尺寸（16~24px）做一点反锐化，让对话气泡里的三条横线在通知区也能分开
function sharpen(img, amount) {
  const n = img.width, src = img.data, out = Buffer.from(src);
  const at = (x, y, c) => src[(Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))) * 4 + c];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      if (src[i + 3] < 250) continue;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          sum += at(x + dx, y + dy, c) * (dx === 0 && dy === 0 ? 4 : 1);
        }
        const blur = sum / 12;
        out[i + c] = Math.max(0, Math.min(255, Math.round(src[i + c] + amount * (src[i + c] - blur))));
      }
    }
  }
  out.copy(src);
  return img;
}

function cropToContent(img) {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return img;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    img.data.copy(data, y * w * 4, ((y + y0) * img.width + x0) * 4, ((y + y0) * img.width + x0 + w) * 4);
  }
  return { width: w, height: h, data };
}

// 32 位 BMP 图标条目（BITMAPINFOHEADER + 自下而上的 BGRA 像素 + 1bpp AND 掩码）。
// 小尺寸不用 PNG 压缩：Win32 LoadImage（Electron Windows 托盘 GetHICON 走的就是它）
// 对未压缩位图条目兼容性最好，能按通知区实际像素尺寸原样取图。
function encodeIcoDib(size, rgba) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);          // biSize
  header.writeInt32LE(size, 4);         // biWidth
  header.writeInt32LE(size * 2, 8);     // biHeight：XOR 图 + AND 掩码
  header.writeUInt16LE(1, 12);          // biPlanes
  header.writeUInt16LE(32, 14);         // biBitCount
  header.writeUInt32LE(0, 16);          // BI_RGB
  const xorSize = size * size * 4;
  const maskRow = Math.ceil(size / 32) * 4;
  const xor = Buffer.alloc(xorSize);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = ((size - 1 - y) * size + x) * 4;
      const d = (y * size + x) * 4;
      xor[d] = rgba[s + 2];
      xor[d + 1] = rgba[s + 1];
      xor[d + 2] = rgba[s];
      xor[d + 3] = rgba[s + 3];
    }
  }
  const mask = Buffer.alloc(maskRow * size); // 全 0，可见性交给 alpha 通道
  header.writeUInt32LE(xorSize + mask.length, 20);
  return Buffer.concat([header, xor, mask]);
}

function makeIco(entries) {
  // entries: [{size, data}]，data 可以是 PNG 或 32 位 BMP 条目
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(entries.length * 16);
  let offset = 6 + dir.length;
  const datas = [];
  entries.forEach((e, i) => {
    const o = i * 16;
    dir[o] = e.size >= 256 ? 0 : e.size;
    dir[o + 1] = e.size >= 256 ? 0 : e.size;
    dir[o + 2] = 0; dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(e.data.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += e.data.length;
    datas.push(e.data);
  });
  return Buffer.concat([header, dir, ...datas]);
}

function main() {
  const root = path.resolve(__dirname, '..');
  const src = decodePng(fs.readFileSync(path.join(root, 'build/icon.png')));
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];

  // 应用 / 快捷方式 / 任务栏图标：保留原来的 6px 透明边距，各尺寸都从 256 重新做面积平均
  const appEntries = sizes.map((size) => {
    const png = encodePng(size, size, downscale(src, size).data);
    return { size, data: png };
  });
  fs.writeFileSync(path.join(root, 'build/icon.ico'), makeIco(appEntries));
  fs.writeFileSync(path.join(root, 'build/shortcut.ico'), makeIco(appEntries));

  // 托盘图标：Windows 通知区按 DPI 缩放取 16×DPI 物理像素（125%=20、150%=24、175%=28、
  // 200%=32、225%=36、250%=40、275%=44、300%=48…），裁掉透明边距让图形撑满，每档都从 256 重采样。
  // ≤64px 以 32 位 BMP 条目写入 tray.ico，Windows LoadImage 可以直接按目标像素取对应条目。
  const full = cropToContent(src);
  const traySizes = [16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 128, 256];
  const trayEntries = [];
  const sharpenAmount = { 16: 0.9, 20: 0.6, 24: 0.4 };
  for (const size of traySizes) {
    const small = downscale(full, size);
    if (sharpenAmount[size]) sharpen(small, sharpenAmount[size]);
    const png = encodePng(size, size, small.data);
    if (size <= 64) fs.writeFileSync(path.join(root, `build/tray-${size}.png`), png);
    trayEntries.push({ size, data: size <= 64 ? encodeIcoDib(size, small.data) : png });
  }
  fs.writeFileSync(path.join(root, 'build/tray.ico'), makeIco(trayEntries));
  console.log('wrote build/icon.ico, build/shortcut.ico, build/tray.ico, build/tray-*.png');
}
if (require.main === module) main();
module.exports = { decodePng, encodePng, encodeIcoDib, makeIco };
