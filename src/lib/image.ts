// "gif" added 2026-11-27 (founder decision) specifically for worlds'
// animated card-media upload - deliberately NOT auto-enabled for every
// existing sniffImageType() caller (badges/service.ts, mentors/service.ts,
// staff/service.ts, worlds/service.ts's existing static-art upload), none
// of which this task touches or means to change. Gated behind the new
// `allowGif` option below, default false, so every one of those untouched
// call sites keeps rejecting a GIF exactly as before with zero code change
// on their part - only a caller that explicitly opts in can ever get "gif"
// back from sniffImageType.
export type ImageType = "png" | "jpeg" | "webp" | "gif";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB

const IMAGE_CONTENT_TYPE: Record<ImageType, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const IMAGE_EXTENSION: Record<ImageType, string> = {
  png: "png",
  jpeg: "jpg",
  webp: "webp",
  gif: "gif",
};

// Sniffs the actual file format from its magic bytes - never trusts a
// client-supplied Content-Type header or filename/extension, both of which
// are trivially spoofed (e.g. an SVG - which can carry a <script> payload -
// renamed to "art.png" with Content-Type: image/png would sail through a
// check based on either). Returns null for anything that doesn't match one
// of the allowed formats, including SVG, PDF, HTML or arbitrary bytes -
// there is no "unknown, allow anyway" case. `allowGif` defaults to false -
// see the ImageType comment above for why this isn't just always-on.
export function sniffImageType(bytes: Buffer, options?: { allowGif?: boolean }): ImageType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }

  // GIF87a or GIF89a - the only two real GIF header versions. Only
  // detected when explicitly opted in (see the ImageType/function comments
  // above) - every other caller gets null for GIF bytes, same as today.
  if (
    options?.allowGif &&
    bytes.length >= 6 &&
    bytes.subarray(0, 3).toString("ascii") === "GIF" &&
    (bytes.subarray(3, 6).toString("ascii") === "87a" || bytes.subarray(3, 6).toString("ascii") === "89a")
  ) {
    return "gif";
  }

  return null;
}

// contest-images (founder decision, 2026-12-26): a still-images-only caller
// (contest cards) needs to reject an animated WebP or APNG even though
// sniffImageType already happily recognizes both formats for animated OR
// still content - GIF is handled separately (it's simply never passed
// `allowGif: true` by such a caller, so sniffImageType already returns null
// for it). Same "byte-sniff the real thing, never trust a container label"
// stance as every other check in this file. `type` must already be the
// value sniffImageType returned for these same bytes, never re-derived here.
export function isAnimatedImage(bytes: Buffer, type: ImageType): boolean {
  if (type === "webp") {
    // Only the extended "VP8X" container can carry animation - its Flags
    // byte (offset 20, right after the 12-byte RIFF/WEBP header + 4-byte
    // "VP8X" fourCC + 4-byte chunk size) has the Animation bit at 0x02 per
    // the WebP spec. A plain VP8/VP8L WebP has no VP8X chunk at all and so
    // is never animated.
    if (bytes.length < 21) return false;
    const fourCc = bytes.subarray(12, 16).toString("ascii");
    if (fourCc !== "VP8X") return false;
    return (bytes[20]! & 0x02) !== 0;
  }
  if (type === "png") {
    // APNG: an "acTL" (animation control) chunk appears somewhere before
    // the first "IDAT" - its mere presence (not the frame count) is what
    // marks the file as animated, per the APNG spec.
    const acTlIndex = bytes.indexOf("acTL", 0, "ascii");
    if (acTlIndex === -1) return false;
    const idatIndex = bytes.indexOf("IDAT", 0, "ascii");
    return idatIndex === -1 || acTlIndex < idatIndex;
  }
  return false; // jpeg has no animation concept; gif is rejected upstream by callers that care
}

export function imageContentType(type: ImageType): string {
  return IMAGE_CONTENT_TYPE[type];
}

export function imageExtension(type: ImageType): string {
  return IMAGE_EXTENSION[type];
}

