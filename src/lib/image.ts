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

export function imageContentType(type: ImageType): string {
  return IMAGE_CONTENT_TYPE[type];
}

export function imageExtension(type: ImageType): string {
  return IMAGE_EXTENSION[type];
}

// avatars feature (2026-12-20, founder decision): reads width/height straight
// from a PNG/WebP's own header bytes - same "never trust anything outside
// the real bytes" stance as sniffImageType above, so staff's "must be
// square" rule (src/server/avatars/service.ts) can't be bypassed by a
// non-square image wrapped in a correct-looking container. Deliberately
// hand-rolled rather than a new npm dependency (founder decision,
// 2026-12-20) - only PNG and WebP are implemented since those are the only
// two formats avatars accepts; `type` must already be the value
// sniffImageType returned for these same bytes, never re-derived here.
// Returns null (never throws) for a malformed/truncated header, same
// "absence is a clean rejection, not a crash" contract as sniffImageType.
export function getImageDimensions(
  bytes: Buffer,
  type: "png" | "webp",
): { width: number; height: number } | null {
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
