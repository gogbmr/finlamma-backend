import { UserCircle } from "lucide-react";
import { Forbidden } from "@/components/admin/forbidden";
import { PageHeader } from "@/components/admin/page-header";
import { AdminGlassBackground, glassPanel } from "@/components/admin/glass";
import { requireStaff } from "@/lib/auth";
import { getPermissionKeysForRole } from "@/server/staff/repo";
import { listAvatarsForAdmin } from "@/server/avatars/service";
import { AvatarsEditor } from "./avatars-editor";

export default async function AvatarsPage() {
  let staff;
  try {
    staff = await requireStaff("avatar.view");
  } catch {
    return <Forbidden message="You don't have permission to view avatars." />;
  }

  // One query for every permission this page needs, same pattern
  // src/app/admin/(dashboard)/mentors/page.tsx uses - never 3+ separate
  // DB-querying roleHasPermission calls via a bare Promise.all (rule 15).
  const grantedKeys = await getPermissionKeysForRole(staff.roleId);
  const canCreate = grantedKeys.has("avatar.create");
  const canEdit = grantedKeys.has("avatar.edit");
  const canDelete = grantedKeys.has("avatar.delete");

  const avatars = await listAvatarsForAdmin();

  return (
    <AdminGlassBackground>
      <div className="space-y-3">
        <div className={glassPanel("px-5 py-4")}>
          <PageHeader
            breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Avatars" }]}
            icon={UserCircle}
            title="Avatars"
            description="The predefined avatars learners can pick from - there is no photo upload."
          />
        </div>

        <AvatarsEditor
          avatars={avatars.map((a) => ({
            id: a.id,
            name: a.name,
            imageUrl: a.imageUrl,
            sortOrder: a.sortOrder,
            active: a.active,
            isDefault: a.isDefault,
            usageCount: a.usageCount,
          }))}
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
        />
      </div>
    </AdminGlassBackground>
  );
}
