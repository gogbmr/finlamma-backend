import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  UPSTASH_REDIS_REST_URL: "https://example.upstash.io" as string | undefined,
  UPSTASH_REDIS_REST_TOKEN: "test-token" as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockPing = vi.hoisted(() => vi.fn());
const mockGet = vi.hoisted(() => vi.fn());
const mockSet = vi.hoisted(() => vi.fn());
vi.mock("@upstash/redis", () => ({
  // Real class (not an arrow function) so `new Redis(...)` works under the
  // mock the same way it does against the real package - same trick as the
  // S3Client mock in s3.test.ts.
  Redis: class {
    ping = mockPing;
    get = mockGet;
    set = mockSet;
  },
}));

const mockLimit = vi.hoisted(() => vi.fn());
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: Object.assign(
    class {
      limit = mockLimit;
    },
    { slidingWindow: vi.fn((requests: number, window: string) => ({ requests, window })) },
  ),
}));

import { checkRateLimit, checkRedisReachable, getOrSetJsonCache, type RateLimitConfig } from "./redis";

const CONFIG: RateLimitConfig = { requests: 30, window: "10 s", prefix: "ratelimit:test" };

function resetEnv() {
  mockEnv.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
  mockEnv.UPSTASH_REDIS_REST_TOKEN = "test-token";
}

// Never resolves - simulates @upstash/redis's fetch() hanging against an
// unreachable/misconfigured endpoint (no built-in request timeout of its
// own), which is the exact failure mode getOrSetJsonCache's hard timeout
// exists to catch.
function hang() {
  return new Promise(() => {});
}

beforeEach(() => {
  resetEnv();
  mockPing.mockReset();
  mockLimit.mockReset();
  mockGet.mockReset();
  mockSet.mockReset();
});

describe("checkRateLimit", () => {
  describe("when Upstash isn't configured", () => {
    it.each([
      ["UPSTASH_REDIS_REST_URL", () => (mockEnv.UPSTASH_REDIS_REST_URL = undefined)],
      ["UPSTASH_REDIS_REST_TOKEN", () => (mockEnv.UPSTASH_REDIS_REST_TOKEN = undefined)],
    ])("fails OPEN (allowed, configured: false) when %s is missing and failOpen is true", async (_name, unset) => {
      unset();

      const result = await checkRateLimit("user_1", CONFIG, true);

      expect(result).toEqual({ allowed: true, configured: false });
      expect(mockLimit).not.toHaveBeenCalled();
    });

    it("fails CLOSED (not allowed, configured: false) when failOpen is false", async () => {
      mockEnv.UPSTASH_REDIS_REST_URL = undefined;

      const result = await checkRateLimit("user_1", CONFIG, false);

      expect(result).toEqual({ allowed: false, configured: false });
      expect(mockLimit).not.toHaveBeenCalled();
    });
  });

  describe("when Upstash is configured", () => {
    it("allows the request when under the limit", async () => {
      mockLimit.mockResolvedValueOnce({ success: true });

      const result = await checkRateLimit("user_1", CONFIG, true);

      expect(result).toEqual({ allowed: true, configured: true });
      expect(mockLimit).toHaveBeenCalledWith("user_1");
    });

    it("blocks the request when over the limit, even with failOpen: true", async () => {
      mockLimit.mockResolvedValueOnce({ success: false });

      const result = await checkRateLimit("user_1", CONFIG, true);

      expect(result).toEqual({ allowed: false, configured: true });
    });

    it("blocks the request when over the limit with failOpen: false", async () => {
      mockLimit.mockResolvedValueOnce({ success: false });

      const result = await checkRateLimit("user_1", CONFIG, false);

      expect(result).toEqual({ allowed: false, configured: true });
    });

    it("fails OPEN when the underlying check throws and failOpen is true", async () => {
      mockLimit.mockRejectedValueOnce(new Error("network timeout"));

      const result = await checkRateLimit("user_1", CONFIG, true);

      expect(result).toEqual({ allowed: true, configured: true });
    });

    it("fails CLOSED when the underlying check throws and failOpen is false", async () => {
      mockLimit.mockRejectedValueOnce(new Error("network timeout"));

      const result = await checkRateLimit("user_1", CONFIG, false);

      expect(result).toEqual({ allowed: false, configured: true });
    });
  });
});

