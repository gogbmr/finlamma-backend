// world-backgrounds (2026-12-25): one-off upload of the 7 prototype lesson
// path backgrounds into the first 7 worlds (by `order`), matched purely by
// filename suffix - never a hardcoded world id/code, since worlds are a
// dynamic, staff-managed list (docs/ARCHITECTURE.md D25) that could be
// reordered or grow/shrink at any time.
//
// Source files live in the read-only UI prototype folder
// (D:\...\ui_file\screens\lesson_path_page_ui, outside this repo - CLAUDE.md
// says never modify that folder; this script only ever reads from it) - the
// 7 files whose name ends "-1.gif" through "-7.gif" (there are other GIFs/
// PNGs in that folder too, deliberately ignored: they don't match the
// suffix pattern). "-1" goes to the first world in journey order, up to
// "-7" for the seventh; any world beyond the 7th (or, if there are fewer
// than 7 worlds, any unused suffix) is simply left alone.
//
// SAFE BY DEFAULT: only writes when run with --apply, same convention as
// scripts/teardown-dev-users.ts / scripts/seed-dev-users.ts. Safe to run
// twice either way: a world that already has a backgroundImageKey is always
// skipped (dry run reports this too), never re-uploaded or overwritten -
// so a second run (apply or not) is a no-op for every world the first run
// already touched.
//
// Run via `npx tsx scripts/oneoff/upload-world-backgrounds.ts` (dry run) or
// `npx tsx scripts/oneoff/upload-world-backgrounds.ts --apply` (real
// upload + DB write).
import "../../envConfig";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { asc, eq } from "drizzle-orm";
import { db } from "../../src/db/client";
import { worlds } from "../../src/db/schema";
import { getImageDimensions, imageContentType, imageExtension, sniffImageType } from "../../src/lib/image";
import { uploadObject } from "../../src/lib/s3";

const SOURCE_DIR =
  "D:\\nextjs_projects\\finlamma final project\\ui_file\\screens\\lesson_path_page_ui";

// Matches worlds/service.ts's uploadWorldBackgroundImage exactly - this
// script runs the same validation a real admin upload would, just without
// the staff-permission check (there's no staff actor in a one-off script).
const MAX_BACKGROUND_IMAGE_BYTES = 4 * 1024 * 1024; // 4MB
const BACKGROUND_IMAGE_MIN_WIDTH = 1080;
const BACKGROUND_IMAGE_MIN_HEIGHT = 1920;

const APPLY = process.argv.includes("--apply");

// Only the files whose name ends exactly "-<1-7>.gif" - e.g. "Animated
// Aurora Valley Palace-1.gif" matches (suffix 1), "Aurora Valley Academy
// Animation.gif" and "Money World_ Zigzag Learning Path.png" don't (no
// numeric suffix / wrong extension) and are correctly ignored.
const SUFFIX_PATTERN = /-([1-7])\.gif$/i;

function findSourceFiles(): Map<number, string> {
  const files = readdirSync(SOURCE_DIR);
  const bySuffix = new Map<number, string>();
  for (const file of files) {
    const match = file.match(SUFFIX_PATTERN);
    if (!match) continue;
    const suffix = Number(match[1]);
    const existing = bySuffix.get(suffix);
    if (existing) {
      throw new Error(
        `Two files match suffix -${suffix}.gif ("${existing}" and "${file}") - ambiguous, fix the source folder before running this script.`,
      );
    }
    bySuffix.set(suffix, file);
  }
  return bySuffix;
}

type WorldForMapping = { id: string; order: number; title: { en: string }; backgroundImageKey: string | null };

