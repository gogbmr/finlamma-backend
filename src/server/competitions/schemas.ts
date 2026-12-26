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

// arena-contests Phase 1 owner decision: a separate, lower ceiling than
// MAX_COMPETITION_PRIZE_VM - XP and VM prizes are earned independently and
// have never shared one scale anywhere else in this codebase either.
export const MAX_COMPETITION_PRIZE_XP = 2000;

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
  // Optional: 'trade_tab' contests (arena-contests Phase 1) can award XP
  // alongside VM per rank band; 'sandbox' competitions never set this.
  xpAmount: z.number().int().nonnegative().max(MAX_COMPETITION_PRIZE_XP).optional(),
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
  avatarUrl: z.url().nullable().openapi({
    description: "Signed URL to this learner's chosen (or current default) avatar, or null if no avatar exists yet at all.",
  }),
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
export const ONE_DAY_MS = 24 * 60 * 60 * 1000;

type PrizeBandLike = { rankFrom: number; rankTo: number };

// `noun` keeps the exact pre-existing wording ("competition"/"contest
// window") each caller's own tests already assert on, rather than silently
// changing either schema's error text as a side effect of sharing this
// helper (src/app/admin/(dashboard)/competitions/actions.test.ts asserts
// the sandbox model's exact string).
function validateWindowLength(v: { windowStart: Date; windowEnd: Date }, ctx: z.RefinementCtx, noun: string): boolean {
  if (v.windowEnd <= v.windowStart) {
    ctx.addIssue({ code: "custom", path: ["windowEnd"], message: "windowEnd must be after windowStart" });
    return false; // the length/band checks below both need a valid, positive window
  }
  if (v.windowEnd.getTime() - v.windowStart.getTime() < ONE_DAY_MS) {
    ctx.addIssue({ code: "custom", path: ["windowEnd"], message: `The ${noun} window must be at least 1 day long` });
  }
  return true;
}

// Shared by CompetitionDraftInputSchema (sandbox) and ContestDraftInputSchema
// (arena-contests Phase 2) - the cross-band shape a single band can't
// express alone: sorted by rankFrom, no gaps, no overlaps, starting at rank
// 1. `maxRank` additionally caps the top band (contests: "ranks 1-10" -
// owner decision, never asked of the sandbox model's 3 fixed bands).
function validatePrizeBandContiguity(prizes: readonly PrizeBandLike[], ctx: z.RefinementCtx, maxRank?: number): void {
  const sorted = [...prizes].sort((a, b) => a.rankFrom - b.rankFrom);
  if (sorted[0]!.rankFrom !== 1) {
    ctx.addIssue({ code: "custom", path: ["prizes"], message: "Prize bands must start at rank 1" });
  }
  for (let i = 0; i < sorted.length; i++) {
    const band = sorted[i]!;
    if (band.rankTo < band.rankFrom) {
      ctx.addIssue({ code: "custom", path: ["prizes", i], message: "A band's rankTo must be >= its rankFrom" });
    }
    if (maxRank !== undefined && band.rankTo > maxRank) {
      ctx.addIssue({ code: "custom", path: ["prizes", i], message: `Prize bands cannot extend past rank ${maxRank}` });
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
}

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
    if (!validateWindowLength(v, ctx, "competition")) return;
    validatePrizeBandContiguity(v.prizes, ctx);
  });
export type CompetitionDraftInputParsed = z.infer<typeof CompetitionDraftInputSchema>;

export const CompetitionSettingsInputSchema = z.object({
  minQualifyingTrades: z.number().int().positive(),
  maxTrades: z.number().int().positive(),
  entryWindowPct: z.number().int().min(1).max(100),
}).refine((v) => v.maxTrades >= v.minQualifyingTrades, {
  message: "maxTrades must be at least minQualifyingTrades",
});

// --- Contests ('trade_tab' model, arena-contests Phase 1) ---
// Ranked on the learner's own real Trade-tab orders (CLAUDE.md rule 3's
// canonical orders/holdings) via a separate, display-only FIFO replay -
// never the isolated sandbox balance the legacy /current* schemas above
// use. See src/server/competitions/service.ts's computeContestEntryMetrics.

