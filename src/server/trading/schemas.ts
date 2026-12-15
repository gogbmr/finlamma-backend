import { z } from "zod";
import { LocalizedTextSchema } from "@/server/shared/schemas";

// Plain Zod, not OpenAPI-registered - instrument-catalog CRUD is a Server
// Action (docs/ARCHITECTURE.md D16), same convention as
// src/server/mentors/schemas.ts. The public, app-facing instrument
// read schemas (registered in the OpenAPI registry) come in Checkpoint 2
// alongside the GET /trade/instruments endpoints they actually back.

export const InstrumentSymbolSchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9]*$/, "symbol must be uppercase letters/digits only, e.g. RELIANCE");

// A fat-finger guard, not a product limit - same reasoning as
// src/server/economy/schemas.ts's MAX_REWARD_AMOUNT. A real NSE large cap's
// market cap comfortably fits well under this.
export const MAX_INSTRUMENT_MCAP = 500_000_000_000_00; // ₹50 lakh crore, in whole rupees
export const MAX_INSTRUMENT_PE = 1000;
export const MAX_INSTRUMENT_LOT_SIZE = 10_000;

const InstrumentFieldsSchema = z.object({
  symbol: InstrumentSymbolSchema,
  exchange: z.string().min(1).default("NSE"),
  name: z.string().min(1),
  // stock-catalog: no longer min(1) - an auto-imported stock has no sector
  // (NSE's own catalog carries none), and the admin edit form defaults a
  // null sector to "" the same way it already does for about/tip, so
  // saving other fields on an imported stock without filling this in must
  // not fail validation.
  sector: z.string(),
  about: LocalizedTextSchema,
  tip: LocalizedTextSchema,
  tags: z.array(z.string().min(1)).default([]),
  mcap: z.number().int().nonnegative().max(MAX_INSTRUMENT_MCAP).nullable(),
  pe: z.number().nonnegative().max(MAX_INSTRUMENT_PE).nullable(),
  lotSize: z.number().int().positive().max(MAX_INSTRUMENT_LOT_SIZE).default(1),
  active: z.boolean().default(true),
});

export const CreateInstrumentSchema = InstrumentFieldsSchema;
export type CreateInstrumentInput = z.infer<typeof CreateInstrumentSchema>;

export const UpdateInstrumentSchema = InstrumentFieldsSchema.extend({
  id: z.string().uuid(),
}).omit({ symbol: true });
export type UpdateInstrumentInput = z.infer<typeof UpdateInstrumentSchema>;

export const InstrumentIdSchema = z.object({ id: z.string().uuid() });
export type InstrumentIdInput = z.infer<typeof InstrumentIdSchema>;

// --- Market holidays ---

export const MarketHolidayDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

export const CreateMarketHolidaySchema = z.object({
  date: MarketHolidayDateSchema,
  name: z.string().min(1),
});
export type CreateMarketHolidayInput = z.infer<typeof CreateMarketHolidaySchema>;

export const MarketHolidayIdSchema = z.object({ id: z.string().uuid() });
export type MarketHolidayIdInput = z.infer<typeof MarketHolidayIdSchema>;

// --- Ops console (Checkpoint 9, ops.edit - docs/ARCHITECTURE.md D47) ---

export const FeedModeSchema = z.enum(["live", "delayed_15m", "paused"]);
export type FeedModeInput = z.infer<typeof FeedModeSchema>;

// Mandatory free-text reason on every halt/unhalt (founder's requirement) -
// a fat-finger-length upper bound, not a product limit, same reasoning as
// every other MAX_* bound in this codebase.
export const MAX_HALT_REASON_LENGTH = 500;
export const HaltReasonSchema = z
  .string()
  .trim()
  .min(1, "A reason is required")
  .max(MAX_HALT_REASON_LENGTH, `Reason must be at most ${MAX_HALT_REASON_LENGTH} characters`);

// trading-control-charts (owner-approved) - per-user trading-access mode.
// "default": the existing world-progress gate decides (unchanged
// behavior). "force_enabled"/"force_disabled" each require a reason -
// enforced here via superRefine, not a DB NOT NULL constraint, since
// "default" legitimately has none. requireFullAccess (DOB/consent/legal)
// is never affected by any mode - see src/server/worlds/service.ts's
// getTradingAccessStatus, the one place this mode is actually interpreted.
export const TradingAccessModeSchema = z.enum(["default", "force_enabled", "force_disabled"]);
export type TradingAccessModeInput = z.infer<typeof TradingAccessModeSchema>;

export const MAX_TRADING_ACCESS_REASON_LENGTH = 500;
export const SetUserTradingAccessSchema = z
  .object({
    mode: TradingAccessModeSchema,
    reason: z
      .string()
      .trim()
      .max(MAX_TRADING_ACCESS_REASON_LENGTH, `Reason must be at most ${MAX_TRADING_ACCESS_REASON_LENGTH} characters`)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode !== "default" && !data.reason) {
      ctx.addIssue({
        code: "custom",
        message: "A reason is required when forcing trading access enabled or disabled",
        path: ["reason"],
      });
    }
  });
export type SetUserTradingAccessInput = z.infer<typeof SetUserTradingAccessSchema>;
