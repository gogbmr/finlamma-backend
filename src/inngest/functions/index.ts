import { accountDeletionProcessJob } from "./account-deletion-process";
import { accountDeletionReconciliationJob } from "./account-deletion-reconciliation";
import { amfiNavIngestJob } from "./amfi-nav-ingest";
import { arenaLeagueSettlementJob } from "./arena-league-settlement";
import { arenaWorldXpRollupJob } from "./arena-world-xp-rollup";
import { badgeDailyEvaluationJob } from "./badge-daily-evaluation";
import { badgePublishBackfillJob } from "./badge-publish-backfill";
import { competitionSettlementJob } from "./competition-settlement";
import { contestSettlementJob } from "./contest-settlement";
import { devLivePriceSweepJob } from "./dev-live-price-sweep";
import { homePopupDailyEvaluationJob } from "./home-popup-daily-evaluation";
import { legalReapprovalEmailsJob } from "./legal-reapproval-emails";
import { limitOrderEodCancelJob } from "./limit-order-eod-cancel";
import { limitOrderMatchingJob } from "./limit-order-matching";
import { newsDailyEditionJob } from "./news-daily-edition";
import { newsNotificationBroadcastJob } from "./news-notification-broadcast";
import { notificationsRetentionJob } from "./notifications-retention";
import { revenuecatEntitlementReconciliationJob } from "./revenuecat-entitlement-reconciliation";
import { sessionGoalNotificationsJob } from "./session-goal-notifications";
import { sipExecutionJob } from "./sip-execution";
import { streakRiskNotificationsJob } from "./streak-risk-notifications";
import { weeklyReportCardJob } from "./weekly-report-card";

// Every Inngest function the app registers, imported here so
// src/app/api/inngest/route.ts has one thing to spread into `serve()`.
export const functions = [
  accountDeletionProcessJob,
  accountDeletionReconciliationJob,
  weeklyReportCardJob,
  legalReapprovalEmailsJob,
  limitOrderMatchingJob,
  limitOrderEodCancelJob,
  devLivePriceSweepJob,
  amfiNavIngestJob,
  sipExecutionJob,
  newsDailyEditionJob,
  arenaWorldXpRollupJob,
  arenaLeagueSettlementJob,
  badgeDailyEvaluationJob,
  badgePublishBackfillJob,
  homePopupDailyEvaluationJob,
  competitionSettlementJob,
  contestSettlementJob,
  newsNotificationBroadcastJob,
  streakRiskNotificationsJob,
  sessionGoalNotificationsJob,
  notificationsRetentionJob,
  revenuecatEntitlementReconciliationJob,
];
