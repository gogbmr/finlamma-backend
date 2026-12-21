import { describe, expect, it } from "vitest";
import { getImageDimensions, imageContentType, imageExtension, sniffImageType } from "./image";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const WEBP_BYTES = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0, 0, 0]), // chunk size, arbitrary
  Buffer.from("WEBP", "ascii"),
]);

describe("sniffImageType", () => {
  it("recognizes a real PNG by its magic bytes", () => {
    expect(sniffImageType(PNG_BYTES)).toBe("png");
  });

  it("recognizes a real JPEG by its magic bytes", () => {
    expect(sniffImageType(JPEG_BYTES)).toBe("jpeg");
  });

  it("recognizes a real WebP by its RIFF/WEBP markers", () => {
    expect(sniffImageType(WEBP_BYTES)).toBe("webp");
  });

  it("rejects an SVG even when it would be labeled image/png by a client - text content never matches any signature", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "utf8");
    expect(sniffImageType(svg)).toBeNull();
  });

  it("rejects a GIF - only PNG/JPEG/WebP are allowed", () => {
    const gif = Buffer.from("GIF89a", "ascii");
    expect(sniffImageType(gif)).toBeNull();
  });

  it("rejects a PDF", () => {
    const pdf = Buffer.from("%PDF-1.4", "ascii");
    expect(sniffImageType(pdf)).toBeNull();
  });

  it("rejects an empty buffer", () => {
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });

  it("rejects a truncated/malformed PNG header", () => {
    expect(sniffImageType(PNG_BYTES.subarray(0, 4))).toBeNull();
  });

  it("rejects arbitrary random bytes", () => {
    expect(sniffImageType(Buffer.from([0x01, 0x02, 0x03, 0x04, 0x05]))).toBeNull();
  });

  it("ignores content entirely after the signature - detection is signature-only, not filename or declared type", () => {
    // A PNG signature followed by garbage is still a PNG as far as the
    // upload boundary cares (the actual image codec will reject genuinely
    // corrupt pixel data later); the point under test is that detection
    // never consults a filename or Content-Type, only these bytes.
    const pngWithGarbage = Buffer.concat([PNG_BYTES, Buffer.from("not real image data")]);
    expect(sniffImageType(pngWithGarbage)).toBe("png");
  });
});

describe("imageContentType / imageExtension", () => {
  it("maps each detected type to its canonical MIME type and extension", () => {
    expect(imageContentType("png")).toBe("image/png");
    expect(imageExtension("png")).toBe("png");
    expect(imageContentType("jpeg")).toBe("image/jpeg");
    expect(imageExtension("jpeg")).toBe("jpg");
    expect(imageContentType("webp")).toBe("image/webp");
    expect(imageExtension("webp")).toBe("webp");
  });
});

function makePng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from([0, 0, 0, 13]), // IHDR chunk length
    Buffer.from("IHDR", "ascii"),
    ihdr,
  ]);
}

function webpHeader(fourCc: string, chunkSize: number): Buffer {
  const chunkSizeBytes = Buffer.alloc(4);
  chunkSizeBytes.writeUInt32LE(chunkSize, 0);
  return Buffer.concat([
    Buffer.from("RIFF", "ascii"),
    Buffer.from([0, 0, 0, 0]), // overall RIFF size, irrelevant to dimension parsing
    Buffer.from("WEBP", "ascii"),
    Buffer.from(fourCc, "ascii"),
    chunkSizeBytes,
  ]);
}

function makeWebpVp8x(width: number, height: number): Buffer {
  const payload = Buffer.alloc(10);
  payload[0] = 0; // flags
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  payload[4] = wMinus1 & 0xff;
  payload[5] = (wMinus1 >> 8) & 0xff;
  payload[6] = (wMinus1 >> 16) & 0xff;
  payload[7] = hMinus1 & 0xff;
  payload[8] = (hMinus1 >> 8) & 0xff;
  payload[9] = (hMinus1 >> 16) & 0xff;
  return Buffer.concat([webpHeader("VP8X", payload.length), payload]);
}

function makeWebpVp8Lossy(width: number, height: number): Buffer {
  const payload = Buffer.alloc(10);
  // bytes 0-2: frame tag (arbitrary, unused by the parser)
  payload[3] = 0x9d;
  payload[4] = 0x01;
  payload[5] = 0x2a;
  payload.writeUInt16LE(width & 0x3fff, 6);
  payload.writeUInt16LE(height & 0x3fff, 8);
  return Buffer.concat([webpHeader("VP8 ", payload.length), payload]);
}

function makeWebpVp8Lossless(width: number, height: number): Buffer {
  const payload = Buffer.alloc(5);
  payload[0] = 0x2f; // signature
  const packed = (width - 1) | ((height - 1) << 14);
  payload.writeUInt32LE(packed >>> 0, 1);
  return Buffer.concat([webpHeader("VP8L", payload.length), payload]);
}

describe("getImageDimensions", () => {
  it("reads width/height from a PNG's IHDR chunk", () => {
    expect(getImageDimensions(makePng(300, 300), "png")).toEqual({ width: 300, height: 300 });
    expect(getImageDimensions(makePng(640, 480), "png")).toEqual({ width: 640, height: 480 });
  });

  it("rejects a truncated PNG header", () => {
    expect(getImageDimensions(makePng(300, 300).subarray(0, 18), "png")).toBeNull();
  });

  it("reads width/height from an extended WebP (VP8X)", () => {
    expect(getImageDimensions(makeWebpVp8x(256, 256), "webp")).toEqual({ width: 256, height: 256 });
  });

  it("reads width/height from a simple lossy WebP (VP8)", () => {
    expect(getImageDimensions(makeWebpVp8Lossy(128, 128), "webp")).toEqual({ width: 128, height: 128 });
  });

  it("reads width/height from a lossless WebP (VP8L)", () => {
    expect(getImageDimensions(makeWebpVp8Lossless(64, 64), "webp")).toEqual({ width: 64, height: 64 });
  });

  it("rejects a VP8 chunk with the wrong sync code", () => {
    const bad = makeWebpVp8Lossy(128, 128);
    bad[23] = 0x00; // corrupt the fixed 0x9d 0x01 0x2a sync code
    expect(getImageDimensions(bad, "webp")).toBeNull();
  });

  it("rejects a VP8L chunk with the wrong signature byte", () => {
    const bad = makeWebpVp8Lossless(64, 64);
    bad[20] = 0x00;
    expect(getImageDimensions(bad, "webp")).toBeNull();
  });

  it("rejects an unrecognized WebP sub-format fourCC", () => {
    expect(getImageDimensions(webpHeader("ANIM", 0), "webp")).toBeNull();
  });

  it("rejects an empty/short buffer for either type", () => {
    expect(getImageDimensions(Buffer.alloc(0), "png")).toBeNull();
    expect(getImageDimensions(Buffer.alloc(0), "webp")).toBeNull();
  });
});
