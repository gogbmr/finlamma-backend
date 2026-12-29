// Builds openapi/openapi.json from the OpenAPI registry. Run via `pnpm contract`
// (also regenerates docs/API_ENDPOINTS.md). Do not hand-edit the output.
import "../envConfig";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { registry } from "../src/lib/openapi";

// Import every route file that registers a path as a side effect. Add one
// import per resource as new routes get built.
import "../src/app/api/v1/health/route";
import "../src/app/api/v1/health/details/route";
import "../src/app/api/v1/me/route";
import "../src/app/api/v1/me/handle/reroll/route";
import "../src/app/api/v1/avatars/route";
import "../src/app/api/v1/me/avatar/route";
import "../src/app/api/v1/legal/[type]/route";
import "../src/app/api/v1/me/legal-status/route";
import "../src/app/api/v1/me/legal/accept/route";
import "../src/app/api/v1/me/date-of-birth/route";
import "../src/app/api/v1/me/onboarding-complete/route";
import "../src/app/api/v1/me/parent-consent/request/route";
import "../src/app/api/v1/me/legal/reapproval/resend/route";
import "../src/app/api/v1/mentors/route";
import "../src/app/api/v1/mentors/[key]/route";
import "../src/app/api/v1/worlds/route";
import "../src/app/api/v1/worlds/[id]/lessons/route";
import "../src/app/api/v1/lessons/[id]/route";
import "../src/app/api/v1/lessons/[id]/serve/route";
import "../src/app/api/v1/lessons/[id]/complete/route";
import "../src/app/api/v1/lessons/[id]/steps/[n]/serve/route";
import "../src/app/api/v1/lessons/[id]/steps/[n]/answer/route";
import "../src/app/api/v1/me/current-lesson/route";
import "../src/app/api/v1/me/stats/streak/route";
import "../src/app/api/v1/me/stats/xp/route";
import "../src/app/api/v1/me/stats/vmoney/route";
import "../src/app/api/v1/me/stats/time/route";
import "../src/app/api/v1/me/profile/overview/route";
import "../src/app/api/v1/me/certificates/route";
import "../src/app/api/v1/me/certificates/[worldId]/route";
import "../src/app/api/v1/me/certificates/[worldId]/pdf/route";
import "../src/app/api/v1/me/session-time/route";
import "../src/app/api/v1/me/daily-goals/route";
import "../src/app/api/v1/me/badges/route";
import "../src/app/api/v1/me/rewards/route";
import "../src/app/api/v1/me/rewards/[id]/claim/route";
import "../src/app/api/v1/me/wallet/route";
import "../src/app/api/v1/me/wallet/history/route";
import "../src/app/api/v1/me/report-card/route";
import "../src/app/api/v1/trade/instruments/route";
import "../src/app/api/v1/trade/instruments/search/route";
import "../src/app/api/v1/trade/instruments/[symbol]/route";
import "../src/app/api/v1/trade/instruments/[symbol]/candles/route";
import "../src/app/api/v1/trade/instruments/[symbol]/chart-candles/route";
import "../src/app/api/v1/trade/watchlist/route";
import "../src/app/api/v1/trade/watchlist/[symbol]/route";
import "../src/app/api/v1/trade/market-status/route";
import "../src/app/api/v1/trade/indices/route";
import "../src/app/api/v1/relay/config/route";
import "../src/app/api/v1/trade/orders/route";
import "../src/app/api/v1/trade/orders/[id]/cancel/route";
import "../src/app/api/v1/me/portfolio/summary/route";
import "../src/app/api/v1/me/portfolio/stats/route";
import "../src/app/api/v1/me/portfolio/trades/route";
import "../src/app/api/v1/trade/funds/route";
import "../src/app/api/v1/trade/funds/summary/route";
import "../src/app/api/v1/trade/funds/[id]/route";
import "../src/app/api/v1/trade/funds/orders/route";
import "../src/app/api/v1/trade/funds/sip/route";
import "../src/app/api/v1/trade/funds/sip/[id]/route";
import "../src/app/api/v1/news/feed/route";
import "../src/app/api/v1/news/[id]/route";
import "../src/app/api/v1/news/[id]/read/route";
import "../src/app/api/v1/news/[id]/bookmark/route";
import "../src/app/api/v1/news/desk-picks/route";
import "../src/app/api/v1/pulse-check/current/route";
import "../src/app/api/v1/pulse-check/start/route";
import "../src/app/api/v1/pulse-check/[attemptId]/steps/[n]/serve/route";
import "../src/app/api/v1/pulse-check/[attemptId]/steps/[n]/answer/route";
import "../src/app/api/v1/pulse-check/[attemptId]/finish/route";
import "../src/app/api/v1/pulse-check/[attemptId]/result/route";
import "../src/app/api/webhooks/clerk/route";
import "../src/app/api/webhooks/clerk-staff/route";
import "../src/app/api/v1/arena/leaderboard/route";
import "../src/app/api/v1/arena/worlds/route";
import "../src/app/api/v1/arena/worlds/[worldId]/leaderboard/route";
import "../src/app/api/v1/arena/activity/route";
import "../src/app/api/v1/arena/cheers/route";
import "../src/app/api/v1/me/arena/cheers/route";
import "../src/app/api/v1/arena/chips/route";
import "../src/app/api/v1/me/arena/chips/route";
import "../src/app/api/v1/me/arena/contests/route";
import "../src/app/api/v1/users/[userId]/public-profile/route";
import "../src/app/api/v1/arena/competitions/current/route";
import "../src/app/api/v1/arena/competitions/current/enter/route";
import "../src/app/api/v1/arena/competitions/current/trades/route";
import "../src/app/api/v1/arena/competitions/current/me/route";
import "../src/app/api/v1/arena/competitions/current/leaderboard/route";
import "../src/app/api/v1/arena/competitions/route";
import "../src/app/api/v1/arena/competitions/[id]/route";
import "../src/app/api/v1/arena/competitions/[id]/leaderboard/route";
import "../src/app/api/v1/arena/competitions/[id]/me/route";
import "../src/app/api/v1/arena/competitions/[id]/join/route";
import "../src/app/api/v1/arena/khelo/route";
import "../src/app/api/v1/doubt-zone/threads/route";
import "../src/app/api/v1/doubt-zone/threads/[id]/messages/route";
import "../src/app/api/v1/doubt-zone/threads/[id]/messages/[messageId]/report/route";
import "../src/app/api/v1/me/push-token/route";
import "../src/app/api/v1/me/notification-prefs/route";
import "../src/app/api/v1/me/notifications/route";
import "../src/app/api/v1/me/notifications/mark-read/route";
import "../src/app/api/v1/me/notifications/unread-count/route";
import "../src/app/api/webhooks/revenuecat/route";
import "../src/app/api/v1/me/entitlements/route";
import "../src/app/api/v1/me/home-popup/route";
import "../src/app/api/v1/me/home-popup/event/route";
import "../src/app/api/track/route";

const generator = new OpenApiGeneratorV31(registry.definitions);

const document = generator.generateDocument({
  openapi: "3.1.0",
  info: {
    title: "Finlamma API",
    version: "2.24.0",
    description:
      "REST API for the Finlamma mobile app (/api/v1) and the internal admin/relay endpoints.",
  },
});

const outPath = path.join(process.cwd(), "openapi", "openapi.json");
mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(document, null, 2) + "\n");
console.log(`Wrote ${outPath} (${Object.keys(document.paths ?? {}).length} paths)`);
