// Shared shape every news provider (mock, NewsData.io) returns - moved out
// of mock.ts (Phase 1, news-real-source) so a real provider file doesn't
// have to import a type from the mock fixture file to implement it.
export type RawNewsItem = {
  externalId: string;
  url: string;
  headline: string;
  summary: string;
  publishedAt: Date;
  // news-images: the publisher's own article photo, already https-
  // validated by the provider (PublisherImageUrlSchema) - null when the
  // vendor had none, or had one that failed validation. Every provider
  // must resolve this itself (never left for a later step), since only
  // the provider still has the raw vendor response to validate against.
  imageUrl: string | null;
  // news-images: the real, human-readable publisher name for this
  // specific article (e.g. "The Times Of India"), resolved by the
  // provider from whatever it has (NewsData.io: source_name, falling back
  // to source_id, then the article URL's domain) - never the provider
  // key itself ("newsdata"/"mock", that's RawNewsItem's caller's
  // `source` tag, a different concept). Null only if a provider truly
  // has nothing better to offer.
  sourceName: string | null;
};

// Every provider implements just this - getNewsProvider() (./index.ts)
// returns the concrete class, never calls `new` on one directly from
// outside this folder.
export interface NewsProvider {
  fetchLatest(): Promise<RawNewsItem[]>;
}
