import { describe, expect, it } from "vitest";
import {
  aggregateToSessionBuckets,
  assertRangeAllowedForInterval,
  computeChartWindow,
  hasMoreAfterPage,
  parseBeforeCursor,
  parseChartInterval,
  parseChartRange,
} from "./chart-candles";
import type { Candle } from "./types";

describe("assertRangeAllowedForInterval", () => {
  it("allows a base range for every interval", () => {
    expect(() => assertRangeAllowedForInterval("15m", "1D")).not.toThrow();
    expect(() => assertRangeAllowedForInterval("1h", "1Y")).not.toThrow();
  });

  it("allows 5Y/MAX for 1w/1mo (the founder's '+ longer for 1w/1mo' spec)", () => {
    expect(() => assertRangeAllowedForInterval("1w", "5Y")).not.toThrow();
    expect(() => assertRangeAllowedForInterval("1mo", "MAX")).not.toThrow();
  });

  it("rejects 5Y/MAX for an intraday interval", () => {
    expect(() => assertRangeAllowedForInterval("15m", "5Y")).toThrow(/VALIDATION_FAILED|range/i);
    expect(() => assertRangeAllowedForInterval("1h", "MAX")).toThrowError(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
  });

  it("rejects a too-short range for 1w/1mo", () => {
    expect(() => assertRangeAllowedForInterval("1w", "1D")).toThrowError(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
    expect(() => assertRangeAllowedForInterval("1mo", "3M")).toThrowError(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
  });
});

describe("computeChartWindow", () => {
  const nowMs = Date.parse("2026-12-14T10:00:00.000Z");

  it("ends at now when no cursor is given, spanning `range`'s own window", () => {
    const window = computeChartWindow("5D", undefined, undefined, nowMs);

    expect(window.periodEndMs).toBe(nowMs);
    expect(window.periodStartMs).toBe(nowMs - 5 * 86_400_000);
    expect(window.cappedAtHistoryFloor).toBe(false);
  });

  it("ends 1ms before the cursor on a scroll-back page, never re-including the same bar", () => {
    const before = new Date(nowMs);
    const window = computeChartWindow("1D", before, undefined, nowMs);

    expect(window.periodEndMs).toBe(nowMs - 1);
    expect(window.periodStartMs).toBe(nowMs - 1 - 86_400_000);
  });

  it("clamps periodStartMs to the history cap and flags cappedAtHistoryFloor", () => {
    // 30-day cap (1m), but a "MAX" window would ask for ~100 years back.
    const window = computeChartWindow("MAX", undefined, 30, nowMs);

    expect(window.periodStartMs).toBe(nowMs - 30 * 86_400_000);
    expect(window.cappedAtHistoryFloor).toBe(true);
  });

  it("never caps when no capDays is given (e.g. Twelve Data, or 1d/1w/1mo on Yahoo)", () => {
    const window = computeChartWindow("MAX", undefined, undefined, nowMs);

    expect(window.cappedAtHistoryFloor).toBe(false);
    expect(window.periodStartMs).toBe(nowMs - 36_500 * 86_400_000);
  });
});

describe("hasMoreAfterPage", () => {
  it("is true when not capped and at least one candle came back", () => {
    expect(hasMoreAfterPage(false, 5)).toBe(true);
  });

  it("is false once the vendor's real history limit is reached, even with candles returned", () => {
    expect(hasMoreAfterPage(true, 5)).toBe(false);
  });

  it("is false when the vendor returned nothing at all for this window", () => {
    expect(hasMoreAfterPage(false, 0)).toBe(false);
  });
});

function candle(iso: string, close = 100): Candle {
  return {
    timestamp: new Date(iso),
    openPaise: close,
    highPaise: close + 1,
    lowPaise: close - 1,
    closePaise: close,
    volume: 10,
  };
}

describe("aggregateToSessionBuckets", () => {
  it("groups 15m bars into 45m buckets anchored to the 09:15 IST session start", () => {
    // 09:15, 09:30, 09:45 IST = 1 bucket (09:15-10:00); 10:00 IST starts the next.
    const source = [
      candle("2026-12-14T03:45:00.000Z", 100), // 09:15 IST
      candle("2026-12-14T04:00:00.000Z", 101), // 09:30 IST
      candle("2026-12-14T04:15:00.000Z", 102), // 09:45 IST
      candle("2026-12-14T04:30:00.000Z", 103), // 10:00 IST - next bucket
    ];

    const buckets = aggregateToSessionBuckets(source, 45);

    expect(buckets).toHaveLength(2);
    expect(buckets[0]).toMatchObject({ openPaise: 100, closePaise: 102, highPaise: 103, lowPaise: 99 });
    expect(buckets[1]).toMatchObject({ openPaise: 103, closePaise: 103 });
  });

  it("sums volume across the bars in a bucket", () => {
    const source = [candle("2026-12-14T03:45:00.000Z", 100), candle("2026-12-14T04:00:00.000Z", 101)];

    const buckets = aggregateToSessionBuckets(source, 45);

    expect(buckets[0]!.volume).toBe(20);
  });

  it("keeps a session's trailing partial bucket as a real bar, not dropped", () => {
    // 15:15 IST is the last 15m bar of the session (close 15:30) - a 45m
    // bucket starting there only has 15 minutes of data, not a full 45.
    const source = [candle("2026-12-14T09:45:00.000Z", 200)]; // 15:15 IST
    const buckets = aggregateToSessionBuckets(source, 45);

    expect(buckets).toHaveLength(1);
    expect(buckets[0]!.closePaise).toBe(200);
  });

  it("groups 1h bars into 2h buckets", () => {
    const source = [
      candle("2026-12-14T03:45:00.000Z", 100), // 09:15 IST
      candle("2026-12-14T04:45:00.000Z", 105), // 10:15 IST - same 2h bucket
      candle("2026-12-14T05:45:00.000Z", 110), // 11:15 IST - next bucket
    ];

    const buckets = aggregateToSessionBuckets(source, 120);

    expect(buckets).toHaveLength(2);
    expect(buckets[0]).toMatchObject({ openPaise: 100, closePaise: 105 });
  });

  it("returns buckets oldest-first, matching the source order", () => {
    const source = [candle("2026-12-14T03:45:00.000Z"), candle("2026-12-15T03:45:00.000Z")];

    const buckets = aggregateToSessionBuckets(source, 45);

    expect(buckets[0]!.timestamp.getTime()).toBeLessThan(buckets[1]!.timestamp.getTime());
  });
});

describe("parseChartInterval", () => {
  it("accepts every documented interval", () => {
    for (const interval of ["1m", "5m", "15m", "30m", "45m", "1h", "2h", "4h", "1d", "1w", "1mo"]) {
      expect(parseChartInterval(interval)).toBe(interval);
    }
  });

  it("rejects an unknown interval", () => {
    expect(() => parseChartInterval("10m")).toThrowError(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });

  it("rejects a missing interval (no default - always required)", () => {
    expect(() => parseChartInterval(null)).toThrowError(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });
});

describe("parseChartRange", () => {
  it("accepts every documented range", () => {
    for (const range of ["1D", "5D", "1M", "3M", "1Y", "5Y", "MAX"]) {
      expect(parseChartRange(range)).toBe(range);
    }
  });

  it("rejects an unknown range", () => {
    expect(() => parseChartRange("2Y")).toThrowError(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });
});

describe("parseBeforeCursor", () => {
  it("returns undefined when omitted", () => {
    expect(parseBeforeCursor(null)).toBeUndefined();
  });

  it("parses a valid ISO datetime", () => {
    const result = parseBeforeCursor("2026-12-14T10:00:00.000Z");
    expect(result).toEqual(new Date("2026-12-14T10:00:00.000Z"));
  });

  it("rejects an invalid datetime string", () => {
    expect(() => parseBeforeCursor("not-a-date")).toThrowError(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });
});
