// Packs PNG files into a Windows .ico, keeping each one as a PNG.
//
//   node scripts/make-ico.mjs out.ico 16.png 24.png ...
//
// ImageMagick writes every entry below 256 pixels as an uncompressed bitmap, which costs about
// 27 times the bytes for the same picture. An .ico is a header, one 16 byte record per size and
// then the files themselves, so packing the PNGs is easier than talking ImageMagick out of it.
import { readFileSync, writeFileSync } from "node:fs";

const [out, ...sources] = process.argv.slice(2);
if (!out || sources.length === 0) {
  console.error("usage: node scripts/make-ico.mjs out.ico in.png [in.png ...]");
  process.exit(1);
}

const images = sources.map((path) => {
  const data = readFileSync(path);
  // The width and height sit in the PNG's IHDR chunk, which always comes first.
  if (data.readUInt32BE(12) !== 0x49484452) throw new Error(`${path} is not a PNG`);
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  if (width > 256 || height > 256) throw new Error(`${path} is ${width}x${height}, over the 256 an .ico holds`);
  return { data, width, height };
});

const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2); // an icon, rather than a cursor
header.writeUInt16LE(images.length, 4);

let offset = header.length + images.length * 16;
const records = images.map(({ data, width, height }) => {
  const record = Buffer.alloc(16);
  record.writeUInt8(width === 256 ? 0 : width, 0); // 256 is written as 0, the one size that will not fit a byte
  record.writeUInt8(height === 256 ? 0 : height, 1);
  record.writeUInt16LE(1, 4); // colour planes
  record.writeUInt16LE(32, 6); // bits per pixel
  record.writeUInt32LE(data.length, 8);
  record.writeUInt32LE(offset, 12);
  offset += data.length;
  return record;
});

writeFileSync(out, Buffer.concat([header, ...records, ...images.map((i) => i.data)]));
