import { PartyPopper } from "lucide-react";
import { Forbidden } from "@/components/admin/forbidden";
import { PageHeader } from "@/components/admin/page-header";
import { AdminGlassBackground, glassPanel } from "@/components/admin/glass";
import { getStaffMember } from "@/lib/auth";
import { paginateRows, readPageParams } from "@/lib/admin/paginate";
import { getPermissionKeysForRole } from "@/server/staff/repo";
import { getHomePopupLimits, getHomePopupRuleEditorData } from "@/server/home-popups/service";
import { HomePopupEditor } from "./home-popup-editor";

type RuleRow = Awaited<ReturnType<typeof getHomePopupRuleEditorData>>[number];

const RULE_SORT_COMPARATORS: Record<string, (a: RuleRow, b: RuleRow) => number> = {
  metric: (a, b) => a.metric.localeCompare(b.metric),
  priority: (a, b) => b.priority - a.priority,
  status: (a, b) => a.status.localeCompare(b.status),
};

function ruleSearchText(r: RuleRow): string {
  return `${r.title.en} ${r.title.hi} ${r.title.hx} ${r.metric} ${r.status}`;
}

type StatusFilter = "draft" | "published" | "off" | null;

function parseStatusFilter(raw: string | string[] | undefined): StatusFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "draft" || value === "published" || value === "off" ? value : null;
}

export default async function HomePopupsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  const staff = await getStaffMember();
  if (!staff) return <Forbidden message="Staff sign-in required." />;

  const grantedKeys = await getPermissionKeysForRole(staff.roleId);
  const canCreate = grantedKeys.has("home_popup.create");
  const canEdit = grantedKeys.has("home_popup.edit");
  if (!grantedKeys.has("home_popup.view")) {
    return <Forbidden message="You don't have permission to view home popups." />;
  }

  const [rules, limits] = await Promise.all([getHomePopupRuleEditorData(), getHomePopupLimits()]);

  const params = searchParams ? await searchParams : {};
  const pageState = readPageParams(params, { allowedSorts: Object.keys(RULE_SORT_COMPARATORS) });
  const statusFilter = parseStatusFilter(params.status);

  const paged = paginateRows(rules, {
    search: pageState.q,
    searchText: ruleSearchText,
    filter: statusFilter ? (r) => r.status === statusFilter : undefined,
    sort: pageState.sort,
    dir: pageState.dir,
    comparators: RULE_SORT_COMPARATORS,
    page: pageState.page,
    pageSize: pageState.pageSize,
  });

  return (
    <AdminGlassBackground>
      <div className="space-y-3">
        <div className={glassPanel("px-5 py-4")}>
          <PageHeader
            breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Home Popups" }]}
            icon={PartyPopper}
            title="Home Popups"
          />
        </div>

        <HomePopupEditor
          rules={paged.rows}
          limits={limits}
          canCreate={canCreate}
          canEdit={canEdit}
          total={paged.total}
          page={paged.page}
          pageCount={paged.pageCount}
          pageSize={paged.pageSize}
          q={pageState.q}
          sort={pageState.sort}
          dir={pageState.dir}
          status={statusFilter}
        />
      </div>
    </AdminGlassBackground>
  );
}
