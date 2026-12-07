import { z } from "zod";
// Side-effect import: registers Zod's .openapi() extension method - must run
// before any .openapi() call in this file (see src/lib/openapi.ts).
import "@/lib/openapi";
import { PeerHandleSchema } from "@/server/peer-handles/schemas";
import { LocalizedTextSchema } from "@/server/shared/schemas";

// arena-update Phase 3 item 1 (owner decision): a competition prize is its
// own scale, deliberately separate from MAX_REWARD_AMOUNT (economy/schemas.ts,
// still 5000 - unchanged, still governs reward_rules.defaultXp/defaultVm and,
// via MAX_BADGE_VM_REWARD, badges.vmReward) and from Arena's own
// MAX_ARENA_VM_AMOUNT (arena/schemas.ts, also still 5000, independently
// hardcoded there too). Raising this constant affects ONLY competition prize
// bands - nothing else in the codebase reads it.
export const MAX_COMPETITION_PRIZE_VM = 10000;

const PrizeBandSchema = z.object({
  rankFrom: z.number().int().positive(),
  rankTo: z.number().int().positive(),
  // A sanity ceiling, same reasoning every other MAX_* bound in this
  // codebase uses (badges' MAX_BADGE_VM_REWARD, Arena's
  // MAX_ARENA_VM_AMOUNT) - a typo'd prize amount would otherwise auto-pay
  // every qualifying entrant at the next daily settlement sweep with no
  // second check. Competitions get their own, higher ceiling
  // (MAX_COMPETITION_PRIZE_VM) rather than sharing MAX_REWARD_AMOUNT -
  // owner decision, arena-update Phase 3.
  vmAmount: z.number().int().nonnegative().max(MAX_COMPETITION_PRIZE_VM),
  badgeId: z.uuid().nullable(),
});

const CompetitionInstrumentSummarySchema = z.object({
  symbol: z.string().openapi({
    example: "RELIANCE",
    description: "Pass this to GET /trade/instruments/{symbol} to fetch a live quote for this competition's instrument.",
  }),
  exchange: z.string().openapi({ example: "NSE" }),
  name: z.string().openapi({ example: "Reliance Industries Ltd", description: "Display name." }),
});

export const CurrentCompetitionResponseSchema = z.object({
  data: z
    .object({
      id: z.uuid(),
      name: LocalizedTextSchema,
      instrumentId: z.uuid(),
      instrument: CompetitionInstrumentSummarySchema,
      virtualCapitalPaise: z.number().int().positive().openapi({
        example: 10000000,
        description: "₹1,00,000 in paise - a sandbox balance, never V Money (docs/ARCHITECTURE.md D57).",
      }),
      windowStart: z.string().datetime(),
      windowEnd: z.string().datetime(),
      daysLeft: z.number().int().nonnegative().openapi({ example: 12 }),
      prizes: z.array(PrizeBandSchema),
      prizePoolVm: z.number().int().nonnegative().openapi({
        example: 12500,
        description:
          "Sum of every prize band's vmAmount x band size - virtual V Money only, before the " +
          "global VM issuance multiplier. Never a real-currency figure.",
      }),
      rules: LocalizedTextSchema,
      playersCount: z.number().int().nonnegative().openapi({ example: 340 }),
      maxTrades: z.number().int().positive().openapi({
        example: 10,
        description: "The enforced per-entry trade cap for this competition - the same settings_kv value POST /arena/competitions/current/trades checks (COMPETITION_MAX_TRADES_REACHED past it).",
      }),
      minQualifyingTrades: z.number().int().positive().openapi({
        example: 5,
        description: "Minimum trades an entry needs before it's eligible for ranking/prizes at settlement (docs/ARCHITECTURE.md D59) - the same settings_kv value settlement checks.",
      }),
      entryClosesAt: z.string().datetime().openapi({
        example: "2026-10-16T00:00:00.000Z",
        description: "Entry closes at this timestamp (the configured % of the competition window) - entering after this fails with COMPETITION_ENTRY_CLOSED.",
      }),
      serverNow: z.string().datetime().openapi({
        example: "2026-10-04T08:12:00.000Z",
        description: "The server's clock at response time - diff this against windowEnd/entryClosesAt for a drift-free countdown instead of trusting the device clock.",
      }),
    })
    .nullable()
    .openapi({ description: "Null when no competition is currently published and within its window." }),
});

export const EnterCompetitionResponseSchema = z.object({
  data: z.object({
    id: z.uuid(),
    competitionId: z.uuid(),
    cashPaise: z.number().int().nonnegative(),
    qtyHeld: z.number().int().nonnegative(),
    enteredAt: z.string().datetime(),
  }),
});

export const PlaceCompetitionTradeRequestSchema = z.object({
  side: z.enum(["buy", "sell"]),
  qty: z.number().int().positive().openapi({ example: 5, description: "Whole shares only." }),
});

const CompetitionTradePublicSchema = z.object({
  id: z.uuid(),
  side: z.enum(["buy", "sell"]),
  qty: z.number().int().positive(),
  fillPricePaise: z.number().int().positive(),
  realizedPnlPaise: z.number().int().nullable(),
  filledAt: z.string().datetime(),
});

export const CompetitionTradeResponseSchema = z.object({
  data: CompetitionTradePublicSchema.extend({ replayed: z.boolean() }),
});

