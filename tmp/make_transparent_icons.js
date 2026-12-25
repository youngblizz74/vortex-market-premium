import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createPngBuffer(width, height, pixelGenerator) {
  // Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const ihdrChunk = makeChunk('IHDR', ihdr);

  // Raw pixel data with filter byte (0) per scanline
  const rowSize = 1 + width * 4;
  const rawData = Buffer.alloc(rowSize * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawData[rowOffset] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const [r, g, b, a] = pixelGenerator(x, y, width, height);
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(rawData);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = crc32(crcInput);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// CRC32 implementation
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Draw a glowing emerald green V symbol on transparent background
function vortexVoxelGenerator(x, y, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const scale = w / 512;

  // Normalized coordinates centered at 0,0
  const nx = (x - cx) / scale;
  const ny = (y - cy) / scale;

  // Draw a sleek V shape and glowing core
  // V shape: left stroke and right stroke meeting at bottom center
  const absX = Math.abs(nx);
  const strokeWidth = 36;
  const halfWidth = 140;
  const topY = -130;
  const bottomY = 140;

  let alpha = 0;
  let r = 16, g = 185, b = 129; // Emerald #10B981

  // Check if inside V letter strokes
  // Left stroke: from (-halfWidth, topY) to (0, bottomY)
  // Right stroke: from (halfWidth, topY) to (0, bottomY)
  if (ny >= topY && ny <= bottomY) {
    const expectedXLeft = -halfWidth * (1 - (ny - topY) / (bottomY - topY));
    const expectedXRight = halfWidth * (1 - (ny - topY) / (bottomY - topY));
    
    const distLeft = Math.abs(nx - expectedXLeft);
    const distRight = Math.abs(nx - expectedXRight);
    const dist = Math.min(distLeft, distRight);

    if (dist <= strokeWidth / 2) {
      const edgeFade = 1 - dist / (strokeWidth / 2);
      alpha = Math.floor(255 * Math.min(1, edgeFade * 1.5));
      // Make gradient brighter towards top
      r = 52; g = 211; b = 153; // #34D399
    }
  }

  // Also add a subtle outer glow circle in center
  const distCenter = Math.sqrt(nx * nx + ny * ny);
  if (distCenter < 180) {
    const glow = Math.max(0, 1 - distCenter / 180);
    if (alpha === 0 && glow > 0.6) {
      alpha = Math.floor(35 * glow);
      r = 16; g = 185; b = 129;
    }
  }

  return [r, g, b, alpha];
}

const sizes = [192, 512];
const files = [
  'public/pwa-192x192.png',
  'public/pwa-512x512.png',
  'public/admin-pwa-192x192.png',
  'public/admin-pwa-512x512.png',
  'public/apple-touch-icon.png',
];

for (const filePath of files) {
  const sz = filePath.includes('192') || filePath.includes('apple-touch') ? 192 : 512;
  const buf = createPngBuffer(sz, sz, vortexVoxelGenerator);
  fs.writeFileSync(path.resolve('/app/applet', filePath), buf);
  console.log(`Generated transparent icon: ${filePath} (${sz}x${sz})`);
}