export const ContestCriterionSchema = z.enum(["roi_pct", "win_rate_pct", "total_realized_profit"]).openapi({
  description:
    "roi_pct: total P&L / total qualifying buy cost, in basis points (buy-cost-weighted - gameable by a " +
    "learner who risks very little on a lucky trade; flagged to admins as a caveat, never enforced server-side). " +
    "win_rate_pct: share of FIFO-matched sells that were profitable, x100. total_realized_profit: realized P&L " +
    "only, in paise (ignores any still-open position at window end).",
});

// --- Contests - admin CRUD (plain Zod, not OpenAPI-registered - admin
// mutations are Server Actions per docs/ARCHITECTURE.md D16, same convention
// as CompetitionDraftInputSchema above) ---

const MAX_CONTEST_PRIZE_RANK = 10;

// virtualCapitalPaise is deliberately absent here (unlike
// CompetitionDraftInputSchema) - a 'trade_tab' contest has no sandbox
// cash/qty position at all (joining is free, owner decision), so there's
// nothing for an admin to set; the DB column still exists only because
// `competitions` is one shared table with the 'sandbox' model, and the
// service layer fills it with a fixed placeholder never read by any
// contest code path.
export const ContestDraftInputSchema = z
  .object({
    name: LocalizedTextSchema,
    instrumentId: z.uuid(),
    windowStart: z.coerce.date(),
    windowEnd: z.coerce.date(),
    criterion: ContestCriterionSchema,
    entryWindowPct: z.number().int().min(1).max(100),
    minQualifyingTrades: z.number().int().positive(),
    minInvestedVm: z.number().int().nonnegative(),
    // Owner decision: VM/XP/badge bands for ranks 1-10 (vs. the sandbox
    // model's fixed 3-group structure) - admin defines as many contiguous
    // bands as wanted, covering rank 1 through at most rank 10.
    prizes: z.array(PrizeBandSchema).min(1).max(MAX_CONTEST_PRIZE_RANK),
    rules: LocalizedTextSchema,
  })
  .superRefine((v, ctx) => {
    if (!validateWindowLength(v, ctx, "contest")) return;
    validatePrizeBandContiguity(v.prizes, ctx, MAX_CONTEST_PRIZE_RANK);
  });
export type ContestDraftInputParsed = z.infer<typeof ContestDraftInputSchema>;

// contest-images: shared by the image upload/remove admin actions - same
// shape as every other bare-id admin input in this codebase (e.g. worlds'
// WorldIdSchema).
export const ContestIdSchema = z.object({ id: z.uuid() });
export type ContestIdInput = z.infer<typeof ContestIdSchema>;

// Phase 2's manual "force-settle with closing price" admin action - staff
// supplies the exact price the automated sweep would otherwise have sourced
// from the relay (e.g. the relay never had a price, or staff needs to
// settle before the sweep would naturally run). Price is in paise, matching
// every other money figure in this codebase (never rupees/floats).
export const ForceSettleContestInputSchema = z.object({
  settlementClosingPricePaise: z.number().int().positive(),
});

const ContestRewardsSummarySchema = z.object({
  bandCount: z.number().int().positive().openapi({ example: 3, description: "Number of prize bands configured." }),
  topBandVmAmount: z.number().int().nonnegative().openapi({ example: 5000 }),
  topBandXpAmount: z.number().int().nonnegative().openapi({ example: 500 }),
});

export const ContestStatusSchema = z.enum(["active", "upcoming", "ended"]);

