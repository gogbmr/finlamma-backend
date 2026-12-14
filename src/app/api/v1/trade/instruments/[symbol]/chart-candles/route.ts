import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { okWithDisclaimer, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { parseBeforeCursor, parseChartInterval, parseChartRange } from "@/server/market/chart-candles";
import { ChartCandlesResponseSchema, ChartIntervalSchema, ChartRangeSchema } from "@/server/market/schemas";
import { getInstrumentChartCandles } from "@/server/market/service";
import { requireFullAccess } from "@/server/onboarding/service";

registry.registerPath({
  method: "get",
  path: "/api/v1/trade/instruments/{symbol}/chart-candles",
  summary: "Get candlestick history for the full TradingView-style chart (trading-control-charts Part B)",
  description:
    "Granular OHLCV candles for the full-screen chart's interval chips (1m/5m/15m/30m/45m/1h/2h/4h/1d/1w/1mo), " +
    "with scroll-back support. `range` sets how much history one page covers - both the FIRST page and every " +
    "scroll-back page. To load older bars, pass the oldest bar's `timestamp` already shown back as `before`; " +
    "stop once `hasMore` is false. Not every interval/range combination is valid (e.g. 5Y/MAX are 1w/1mo-only) - " +
    "an invalid one is a 400 VALIDATION_FAILED naming the allowed ranges. This is a separate endpoint from " +
    "GET .../candles (TR-05/16's fixed 1D/1W/1M/3M/1Y timeframes) - that one is unchanged.",
  tags: ["Trade"],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ symbol: z.string().openapi({ example: "RELIANCE" }) }),
    query: z.object({
      interval: ChartIntervalSchema,
      range: ChartRangeSchema,
      before: z.string().datetime().optional().openapi({
        description: "Scroll-back cursor - load the page of bars ending strictly before this instant.",
      }),
    }),
  },
  responses: {
    200: {
      description: "OHLCV candles, oldest first, plus hasMore",
      content: { "application/json": { schema: ChartCandlesResponseSchema } },
    },
    400: {
      description: "Invalid interval, range, before, or a range not supported for this interval",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: {
            error: {
              code: "VALIDATION_FAILED",
              message: "range 5Y isn't supported for interval 15m - allowed: 1D, 5D, 1M",
            },
          },
        },
      },
    },
    401: {
      description: "Not signed in",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "UNAUTHENTICATED", message: "Sign-in required" } },
        },
      },
    },
    403: {
      description: "Onboarding, parental consent or legal acceptance is incomplete",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: {
            error: { code: "FORBIDDEN", message: "Complete onboarding before using this feature" },
          },
        },
      },
    },
    404: {
      description: "No active instrument with this symbol",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "NOT_FOUND", message: "No instrument with this symbol" } },
        },
      },
    },
  },
});

export const GET = withErrors(
  async (req: Request, { params }: { params: Promise<{ symbol: string }> }) => {
    const user = await requireUser(req);
    await requireFullAccess(user);
    const { symbol } = await params;
    const { searchParams } = new URL(req.url);

    const interval = parseChartInterval(searchParams.get("interval"));
    const range = parseChartRange(searchParams.get("range"));
    const before = parseBeforeCursor(searchParams.get("before"));

    const result = await getInstrumentChartCandles(symbol.toUpperCase(), { interval, range, before });
    return okWithDisclaimer(result.data, result.disclaimer, result.disclaimerLocalized);
  },
);
