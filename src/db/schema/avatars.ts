import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { idAndTimestamps, type LocalizedText } from "./_helpers";

// Predefined avatars (founder decision, 2026-12-20): staff manage a fixed
// catalog, users pick one - never a photo upload by a learner (CLAUDE.md
// rule 10, kid-safe). `imageKey` is an S3 object key (src/lib/s3.ts) into
// the existing lesson-media bucket under an `avatars/` prefix, same
// signed-URL pattern as mentors.artKey/worlds.artKey - never null once a
// row exists, since create always happens together with an upload (unlike
// mentors/worlds, which allow a draft with no art yet). `isDefault` has a
// partial unique index below instead of an application-only check, so
// Postgres itself makes "at most one default" true by construction, not
// just by convention - the same reasoning D73/D54 give for preferring a
// real constraint over an app-level invariant wherever one is available.
// `users.avatarId` (users.ts) is nullable and means "use whichever avatar
// is currently the default," resolved at read time - so a new user needs
// no write here at all and automatically tracks the default if staff ever
// change it.
export const avatars = pgTable(
  "avatars",
  {
    ...idAndTimestamps(),
    imageKey: text("image_key").notNull(),
    name: jsonb("name").$type<LocalizedText>().notNull(),
    sortOrder: integer("sort_order").notNull(),
    active: boolean("active").default(true).notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
  },
  (t) => [
    index("avatars_active_idx").on(t.active),
    uniqueIndex("avatars_sort_order_idx").on(t.sortOrder),
    uniqueIndex("avatars_single_default_idx")
      .on(t.isDefault)
      .where(sql`${t.isDefault} = true`),
  ],
).enableRLS();