describe("checkRedisReachable", () => {
  it("returns 'unconfigured' when Upstash env vars aren't set", async () => {
    mockEnv.UPSTASH_REDIS_REST_URL = undefined;

    expect(await checkRedisReachable()).toBe("unconfigured");
    expect(mockPing).not.toHaveBeenCalled();
  });

  it("returns 'ok' when a live ping succeeds", async () => {
    mockPing.mockResolvedValueOnce("PONG");

    expect(await checkRedisReachable()).toBe("ok");
  });

  it("returns 'unreachable' when a live ping fails", async () => {
    mockPing.mockRejectedValueOnce(new Error("connection refused"));

    expect(await checkRedisReachable()).toBe("unreachable");
  });
});

describe("getOrSetJsonCache", () => {
  it("returns the cached value on a hit, without calling compute", async () => {
    mockGet.mockResolvedValueOnce({ cached: true });
    const compute = vi.fn();

    const result = await getOrSetJsonCache("k1", 60, compute);

    expect(result).toEqual({ cached: true });
    expect(compute).not.toHaveBeenCalled();
  });

  it("computes and writes through to Redis on a miss", async () => {
    mockGet.mockResolvedValueOnce(null);
    const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

    const result = await getOrSetJsonCache("k1", 60, compute);

    expect(result).toEqual({ fresh: true });
    expect(mockSet).toHaveBeenCalledWith("k1", { fresh: true }, { ex: 60 });
  });

  it("still computes and returns within the hard timeout when redis.get hangs, never blocking on it", async () => {
    mockGet.mockImplementationOnce(hang);
    const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

    const start = Date.now();
    const result = await getOrSetJsonCache("k1", 60, compute);
    const elapsed = Date.now() - start;

    expect(result).toEqual({ fresh: true });
    expect(elapsed).toBeLessThan(1000);
  }, 2000);

  it("still returns compute's value within the hard timeout when redis.set hangs, never blocking the response on it", async () => {
    mockGet.mockResolvedValueOnce(null);
    mockSet.mockImplementationOnce(hang);
    const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

    const start = Date.now();
    const result = await getOrSetJsonCache("k1", 60, compute);
    const elapsed = Date.now() - start;

    expect(result).toEqual({ fresh: true });
    expect(elapsed).toBeLessThan(1000);
  }, 2000);

  it("computes without ever attempting a connection when Redis is unconfigured", async () => {
    mockEnv.UPSTASH_REDIS_REST_URL = undefined;
    const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

    const result = await getOrSetJsonCache("k1", 60, compute);

    expect(result).toEqual({ fresh: true });
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockSet).not.toHaveBeenCalled();
  });

  describe("[redis-cache] warn logging", () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    it("logs one line tagged 'timeout' with the key's namespace prefix and elapsed ms when redis.get hangs", async () => {
      mockGet.mockImplementationOnce(hang);
      const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

      await getOrSetJsonCache("s3:signed-url:worlds/w1/secret-art.webp", 60, compute);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const line = warnSpy.mock.calls[0]![0] as string;
      expect(line).toMatch(/^\[redis-cache\] s3:signed-url timeout after \d+ms$/);
      // Never leaks the S3 key, world id, or any value past the fixed namespace prefix.
      expect(line).not.toContain("worlds/w1");
      expect(line).not.toContain("secret-art");
    });

    it("logs one line tagged 'error' (not 'timeout') when redis.get rejects immediately", async () => {
      mockGet.mockRejectedValueOnce(new Error("ECONNREFUSED"));
      const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

      await getOrSetJsonCache("ops:kpis", 60, compute);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]![0]).toMatch(/^\[redis-cache\] ops:kpis error after \d+ms$/);
    });

    it("logs one line tagged 'timeout' for a redis.set hang on the write path", async () => {
      mockGet.mockResolvedValueOnce(null);
      mockSet.mockImplementationOnce(hang);
      const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

      await getOrSetJsonCache("market:quote:NSE:RELIANCE", 10, compute);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]![0]).toMatch(/^\[redis-cache\] market:quote timeout after \d+ms$/);
    });

    it("never logs when Redis is configured and responds normally", async () => {
      mockGet.mockResolvedValueOnce(null);
      const compute = vi.fn().mockResolvedValueOnce({ fresh: true });

      await getOrSetJsonCache("ops:kpis", 60, compute);

      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});