const ContestListItemSchema = z.object({
  id: z.uuid(),
  name: LocalizedTextSchema,
  instrument: CompetitionInstrumentSummarySchema,
  status: ContestStatusSchema,
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  endsAt: z.string().datetime().openapi({
    description: "Same instant as windowEnd - included so the app's countdown code never has to branch on status.",
  }),
  serverNow: z.string().datetime().openapi({
    description: "The server's clock at response time - diff against endsAt for a drift-free countdown instead of trusting the device clock.",
  }),
  criterion: ContestCriterionSchema,
  entriesCount: z.number().int().nonnegative().openapi({ example: 128 }),
  rewards: ContestRewardsSummarySchema,
  joined: z.boolean(),
  myRank: z.number().int().positive().nullable().openapi({
    description: "Null until joined AND this entry clears minQualifyingTrades/minInvestedVm (see the detail endpoint).",
  }),
  myCriterionValue: z.number().int().nullable().openapi({
    description: "Scaled per this contest's own criterion - see ContestCriterionSchema.",
  }),
  imageUrl: z.string().url().nullable().openapi({
    description:
      "Short-lived signed URL to this contest's card image, or null if staff haven't uploaded one yet. " +
      "The URL itself changes only when staff replace the image (a fresh S3 key), not on every request, " +
      "so it's safe to cache by this URL string.",
  }),
});

export const ContestListResponseSchema = z.object({ data: z.array(ContestListItemSchema) });

export const ContestDetailResponseSchema = z.object({
  data: ContestListItemSchema.extend({
    prizes: z.array(PrizeBandSchema),
    rules: LocalizedTextSchema,
    minQualifyingTrades: z.number().int().nonnegative().openapi({
      example: 5,
      description: "An entry needs at least this many qualifying FIFO-matched trades before it's ranked.",
    }),
    minInvestedVm: z.number().int().nonnegative().openapi({
      example: 1000,
      description: "In V Money, not paise - an entry's total qualifying buy cost must reach this before it's ranked (owner decision: curbs a 1-share, lucky-trade ROI game).",
    }),
    entryWindowPct: z.number().int().min(1).max(100),
    entryClosesAt: z.string().datetime().openapi({
      description: "Joining after this timestamp fails with COMPETITION_ENTRY_CLOSED.",
    }),
    settlementClosingPricePaise: z.number().int().positive().nullable().openapi({
      description: "Set only once this contest is settled - the last trading day's NSE close at or before windowEnd (falls back a day over a weekend/holiday).",
    }),
  }),
});

const ContestLeaderboardRowSchema = z.object({
  userId: z.uuid(),
  rank: z.number().int().positive(),
  criterionValue: z.number().int().openapi({
    description: "Scaled per the contest's own criterion (see ContestCriterionSchema) - can be negative for a losing entry.",
  }),
  tradesCount: z.number().int().nonnegative().openapi({ example: 6 }),
  avgBuyPricePaise: z.number().int().nonnegative().nullable().openapi({
    example: 142050,
    description: "Simple average fill price across every qualifying BUY. Null if it never bought.",
  }),
  bestTradePct: z.number().nullable().openapi({
    example: 4.35,
    description: "Best single sell's % gain vs. its own FIFO-matched buy cost. Null if it never sold.",
  }),
  winRatePct: z.number().min(0).max(100).nullable().openapi({
    example: 66.67,
    description: "Share of qualifying sells (FIFO-matched) that were profitable. Null if it never sold.",
  }),
  avgHoldHours: z.number().nonnegative().nullable().openapi({
    example: 18.5,
    description: "Qty-weighted average hours between a FIFO-matched buy and its sell. Null if it never sold.",
  }),
  handle: PeerHandleSchema,
  avatarUrl: z.url().nullable().openapi({
    description: "Signed URL to this learner's chosen (or current default) avatar, or null if no avatar exists yet at all.",
  }),
  isSelf: z.boolean(),
});

export const ContestLeaderboardResponseSchema = z.object({
  data: z.object({
    rows: z.array(ContestLeaderboardRowSchema).max(11).openapi({
      description:
        "Owner decision: at most the top 10 ranked rows (ARENA_TOP_N), plus the caller's own " +
        "row appended if they'd otherwise fall outside that window (so at most 11 total) - " +
        "never every entrant, even when poolSize is far larger. Ranking, settlement, prizes and " +
        "poolSize all still consider the FULL pool regardless - use GET " +
        "/arena/competitions/{id}/me for the caller's own rank/criterion value when they're not " +
        "in this array.",
    }),
    poolSize: z.number().int().nonnegative().openapi({ example: 128 }),
  }),
});