// Falls back to a column-list that excludes background_image_key when that
// column doesn't exist in this database yet (undefined_column, Postgres
// code 42703) - lets the dry-run's file -> world mapping print correctly
// even before drizzle/0075_cold_salo.sql has been applied (CLAUDE.md rule
// 8: migrations need approval before `pnpm db:migrate`). Pre-migration,
// every world's backgroundImageKey is necessarily null (the column doesn't
// exist yet), so the fallback hardcodes that rather than guessing.
async function selectWorldsOrdered(): Promise<WorldForMapping[]> {
  try {
    return await db
      .select({ id: worlds.id, order: worlds.order, title: worlds.title, backgroundImageKey: worlds.backgroundImageKey })
      .from(worlds)
      .orderBy(asc(worlds.order));
  } catch (err) {
    const code = (err as { cause?: { code?: string } }).cause?.code;
    if (code !== "42703") throw err;
    console.log(
      "\n(background_image_key column not found - migration not applied yet; treating every world as having no background.)",
    );
    const rows = await db
      .select({ id: worlds.id, order: worlds.order, title: worlds.title })
      .from(worlds)
      .orderBy(asc(worlds.order));
    return rows.map((r) => ({ ...r, backgroundImageKey: null }));
  }
}

async function main() {
  const bySuffix = findSourceFiles();
  console.log(`Found ${bySuffix.size}/7 source file(s) in ${SOURCE_DIR}:`);
  for (let suffix = 1; suffix <= 7; suffix++) {
    console.log(`  -${suffix}.gif -> ${bySuffix.get(suffix) ?? "(missing)"}`);
  }

  const allWorlds = await selectWorldsOrdered();
  console.log(`\nFound ${allWorlds.length} world(s), in journey order.`);
  console.log(`\n${APPLY ? "APPLYING" : "DRY RUN (pass --apply to upload + write for real)"}`);
  console.log("\nfile -> world:");

  for (let i = 0; i < allWorlds.length; i++) {
    const world = allWorlds[i]!;
    const suffix = i + 1;
    const label = `"${world.title.en || "(untitled)"}" (order ${world.order}, id ${world.id})`;

    if (world.backgroundImageKey) {
      console.log(`  (skip - already has a background) -> ${label}`);
      continue;
    }

    const file = bySuffix.get(suffix);
    if (!file) {
      console.log(`  (no source file for position ${suffix}) -> ${label} - stays null`);
      continue;
    }

    const fullPath = join(SOURCE_DIR, file);
    const body = readFileSync(fullPath);

    if (body.byteLength > MAX_BACKGROUND_IMAGE_BYTES) {
      console.log(
        `  ${file} -> ${label}: SKIPPED - ${body.byteLength} bytes exceeds the ${MAX_BACKGROUND_IMAGE_BYTES} byte cap`,
      );
      continue;
    }
    const detectedType = sniffImageType(body, { allowGif: true });
    if (!detectedType) {
      console.log(`  ${file} -> ${label}: SKIPPED - not a recognized PNG/JPEG/WebP/GIF image`);
      continue;
    }
    const dimensions = getImageDimensions(body, detectedType);
    const warning =
      dimensions && (dimensions.width < BACKGROUND_IMAGE_MIN_WIDTH || dimensions.height < BACKGROUND_IMAGE_MIN_HEIGHT)
        ? ` (warning: ${dimensions.width}x${dimensions.height}, below ${BACKGROUND_IMAGE_MIN_WIDTH}x${BACKGROUND_IMAGE_MIN_HEIGHT} - may look blurry, uploading anyway)`
        : "";

    console.log(`  ${file} -> ${label}${warning}`);

    if (!APPLY) continue;

    const key = `worlds/${world.id}/background/${randomUUID()}.${imageExtension(detectedType)}`;
    await uploadObject(key, body, imageContentType(detectedType));
    await db.update(worlds).set({ backgroundImageKey: key }).where(eq(worlds.id, world.id));
    console.log(`    uploaded -> ${key}`);
  }

  if (bySuffix.size > allWorlds.length) {
    console.log(
      `\n${bySuffix.size - allWorlds.length} source file(s) have no matching world position (only ${allWorlds.length} world(s) exist) and were not used.`,
    );
  }

  if (!APPLY) {
    console.log("\nDry run only - nothing was uploaded or written.");
  }
}

// Guard, same idiom as scripts/import-nse-equities.ts - lets a future test
// import findSourceFiles/SUFFIX_PATTERN without also firing the full run.
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
