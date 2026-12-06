import zlib from "node:zlib";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, Buffer.from(data), crc]);
}

/**
 * Generates a deterministic RGBA PNG buffer without external binary fixtures.
 */
export function makePngBuffer({
  width,
  height,
  transparentBorder = false,
  noisy = false,
}: {
  width: number;
  height: number;
  transparentBorder?: boolean;
  noisy?: boolean;
}): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);

  let state = 1337;
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return (state >>> 24) & 0xff;
  };

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 4;
      const isBorder =
        transparentBorder &&
        (x < Math.floor(width * 0.15) ||
          x >= Math.ceil(width * 0.85) ||
          y < Math.floor(height * 0.15) ||
          y >= Math.ceil(height * 0.85));

      if (isBorder) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      } else if (noisy) {
        raw[idx] = (x * 7 + y * 3 + nextRand()) & 0xff;
        raw[idx + 1] = (y * 11 + nextRand()) & 0xff;
        raw[idx + 2] = (x * 5 + y * 5 + nextRand()) & 0xff;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 165;
        raw[idx + 1] = 96;
        raw[idx + 2] = 65;
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw);

  return Buffer.concat([
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function makePdfBuffer({
  label,
  pageCount = 1,
  pageWidth = 595,
  pageHeight = 842,
}: {
  label: string;
  pageCount?: number;
  pageWidth?: number;
  pageHeight?: number;
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.addPage([pageWidth, pageHeight]);
    page.drawRectangle({
      x: 40,
      y: pageHeight - 160,
      width: pageWidth - 80,
      height: 100,
      color: rgb(0.95, 0.93, 0.88),
    });
    page.drawText(`${label} — Page ${i + 1}`, {
      x: 56,
      y: pageHeight - 115,
      size: 20,
      font,
      color: rgb(0.04, 0.04, 0.03),
    });
  }

  return Buffer.from(await doc.save());
}

export async function makeHeavyImagePdfBuffer(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const pngBytes = makePngBuffer({
    width: 720,
    height: 540,
    transparentBorder: false,
    noisy: true,
  });
  const embedded = await doc.embedPng(pngBytes);
  const page = doc.addPage([600, 460]);
  page.drawImage(embedded, {
    x: 20,
    y: 20,
    width: 560,
    height: 420,
  });
  return Buffer.from(await doc.save());
}