// avatars feature (2026-12-20, founder decision): reads width/height straight
// from an image's own header bytes - same "never trust anything outside
// the real bytes" stance as sniffImageType above, so staff's "must be
// square" rule (src/server/avatars/service.ts) can't be bypassed by a
// non-square image wrapped in a correct-looking container. Deliberately
// hand-rolled rather than a new npm dependency (founder decision,
// 2026-12-20) - `type` must already be the value sniffImageType returned for
// these same bytes, never re-derived here. Returns null (never throws) for a
// malformed/truncated header, same "absence is a clean rejection, not a
// crash" contract as sniffImageType - callers that only use this for a
// non-blocking warning (world-backgrounds, below) treat null as "unknown,
// don't warn", never as a reason to reject the upload.
//
// GIF and JPEG support added for world-backgrounds (founder decision,
// 2026-12-25): uploadWorldBackgroundImage warns (but never blocks) when an
// upload is smaller than 1080x1920, across all 4 formats it accepts -
// PNG/WebP already had a reader; GIF and JPEG didn't need one until now.
export function getImageDimensions(
  bytes: Buffer,
  type: ImageType,
): { width: number; height: number } | null {
  if (type === "gif") {
    // GIF87a/GIF89a: 6-byte signature, then the Logical Screen Descriptor's
    // first 4 bytes are width then height, both little-endian uint16 - this
    // is the canvas size for every frame of an animated GIF too, so it's
    // read once here regardless of frame count.
    if (bytes.length < 10) return null;
    const width = bytes.readUInt16LE(6);
    const height = bytes.readUInt16LE(8);
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  }

  if (type === "jpeg") {
    return readJpegDimensions(bytes);
  }

  if (type === "png") {
    // 8-byte signature + 4-byte chunk length + 4-byte "IHDR" tag = 16, then
    // IHDR's own payload starts with width (4 bytes BE) then height (4
    // bytes BE) - IHDR is always the first chunk right after the signature
    // per the PNG spec, so this fixed offset never varies.
    if (bytes.length < 24) return null;
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  }

  // WebP: 12-byte "RIFF"+size+"WEBP" header, then one chunk whose own
  // 4-byte fourCC at offset 12-15 says which of the three sub-formats this
  // is - each lays out width/height differently in its payload (offset 20
  // onward, i.e. right after the fourCC + 4-byte chunk-size pair at 16-19).
  if (bytes.length < 21) return null;
  const fourCc = bytes.subarray(12, 16).toString("ascii");

  if (fourCc === "VP8X") {
    // Extended format: byte 20 is a flags byte, bytes 21-23 are reserved,
    // then a 24-bit (little-endian) width-minus-1 at 24-26 and a 24-bit
    // height-minus-1 at 27-29.
    if (bytes.length < 30) return null;
    const width = bytes[24]! + (bytes[25]! << 8) + (bytes[26]! << 16) + 1;
    const height = bytes[27]! + (bytes[28]! << 8) + (bytes[29]! << 16) + 1;
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  }

  if (fourCc === "VP8 ") {
    // Simple lossy: a 3-byte frame tag, then the fixed 3-byte sync code
    // (0x9d 0x01 0x2a), then two little-endian 16-bit fields whose low 14
    // bits are width/height (the top 2 bits are an unrelated scale factor).
    if (bytes.length < 30) return null;
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = bytes.readUInt16LE(26) & 0x3fff;
    const height = bytes.readUInt16LE(28) & 0x3fff;
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  }

  if (fourCc === "VP8L") {
    // Lossless: a fixed 1-byte signature (0x2f), then a packed little-endian
    // 32-bit field: 14-bit width-minus-1, 14-bit height-minus-1, then 4 more
    // bits (alpha flag + version) this function doesn't need.
    if (bytes.length < 25) return null;
    if (bytes[20] !== 0x2f) return null;
    const packed = bytes.readUInt32LE(21);
    const width = (packed & 0x3fff) + 1;
    const height = ((packed >> 14) & 0x3fff) + 1;
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  }

  return null;
}

// Walks a JPEG's marker segments right after the fixed 2-byte SOI (0xFFD8)
// looking for a Start-Of-Frame marker (0xFFC0-0xFFCF, excluding 0xFFC4/C8/CC
// - DHT/JPG/DAC, which share that numeric range but aren't SOF markers).
// Every marker is 0xFF followed by a non-0x00/0xFF type byte; markers other
// than the standalone ones (0xD0-0xD9, 0x01) carry a 2-byte big-endian
// length covering themselves. A SOF segment's payload is 1 byte precision,
// then height (2 bytes BE), then width (2 bytes BE) - note height before
// width, the opposite order from this function's own return shape. Bails
// out (returns null) on any malformed/truncated/unrecognized structure
// rather than guessing - same "absence is a clean rejection" contract as
// every other branch in getImageDimensions above.
function readJpegDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1]!;
    offset += 2;

    // Standalone markers with no length/payload: RST0-RST7, TEM. SOI/EOI
    // are handled outside this loop (SOI at entry, EOI would just end the
    // scan - neither carries a SOF so hitting one here means "not found").
    if ((marker >= 0xd0 && marker <= 0xd9) || marker === 0x01) continue;

    if (offset + 2 > bytes.length) return null;
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2) return null;

    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      if (offset + 7 > bytes.length) return null;
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    }

    offset += segmentLength;
  }

  return null;
}
