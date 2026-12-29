// Narrow, additive-only fix for the live database: scripts/seed-roles.ts
// (pnpm db:seed) does more than add what's missing - it unconditionally
// overwrites every role's name/description and every permission's
// description back to its own hardcoded values (scripts/seed-roles.ts:249-
// 266), which would clobber a role renamed/re-described by hand via
// Admin's Roles page, and its role_permissions grants
// (scripts/seed-roles.ts:276-305), while onConflictDoNothing on insert,
// would silently RE-ADD any of its hardcoded grants that a staff member
// deliberately revoked by hand. So it is not run here.
//
// This script only ever INSERTs - the 3 home_popup.* permission rows
// (scripts/seed-roles.ts:120-122, same key/description text) and their
// grant to super_admin - each via onConflictDoNothing, same idiom
// scripts/seed-roles.ts's own role_permissions insert already uses. It
// never UPDATEs an existing row, so it can't overwrite a hand-edited role
// name/description or any other permission, and it touches no role besides
// super_admin. Safe to run twice: a second run finds every row already
// present and inserts nothing.
import "../envConfig";
import { eq } from "drizzle-orm";
import { logActivity } from "../src/lib/activity-log";
import { db } from "../src/db/client";
import { permissions, rolePermissions, roles } from "../src/db/schema";

const HOME_POPUP_PERMISSIONS = [
  { key: "home_popup.view", description: "View the Home Popups admin page." },
  { key: "home_popup.create", description: "Create a new home popup rule draft." },
  { key: "home_popup.edit", description: "Edit, publish or turn off a home popup rule." },
] as const;

async function main() {
  const [superAdmin] = await db.select().from(roles).where(eq(roles.key, "super_admin")).limit(1);
  if (!superAdmin) throw new Error("super_admin role not found - run pnpm db:seed first to create the base roles");

  let insertedPermissions = 0;
  let grantedCount = 0;
  for (const permission of HOME_POPUP_PERMISSIONS) {
    const inserted = await db
      .insert(permissions)
      .values(permission)
      .onConflictDoNothing({ target: permissions.key })
      .returning({ id: permissions.id });
    if (inserted.length > 0) insertedPermissions++;

    const [row] = inserted.length > 0
      ? inserted
      : await db.select({ id: permissions.id }).from(permissions).where(eq(permissions.key, permission.key)).limit(1);

    const granted = await db
      .insert(rolePermissions)
      .values({ roleId: superAdmin.id, permissionId: row.id })
      .onConflictDoNothing({ target: [rolePermissions.roleId, rolePermissions.permissionId] })
      .returning({ id: rolePermissions.id });

    if (granted.length > 0) {
      grantedCount++;
      await logActivity({
        actorType: "system",
        action: "role.permission_granted",
        targetType: "role",
        targetId: superAdmin.id,
        metadata: { roleKey: "super_admin", permissionKey: permission.key, source: "grant-home-popup-permissions" },
      });
    }
  }

  console.log(
    `Inserted ${insertedPermissions} new permission row(s), granted ${grantedCount} new permission(s) to super_admin.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
