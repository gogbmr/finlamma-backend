import { afterEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  NEWSDATA_API_KEY: undefined as string | undefined,
  VERCEL_ENV: undefined as "production" | "preview" | "development" | undefined,
}));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockLogInternalError = vi.fn();
vi.mock("@/lib/http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http")>()),
  logInternalError: (id: unknown, err: unknown) => mockLogInternalError(id, err),
}));

const { getNewsProvider, getNewsProviderKind } = await import("./index");
const { NewsDataProvider } = await import("./newsdata");
const { MockNewsProvider } = await import("./mock");

afterEach(() => {
  mockEnv.NEWSDATA_API_KEY = undefined;
  mockEnv.VERCEL_ENV = undefined;
  vi.clearAllMocks();
});

describe("getNewsProviderKind", () => {
  it("resolves to newsdata when NEWSDATA_API_KEY is set", () => {
    mockEnv.NEWSDATA_API_KEY = "key";
    expect(getNewsProviderKind()).toBe("newsdata");
  });

  it("resolves to mock when NEWSDATA_API_KEY is unset", () => {
    expect(getNewsProviderKind()).toBe("mock");
  });
});

describe("getNewsProvider - production safety gate", () => {
  it("returns NewsDataProvider when the key is set, in production", () => {
    mockEnv.NEWSDATA_API_KEY = "key";
    mockEnv.VERCEL_ENV = "production";
    expect(getNewsProvider()).toBeInstanceOf(NewsDataProvider);
  });

  it("falls back to MockNewsProvider locally/in dev when no key is set (VERCEL_ENV unset)", () => {
    expect(getNewsProvider()).toBeInstanceOf(MockNewsProvider);
  });

  it("falls back to MockNewsProvider on a preview deployment with no key", () => {
    mockEnv.VERCEL_ENV = "preview";
    expect(getNewsProvider()).toBeInstanceOf(MockNewsProvider);
  });

  it("NEVER falls back to mock in production - throws and logs instead", () => {
    mockEnv.VERCEL_ENV = "production";
    expect(mockEnv.NEWSDATA_API_KEY).toBeUndefined();

    expect(() => getNewsProvider()).toThrow();
    try {
      getNewsProvider();
    } catch (err) {
      expect(err).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    }
    expect(mockLogInternalError).toHaveBeenCalledWith("news.provider_misconfigured_in_production", expect.anything());
  });
});
