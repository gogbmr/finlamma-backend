// Shared shape every news provider (mock, NewsData.io) returns - moved out
// of mock.ts (Phase 1, news-real-source) so a real provider file doesn't
// have to import a type from the mock fixture file to implement it.
export type RawNewsItem = {
  externalId: string;
  url: string;
  headline: string;
  summary: string;
  publishedAt: Date;
};

// Every provider implements just this - getNewsProvider() (./index.ts)
// returns the concrete class, never calls `new` on one directly from
// outside this folder.
export interface NewsProvider {
  fetchLatest(): Promise<RawNewsItem[]>;
}