export const MyContestStatusResponseSchema = z.object({
  data: z.discriminatedUnion("joined", [
    z.object({ joined: z.literal(false) }),
    z.object({
      joined: z.literal(true),
      qualifies: z.boolean().openapi({
        description: "False until this entry's own qualifying trades AND invested VM both clear the contest's minimums.",
      }),
      rank: z.number().int().positive().nullable().openapi({ description: "Null until qualifies is true." }),
      poolSize: z.number().int().nonnegative(),
      criterionValue: z.number().int().nullable(),
      tradesCount: z.number().int().nonnegative().openapi({
        description: "This entry's own qualifying trade count, shown even before it qualifies (e.g. \"3 of 5 trades needed\").",
      }),
    }),
  ]),
});

export const JoinContestResponseSchema = z.object({
  data: z.object({
    id: z.uuid(),
    competitionId: z.uuid(),
    joinedAt: z.string().datetime().openapi({ description: "The canonical join instant - only orders placed at or after this count toward ranking." }),
  }),
});

// --- My contests (profile-contests): GET /me/arena/contests ---

export const MY_CONTESTS_MAX_LIMIT = 20;

export const MyContestsQuerySchema = z.object({
  cursor: z.string().optional().openapi({ description: "Opaque pagination cursor from a previous page's nextCursor." }),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(MY_CONTESTS_MAX_LIMIT)
    .optional()
    .openapi({ example: 20, description: `Defaults to and caps at ${MY_CONTESTS_MAX_LIMIT}.` }),
});

const MyContestInstrumentSchema = CompetitionInstrumentSummarySchema.extend({
  logoUrl: z.url().nullable().openapi({ example: "https://assets.parqet.com/logos/symbol/RELIANCE.NS" }),
});

const MyContestPrizeBadgeSchema = z.object({
  id: z.uuid(),
  name: LocalizedTextSchema,
  iconUrl: z.url().nullable().openapi({ description: "Short-lived signed URL, or null if no icon image was uploaded." }),
});

const MyContestPrizeSchema = z.object({
  vmAwarded: z.number().int().nonnegative().openapi({ example: 5000, description: "V Money, already scaled by the issuance multiplier." }),
  xpAwarded: z.number().int().nonnegative().openapi({ example: 500 }),
  badge: MyContestPrizeBadgeSchema.nullable(),
});

const MyContestRowSchema = z.object({
  id: z.uuid(),
  name: LocalizedTextSchema,
  instrument: MyContestInstrumentSchema,
  criterion: ContestCriterionSchema,
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  status: ContestStatusSchema,
  participantsCount: z.number().int().nonnegative().openapi({ example: 128, description: "Total entries (joined), regardless of qualification." }),
  myRank: z.number().int().positive().nullable().openapi({
    description:
      "Live rank for an active contest, the final settled rank for an ended one - same source as GET " +
      "/arena/competitions/{id}/me. Null until this entry qualifies (minQualifyingTrades/minInvestedVm).",
  }),
  qualified: z.boolean(),
  myMetricValue: z.number().int().nullable().openapi({
    description: "Scaled per this contest's own criterion (see ContestCriterionSchema) - same units as the leaderboard. Null until qualified.",
  }),
  myPrize: MyContestPrizeSchema.nullable().openapi({
    description: "Null until this contest is settled, or settled with no prize band reached.",
  }),
  imageUrl: z.string().url().nullable().openapi({
    description: "Short-lived signed URL to this contest's card image, or null if staff haven't uploaded one yet.",
  }),
});

export const MyContestsResponseSchema = z.object({
  data: z.array(MyContestRowSchema),
  nextCursor: z.string().nullable(),
});
