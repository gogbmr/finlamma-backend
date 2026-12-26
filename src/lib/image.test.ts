import { describe, expect, it } from "vitest";
import { getImageDimensions, imageContentType, imageExtension, isAnimatedImage, sniffImageType } from "./image";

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

describe("sniffImageType with allowGif", () => {
  it("recognizes GIF87a and GIF89a only when explicitly opted in", () => {
    expect(sniffImageType(Buffer.from("GIF87a", "ascii"), { allowGif: true })).toBe("gif");
    expect(sniffImageType(Buffer.from("GIF89a", "ascii"), { allowGif: true })).toBe("gif");
    expect(sniffImageType(Buffer.from("GIF89a", "ascii"))).toBeNull();
  });

  it("rejects a GIF-like header with an unrecognized version suffix", () => {
    expect(sniffImageType(Buffer.from("GIF99a", "ascii"), { allowGif: true })).toBeNull();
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
    expect(imageContentType("gif")).toBe("image/gif");
    expect(imageExtension("gif")).toBe("gif");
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

function makeGif(width: number, height: number): Buffer {
  const screen = Buffer.alloc(4);
  screen.writeUInt16LE(width, 0);
  screen.writeUInt16LE(height, 2);
  return Buffer.concat([Buffer.from("GIF89a", "ascii"), screen]);
}

// A minimal baseline JPEG: SOI, then one SOF0 segment (length 11: 1-byte
// precision + 2-byte height + 2-byte width + 1 component spec [3 bytes] +
// the 2-byte length field itself = 11) carrying the dimensions under test.
function makeJpeg(width: number, height: number): Buffer {
  const sof0 = Buffer.alloc(11);
  sof0.writeUInt16BE(11, 0); // segment length (includes itself)
  sof0[2] = 8; // precision
  sof0.writeUInt16BE(height, 3);
  sof0.writeUInt16BE(width, 5);
  sof0[7] = 1; // 1 component
  sof0[8] = 1; // component id
  sof0[9] = 0x11; // sampling factors
  sof0[10] = 0; // quant table id
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0]), sof0]);
}

describe("getImageDimensions", () => {
  it("reads width/height from a GIF's Logical Screen Descriptor, regardless of frame count", () => {
    expect(getImageDimensions(makeGif(358, 475), "gif")).toEqual({ width: 358, height: 475 });
    expect(getImageDimensions(makeGif(1920, 1080), "gif")).toEqual({ width: 1920, height: 1080 });
  });

  it("rejects a truncated GIF header", () => {
    expect(getImageDimensions(makeGif(358, 475).subarray(0, 8), "gif")).toBeNull();
  });

  it("reads width/height from a baseline JPEG's SOF0 segment", () => {
    expect(getImageDimensions(makeJpeg(1080, 1920), "jpeg")).toEqual({ width: 1080, height: 1920 });
    expect(getImageDimensions(makeJpeg(2, 2), "jpeg")).toEqual({ width: 2, height: 2 });
  });

  it("skips a non-SOF marker segment (e.g. APP0/JFIF) before finding SOF0", () => {
    const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0xde, 0xad]); // APP0, length 4, 2 bytes payload
    const withApp0 = Buffer.concat([Buffer.from([0xff, 0xd8]), app0, makeJpeg(640, 480).subarray(2)]);
    expect(getImageDimensions(withApp0, "jpeg")).toEqual({ width: 640, height: 480 });
  });

  it("rejects a JPEG missing the SOI marker", () => {
    expect(getImageDimensions(makeJpeg(100, 100).subarray(2), "jpeg")).toBeNull();
  });

  it("rejects a truncated JPEG with no SOF segment found", () => {
    expect(getImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00]), "jpeg")).toBeNull();
  });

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

// Flags byte for an extended ("VP8X") WebP - same payload shape
// makeWebpVp8x above builds, just with the Animation bit (0x02) set.
function makeWebpVp8xAnimated(width: number, height: number): Buffer {
  const still = makeWebpVp8x(width, height);
  const animated = Buffer.from(still);
  animated[20] = 0x02; // flags byte: Animation bit set, everything else 0
  return animated;
}

// A minimal APNG: a real PNG (IHDR), an "acTL" chunk (contents irrelevant -
// only its presence before IDAT matters), then an "IDAT" marker.
function makeApng(width: number, height: number): Buffer {
  return Buffer.concat([
    makePng(width, height),
    Buffer.from([0, 0, 0, 8]), // acTL chunk length (arbitrary)
    Buffer.from("acTL", "ascii"),
    Buffer.alloc(8),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from("IDAT", "ascii"),
  ]);
}

describe("isAnimatedImage", () => {
  it("recognizes an extended (VP8X) WebP with the Animation flag set", () => {
    expect(isAnimatedImage(makeWebpVp8xAnimated(100, 100), "webp")).toBe(true);
  });

  it("does not flag a still extended (VP8X) WebP", () => {
    expect(isAnimatedImage(makeWebpVp8x(100, 100), "webp")).toBe(false);
  });

  it("does not flag a plain VP8/VP8L WebP - neither sub-format has a VP8X container at all", () => {
    expect(isAnimatedImage(makeWebpVp8Lossy(100, 100), "webp")).toBe(false);
    expect(isAnimatedImage(makeWebpVp8Lossless(100, 100), "webp")).toBe(false);
  });

  it("recognizes an APNG by its acTL chunk appearing before IDAT", () => {
    expect(isAnimatedImage(makeApng(100, 100), "png")).toBe(true);
  });

  it("does not flag a plain PNG with no acTL chunk", () => {
    expect(isAnimatedImage(makePng(100, 100), "png")).toBe(false);
  });

  it("never flags a JPEG (no animation concept)", () => {
    expect(isAnimatedImage(makeJpeg(100, 100), "jpeg")).toBe(false);
  });
});
