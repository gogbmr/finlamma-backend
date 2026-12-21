import { UserCog } from "lucide-react";
import { headers } from "next/headers";
import { AdminGlassBackground, glassPanel } from "@/components/admin/glass";
import { Forbidden } from "@/components/admin/forbidden";
import { PageHeader } from "@/components/admin/page-header";
import { requireStaff } from "@/lib/auth";
import { requestMeta } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { getActiveAvatarsForApp, getUserAvatarIdForAdmin } from "@/server/avatars/service";
import { getPermissionKeysForRole } from "@/server/staff/repo";
import { getUserTradingDetailForAdmin } from "@/server/trading/service";
import { TradingAccessControl } from "./trading-access-control";
import { UserAvatarControl } from "./user-avatar-control";

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let actor;
  try {
    actor = await requireStaff("ops.view");
  } catch {
    return <Forbidden message="You don't have permission to view learner detail." />;
  }

  const meta = requestMeta(await headers());

  let detail;
  try {
    detail = await getUserTradingDetailForAdmin(actor, id, meta);
  } catch (err) {
    if (err instanceof AppError && err.code === "NOT_FOUND") {
      return <Forbidden message="No learner with this id." />;
    }
    throw err;
  }

  // avatar.edit is a separate permission from this page's own ops.view gate
  // (owner decision) - the control below only renders for staff who hold
  // it, never relying on hiding alone (the action itself re-checks too).
  const grantedKeys = await getPermissionKeysForRole(actor.roleId);
  const canEditAvatar = grantedKeys.has("avatar.edit");
  const [currentAvatarId, activeAvatars] = canEditAvatar
    ? [await getUserAvatarIdForAdmin(detail.user.id), await getActiveAvatarsForApp()]
    : [null, []];

  return (
    <AdminGlassBackground>
      <div className="space-y-3">
        <div className={glassPanel("px-5 py-4")}>
          <PageHeader
            breadcrumbs={[
              { label: "Admin", href: "/admin" },
              { label: "Ops Console", href: "/admin/ops" },
              { label: detail.user.displayName },
            ]}
            icon={UserCog}
            title={detail.user.displayName}
            description={detail.user.email ?? undefined}
          />
        </div>

        <TradingAccessControl
          userId={detail.user.id}
          access={
            detail.access
              ? {
                  mode: detail.access.mode,
                  reason: detail.access.reason,
                  updatedAt: detail.access.updatedAt.toISOString(),
                }
              : null
          }
          status={detail.status}
        />

        {canEditAvatar && (
          <UserAvatarControl
            userId={detail.user.id}
            currentAvatarId={currentAvatarId}
            avatars={activeAvatars}
          />
        )}
      </div>
    </AdminGlassBackground>
  );
}
