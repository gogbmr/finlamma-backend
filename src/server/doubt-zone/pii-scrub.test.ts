import { describe, expect, it } from "vitest";
import { stripPiiBeforeProviderCall } from "./pii-scrub";

describe("stripPiiBeforeProviderCall", () => {
  it("redacts an email address", () => {
    expect(stripPiiBeforeProviderCall("contact me at deepak.b@example.com please")).toBe(
      "contact me at [redacted-email] please",
    );
  });

  it("redacts an Indian mobile number, with or without a +91 prefix", () => {
    expect(stripPiiBeforeProviderCall("call me on 9876543210")).toBe("call me on [redacted-phone]");
    expect(stripPiiBeforeProviderCall("call me on +91 98765 43210")).toBe("call me on [redacted-phone]");
  });

  it("redacts a PAN-like 10-character alphanumeric code", () => {
    expect(stripPiiBeforeProviderCall("my PAN is ABCDE1234F")).toBe("my PAN is [redacted-id]");
  });

  it("redacts a 12-digit Aadhaar-like number grouped in 4s", () => {
    expect(stripPiiBeforeProviderCall("aadhaar 1234 5678 9012")).toBe("aadhaar [redacted-id]");
  });

  it("redacts a PIN code when it follows a common address keyword", () => {
    expect(stripPiiBeforeProviderCall("I live near Sector 5, pin code 110001")).toBe(
      "I live near [redacted-address]",
    );
  });

  it("leaves ordinary finance text with no PII untouched", () => {
    const text = "What is a mutual fund and how does SIP work?";
    expect(stripPiiBeforeProviderCall(text)).toBe(text);
  });

  it("does not touch an ordinary 6-digit number with no address keyword nearby (e.g. a price or index level)", () => {
    expect(stripPiiBeforeProviderCall("the Sensex crossed 123456 points today")).toBe(
      "the Sensex crossed 123456 points today",
    );
  });

  it("redacts every identifier type in one message", () => {
    const result = stripPiiBeforeProviderCall(
      "I'm deepak, email deepak@example.com, phone 9876543210, PAN ABCDE1234F, aadhaar 1234 5678 9012",
    );
    expect(result).not.toMatch(/deepak@example\.com|9876543210|ABCDE1234F|1234 5678 9012/);
  });
});
