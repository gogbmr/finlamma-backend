import { Forbidden } from "@/components/admin/forbidden";
import { PageHeader } from "@/components/admin/page-header";
import { AdminGlassBackground, glassPanel } from "@/components/admin/glass";
import { requireStaff } from "@/lib/auth";
import { getArenaLeagueSettingsForAdmin, listAboutMeChipsForAdmin } from "@/server/arena/service";
import { getBadgeEditorData } from "@/server/badges/service";
import { getDailyGoalsSettings } from "@/server/daily-goals/service";
import { getVmIssuanceMultiplier, listRewardRulesForAdmin } from "@/server/economy/service";
import { getLevelCurveSettings } from "@/server/leveling/service";
import { listPeerHandlesForAdmin } from "@/server/peer-handles/service";
import { listRankTitlesForAdmin } from "@/server/rank-titles/service";
import { getLessonFlowScoringSettings, getTradingUnlockOverrideSettings } from "@/server/settings/service";
import { roleHasPermission } from "@/server/staff/repo";
import { getStreaksSettings } from "@/server/streaks/service";
import { listTopicsForAdmin } from "@/server/topics/service";
import { EconomySettingsEditor } from "./economy-settings-editor";
import { LevelCurveSettingsEditor } from "./level-curve-settings-editor";
import { DailyGoalsSettingsEditor } from "./daily-goals-settings-editor";
import { RankTitlesEditor } from "./rank-titles-editor";
import { AboutMeChipsEditor } from "./about-me-chips-editor";
import { PeerHandlesEditor } from "./peer-handles-editor";
import { ArenaLeagueSettingsEditor } from "./arena-league-settings-editor";
import { ScoringSettingsEditor } from "./scoring-settings-editor";
import { TradingUnlockOverrideEditor } from "./trading-unlock-override-editor";
import { StreaksSettingsEditor } from "./streaks-settings-editor";
import { TopicsEditor } from "./topics-editor";

export default async function SettingsPage() {
  let staff;
  try {
    staff = await requireStaff("settings.view");
  } catch {
    return <Forbidden message="You don't have permission to view settings. Only super_admin does." />;
  }

  // The page itself only requires settings.view, but the reward-rules and
  // VM-multiplier editors below call actions gated on the separate
  // economy.edit (updateRewardRuleAction/updateVmIssuanceMultiplierAction,
  // src/app/admin/(dashboard)/settings/actions.ts) - rendering them for a
  // viewer who lacks it would show live money controls that silently fail
  // on submit instead of being hidden. Both permissions are super_admin-only
  // today (scripts/seed-roles.ts), so this has no visible effect yet, but
  // it stops that from becoming a real gap if the two are ever split apart.
  const canManageEconomy = await roleHasPermission(staff.roleId, "economy.edit");

  const scoring = await getLessonFlowScoringSettings();
  const tradingUnlockOverride = await getTradingUnlockOverrideSettings();
  const streaksSettings = await getStreaksSettings();
  const levelCurveSettings = await getLevelCurveSettings();
  const rankTitles = await listRankTitlesForAdmin();
  const dailyGoalsSettings = await getDailyGoalsSettings();
  const topics = await listTopicsForAdmin();
  const aboutMeChips = await listAboutMeChipsForAdmin();
  const peerHandles = await listPeerHandlesForAdmin();

  return (
    <AdminGlassBackground>
      <div className="space-y-3">
        <div className={glassPanel("px-5 py-4")}>
          <PageHeader
            breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Settings" }]}
            title="Settings"
          />
        </div>

        <ScoringSettingsEditor scoring={scoring} />
        <TradingUnlockOverrideEditor override={tradingUnlockOverride} />
        {canManageEconomy && <EconomyManagedSettings />}
        <StreaksSettingsEditor settings={streaksSettings} />
        <DailyGoalsSettingsEditor settings={dailyGoalsSettings} />
        <LevelCurveSettingsEditor settings={levelCurveSettings} />
        <RankTitlesEditor rankTitles={rankTitles} />
        <AboutMeChipsEditor chips={aboutMeChips} />
        <PeerHandlesEditor handles={peerHandles} />
        <TopicsEditor topics={topics} />
      </div>
    </AdminGlassBackground>
  );
}

async function EconomyManagedSettings() {
  const rewardRules = await listRewardRulesForAdmin();
  const vmIssuanceMultiplier = await getVmIssuanceMultiplier();
  const arenaLeagueSettings = await getArenaLeagueSettingsForAdmin();
  const externalBadges = (await getBadgeEditorData())
    .filter((b) => b.criteria.type === "external")
    .map((b) => ({ id: b.id, name: b.name }));
  return (
    <>
      <EconomySettingsEditor rewardRules={rewardRules} vmIssuanceMultiplier={vmIssuanceMultiplier} />
      <ArenaLeagueSettingsEditor
        settings={arenaLeagueSettings}
        externalBadges={externalBadges}
        vmIssuanceMultiplier={vmIssuanceMultiplier}
      />
    </>
  );
}
