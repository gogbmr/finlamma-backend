// Best-effort redaction of identifying details from a LEARNER's own
// message before it's ever sent to an LLM provider (Groq or Anthropic) -
// never applied to what's stored in doubt_messages.content (that stays the
// learner's own words, visible only to them and, if flagged, to staff).
// This is defense-in-depth, not a guarantee: free-text street addresses in
// particular are not reliably regex-detectable (no fixed structure), so
// this targets the four structured identifier types the user explicitly
// named - phone numbers, emails, Aadhaar-like and PAN-like numbers - plus
// a narrow address heuristic (a PIN code immediately following a common
// address keyword), not a general "find any address" claim.
const PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "[redacted-email]", regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g },
  // Indian mobile numbers: 10 digits starting 6-9, optionally prefixed
  // +91/91/0 and with spaces/hyphens between groups.
  { label: "[redacted-phone]", regex: /(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g },
  // PAN: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).
  { label: "[redacted-id]", regex: /\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g },
  // Aadhaar: 12 digits, conventionally grouped 4-4-4.
  { label: "[redacted-id]", regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g },
  // A 6-digit PIN code immediately after a common address keyword - the
  // narrow, structural part of "address" this can actually catch.
  { label: "[redacted-address]", regex: /\b(?:pin\s*code|pincode|pin|address|house\s*no\.?|street|road|colony|sector)\b[^.\n]{0,20}\b\d{6}\b/gi },
];

export function stripPiiBeforeProviderCall(text: string): string {
  let result = text;
  for (const { label, regex } of PATTERNS) {
    result = result.replace(regex, label);
  }
  return result;
}