// App asks batch, item A11: GET /arena/competitions/current/trades - same
// semantics as GET /trade/orders (TR-13).
export const ListCompetitionTradesQuerySchema = z.object({
  idempotencyKey: z.string().min(1).optional().openapi({
    description: "Lets the app resolve an \"outcome unknown\" trade attempt. Omit to list every trade.",
  }),
  limit: z.string().optional().openapi({ example: "20" }),
  cursor: z.string().optional(),
});

export const CompetitionTradeListResponseSchema = z.object({
  data: z.array(CompetitionTradePublicSchema),
  nextCursor: z.string().nullable(),
});

export const MyCompetitionStatusResponseSchema = z.object({
  data: z
    .discriminatedUnion("entered", [
      z.object({ entered: z.literal(false) }),
      z.object({
        entered: z.literal(true),
        rank: z.number().int().positive().openapi({ example: 42 }),
        poolSize: z.number().int().positive().openapi({ example: 340 }),
        roiPctBasisPoints: z.number().int().openapi({
          example: 823,
          description: "ROI% x 100 (823 = 8.23%). Computed against the FULL starting capital, never just the deployed cost basis.",
        }),
        tradeCount: z.number().int().nonnegative(),
        cashPaise: z.number().int().nonnegative(),
        qtyHeld: z.number().int().nonnegative(),
      }),
    ])
    .nullable()
    .openapi({ description: "Null when there's no active competition at all right now." }),
});

// arena-update Phase 1 item 1: row expansion, derived via FIFO replay of
// this entry's own competition_trades (src/server/competitions/service.ts's
// computeTradeStatsForEntry) - a separate, display-only cost basis from the
// weighted-average one ROI/settlement actually use (see that function's own
// comment). Every field is null when there's nothing to compute it from yet
// (no trades, or no sells).
const CompetitionLeaderboardRowSchema = z.object({
  rank: z.number().int().positive(),
  userId: z.uuid(),
  handle: PeerHandleSchema,
  roiPctBasisPoints: z.number().int(),
  isSelf: z.boolean(),
  tradesCount: z.number().int().nonnegative().openapi({ example: 6 }),
  avgBuyPricePaise: z.number().int().nonnegative().nullable().openapi({
    example: 142050,
    description: "Simple average fill price across every BUY in this entry. Null if it never bought.",
  }),
  bestTradePct: z.number().nullable().openapi({
    example: 4.35,
    description: "Best single sell's % gain vs. its own FIFO-matched buy cost. Null if it never sold.",
  }),
  winRatePct: z.number().min(0).max(100).nullable().openapi({
    example: 66.67,
    description: "Share of sells (FIFO-matched) that were profitable. Null if it never sold.",
  }),
  avgHoldHours: z.number().nonnegative().nullable().openapi({
    example: 18.5,
    description: "Qty-weighted average hours between a FIFO-matched buy and its sell. Null if it never sold.",
  }),
});

export const CompetitionLeaderboardResponseSchema = z.object({
  data: z.object({
    rows: z.array(CompetitionLeaderboardRowSchema),
    poolSize: z.number().int().nonnegative(),
  }).nullable(),
});

// --- Staff (admin) - plain Zod, not OpenAPI-registered (admin mutations are
// Server Actions per docs/ARCHITECTURE.md D16) ---

// arena-update Phase 2 item 11. rankFrom/rankTo >= 1 is already enforced by
// PrizeBandSchema's own `.positive()` above - this only adds the
// cross-band shape a single band can't express alone: sorted by rankFrom,
// no gaps, no overlaps, starting at rank 1.
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export const CompetitionDraftInputSchema = z
  .object({
    name: LocalizedTextSchema,
    instrumentId: z.uuid(),
    virtualCapitalPaise: z.number().int().positive(),
    windowStart: z.coerce.date(),
    windowEnd: z.coerce.date(),
    prizes: z.array(PrizeBandSchema).min(1),
    rules: LocalizedTextSchema,
  })
  .superRefine((v, ctx) => {
    if (v.windowEnd <= v.windowStart) {
      ctx.addIssue({ code: "custom", path: ["windowEnd"], message: "windowEnd must be after windowStart" });
      return; // the window-length and band checks below both need a valid, positive window
    }
    if (v.windowEnd.getTime() - v.windowStart.getTime() < ONE_DAY_MS) {
      ctx.addIssue({ code: "custom", path: ["windowEnd"], message: "The competition window must be at least 1 day long" });
    }

    const sorted = [...v.prizes].sort((a, b) => a.rankFrom - b.rankFrom);
    if (sorted[0]!.rankFrom !== 1) {
      ctx.addIssue({ code: "custom", path: ["prizes"], message: "Prize bands must start at rank 1" });
    }
    for (let i = 0; i < sorted.length; i++) {
      const band = sorted[i]!;
      if (band.rankTo < band.rankFrom) {
        ctx.addIssue({ code: "custom", path: ["prizes", i], message: "A band's rankTo must be >= its rankFrom" });
      }
      const next = sorted[i + 1];
      if (next && next.rankFrom !== band.rankTo + 1) {
        ctx.addIssue({
          code: "custom",
          path: ["prizes", i],
          message: `Prize bands must be contiguous with no gaps or overlaps - rank ${band.rankTo + 1} isn't covered`,
        });
      }
    }
  });
export type CompetitionDraftInputParsed = z.infer<typeof CompetitionDraftInputSchema>;

export const CompetitionSettingsInputSchema = z.object({
  minQualifyingTrades: z.number().int().positive(),
  maxTrades: z.number().int().positive(),
  entryWindowPct: z.number().int().min(1).max(100),
}).refine((v) => v.maxTrades >= v.minQualifyingTrades, {
  message: "maxTrades must be at least minQualifyingTrades",
});
