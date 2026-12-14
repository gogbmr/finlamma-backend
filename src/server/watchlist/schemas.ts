import { z } from "zod";
// Side-effect import: registers Zod's .openapi() extension method - see
// src/lib/openapi.ts. Must be imported before any .openapi() call below.
import "@/lib/openapi";
import { DISCLAIMER_LOCALIZED_SHAPE, InstrumentListItemSchema } from "@/server/market/schemas";

// watchlist-update (owner-approved 14 Dec 2026, reverses docs/FEATURE_MAP.md's
// earlier "no per-user watchlist for v1" decision): the 10 blue chips
// seeded once on a user's first GET /trade/watchlist, never re-seeded even
// after the user empties their list (src/server/watchlist/service.ts /
// watchlist_seed_state). One constant, not a settings_kv value - this is a
// fixed, rarely-changed product default, not an admin-tunable lever like
// e.g. tradingUnlockAfterWorldPosition.
export const DEFAULT_WATCHLIST_SYMBOLS = [
  "RELIANCE",
  "HDFCBANK",
  "ICICIBANK",
  "INFY",
  "TCS",
  "BHARTIARTL",
  "ITC",
  "LT",
  "SBIN",
  "HINDUNILVR",
] as const;

// Owner-approved cap (20, not the earlier-discussed 50) - a fat-finger/
// abuse guard, not a product feature; enforced in the service layer so a
// future change needs no migration.
export const MAX_WATCHLIST_ITEMS = 20;

export const WatchlistItemSchema = InstrumentListItemSchema;

export const WatchlistListResponseSchema = z.object({
  data: z.array(WatchlistItemSchema),
  ...DISCLAIMER_LOCALIZED_SHAPE,
});

export const AddWatchlistItemSchema = z.object({
  symbol: z.string().min(1).openapi({ example: "RELIANCE", description: "An active instrument's symbol." }),
});

export const AddWatchlistItemResponseSchema = z.object({
  data: z.object({
    items: z.array(WatchlistItemSchema),
    alreadyPresent: z.boolean().openapi({
      description: "True when the symbol was already in the watchlist - the add was a no-op, not an error.",
      example: false,
    }),
  }),
  ...DISCLAIMER_LOCALIZED_SHAPE,
});

export const RemoveWatchlistItemResponseSchema = z.object({
  data: z.object({
    items: z.array(WatchlistItemSchema),
  }),
  ...DISCLAIMER_LOCALIZED_SHAPE,
});
