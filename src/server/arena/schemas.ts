import { z } from "zod";
// Side-effect import: registers Zod's .openapi() extension method - must run
// before any .openapi() call in this file (see src/lib/openapi.ts).
import "@/lib/openapi";
import { PeerHandleSchema } from "@/server/peer-handles/schemas";
import { LocalizedTextSchema } from "@/server/shared/schemas";

export const ArenaScopeKindSchema = z.enum(["world", "state", "india", "global"]).openapi({
  example: "global",
  description:
    "Which leaderboard to view (FEATURE_MAP AR-07). 'world' is the caller's own current " +
    "world team; 'state' uses the caller's own users.state if set. A thin state pool " +
    "transparently falls back to 'india' (see fallbackApplied on the response).",
});

const LeaderboardRowSchema = z.object({
  rank: z.number().int().positive().openapi({ example: 1 }),
  userId: z.uuid().openapi({ example: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }),
  handle: PeerHandleSchema,
  avatarUrl: z.url().nullable().openapi({
    description: "Signed URL to this learner's chosen (or current default) avatar, or null if no avatar exists yet at all.",
  }),
  xp: z.number().int().nonnegative().openapi({ example: 2710, description: "XP earned this week." }),
  isSelf: z.boolean().openapi({ example: false }),
  zone: z.enum(["promote", "safe", "demote"]).nullable().openapi({
    example: "promote",
    description:
      "This scope's current league zone (docs/ARCHITECTURE.md D54). Promotion and the neutral " +
      "'safe' band are visible on anyone's row; 'demote' is only ever shown on your OWN row - " +
      "on someone else's row it's always null, whether they're actually in 'demote' or the " +
      "league hasn't settled yet.",
  }),
  rankDelta: z.number().int().nullable().openapi({
    example: 3,
    description:
      "AR-09's weekly move indicator: positive = moved up N ranks since last week's settlement, " +
      "negative = moved down, null = nothing to compare (a new entrant this week, or this scope " +
      "didn't settle last week - e.g. below the privacy floor).",
  }),
  streak: z.number().int().nonnegative().nullable().openapi({
    example: 4,
    description:
      "This learner's current learning streak - the same value GET /users/{userId}/public-profile " +
      "already exposes. Nothing beyond that public value is added here.",
  }),
  badgeCount: z.number().int().nonnegative().openapi({ example: 5, description: "Unlocked badge count." }),
  todayXp: z.number().int().nonnegative().nullable().openapi({
    example: 180,
    description:
      "XP earned since IST midnight today. Only ever populated on GET " +
      "/arena/worlds/{worldId}/leaderboard - null on every other leaderboard surface.",
  }),
});

const SeasonRewardSchema = z.object({
  vmAmountPaise: z.number().int().nonnegative().openapi({ example: 50000 }),
  badgeId: z.uuid().nullable().openapi({ description: "null until an admin sets up the Arena crest badge, or for a zone that never awards one." }),
});

export const ArenaLeaderboardResponseSchema = z.object({
  data: z.object({
    requestedScope: z.string().openapi({
      example: "state:Maharashtra",
      description: "The scope actually requested, before any privacy-floor fallback.",
    }),
    scope: z.string().openapi({
      example: "india",
      description: "The scope actually returned - may differ from requestedScope, see fallbackApplied.",
    }),
    fallbackApplied: z.boolean().openapi({
      example: true,
      description:
        "true when the requested scope's pool was below the minimum size (settings_kv, " +
        "default 20) and this response falls back to a broader scope instead.",
    }),
    notEnoughPlayers: z.boolean().openapi({
      example: false,
      description:
        "true when even the returned scope doesn't meet the minimum pool size - the app " +
        "should render 'not enough players yet' rather than this (possibly empty) list.",
    }),
    weekStartDate: z.string().openapi({ example: "2026-09-28", description: "Monday IST, this week." }),
    weekEndsAt: z.string().datetime().openapi({
      example: "2026-10-05T18:30:00.000Z",
      description: "Exclusive end of this settlement week (next Monday 00:00 IST) - diff against serverNow for a drift-free countdown.",
    }),
    serverNow: z.string().datetime().openapi({ example: "2026-09-28T10:12:00.000Z" }),
    world: z
      .object({
        id: z.uuid().openapi({ example: "c1c6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }),
        name: LocalizedTextSchema,
        journeyOrder: z.number().int().positive().openapi({
          example: 1,
          description:
            "This world's position in the learning journey (1 = Money World, the first world) - " +
            "the same `order` column GET /api/v1/worlds exposes, so the app can render this " +
            "card without a second catalog request.",
        }),
        theme: z.string().openapi({
          example: "#7C3AED",
          description: "Cosmetic accent hex color for this world's card - same value GET /api/v1/worlds exposes.",
        }),
        code: z.string().nullable().openapi({
          example: "MW",
          description:
            "This world's 2-letter staff-chosen code (e.g. \"MW\" for Money World) - the crest " +
            "key for this world's card. Arena crests never show photos (owner decision), so " +
            "there's no art/signed-URL field here at all. Null only for a pre-existing world " +
            "that predates this field (see src/db/schema/worlds.ts) - never null for a newly " +
            "published one.",
        }),
      })
      .nullable()
      .openapi({
        description:
          "The world this leaderboard resolved to for this learner - set whenever `scope` " +
          "(the RESOLVED scope, not necessarily what was requested) is a world scope, null " +
          "otherwise (e.g. scope=state/india/global, or a thin world fell back before reaching " +
          "here - in practice GET /arena/worlds/{worldId}/leaderboard always has one, since a " +
          "world scope never falls back to a broader one).",
      }),
    poolSize: z.number().int().nonnegative().openapi({ example: 214 }),
    // App asks batch, item A7: the exact zone boundary this scope's rows[]
    // were assigned from (Math.max(1, Math.round(poolSize/4)) - the
    // prototype's own formula, unchanged) - so the app's zone dividers can
    // never disagree with what rows[].zone already shows.
    promoteCount: z.number().int().positive().openapi({ example: 54, description: "Top N ranks promote." }),
    demoteCount: z.number().int().positive().openapi({ example: 54, description: "Bottom N ranks demote." }),
    rows: z.array(LeaderboardRowSchema).max(11).openapi({
      description:
        "Owner decision: at most the top 10 ranked rows (ARENA_TOP_N), plus the caller's own row " +
        "appended if they'd otherwise fall outside that window (so at most 11 total) - never " +
        "every player, even when poolSize is far larger. Rankings/counts (poolSize, " +
        "promoteCount/demoteCount) still reflect the FULL pool regardless.",
    }),
    self: z
      .object({
        rank: z.number().int().positive(),
        xp: z.number().int().nonnegative(),
        rankDelta: z.number().int().nullable().openapi({ example: 3 }),
        zone: z.enum(["promote", "safe", "demote"]).nullable().openapi({
          example: "promote",
          description:
            "The caller's own current league zone (docs/ARCHITECTURE.md D54) - always visible " +
            "here (including 'demote'), same rule rows[]'s own isSelf row already follows. " +
            "Added so the caller's zone is always readable even when they fall outside the top " +
            "10 rows[] returns.",
        }),
      })
      .nullable()
      .openapi({
        description:
          "The caller's own rank/xp/zone, even if outside `rows` (AR-06) - always available " +
          "regardless of the top-10 cap on `rows`.",
      }),
    myStats: z.object({
      lessonsCompleted: z.number().int().nonnegative().openapi({
        example: 6,
        description: "Completed lessons in the caller's own CURRENT world - independent of the scope this response resolved to.",
      }),
      quizAccuracyPct: z.number().int().min(0).max(100).nullable().openapi({ example: 82 }),
      simPnlPaise: z.number().int().openapi({
        example: 125000,
        description:
          "All-time P&L from the real trading simulator (holdings/orders, GET /portfolio's own " +
          "allTimePnlPaise) - NOT the Monthly Competition's isolated sandbox.",
      }),
    }).openapi({ description: "The Players tab's \"My stats\" tile - computed once for the caller, never per row." }),
    // App asks batch, item A6: what this week's settlement would actually
    // pay for each zone - the same admin-tunable settings the weekly
    // settlement job reads, never a duplicated/guessed copy. demote always
    // pays 0 VM (D55 - no demoteVmReward setting exists); the crest badge
    // is only ever awarded on promote.
    seasonRewards: z.object({
      promote: SeasonRewardSchema,
      safe: SeasonRewardSchema,
      demote: SeasonRewardSchema,
    }),
  }),
});

const WorldsLeaderboardRowSchema = z.object({
  worldId: z.uuid().openapi({ example: "c1c6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }),
  title: z.object({ en: z.string(), hi: z.string(), hx: z.string() }).openapi({
    example: { en: "Money World", hi: "मनी वर्ल्ड", hx: "Money World" },
  }),
  xp: z.number().int().nonnegative().openapi({ example: 48210, description: "Total weekly XP, this world's team." }),
  memberCount: z.number().int().nonnegative().openapi({ example: 214 }),
  xpPerMember: z.number().int().nonnegative().openapi({
    example: 225,
    description: "xp / memberCount, rounded - lets a small world compete on average, not just total.",
  }),
  deltaPct: z.number().int().nullable().openapi({
    example: 21,
    description: "% change vs last week's total. Null if last week's total was 0 (nothing to compare against).",
  }),
  sparkline: z
    .array(z.object({ date: z.string().openapi({ example: "2026-09-22" }), xp: z.number().int().nonnegative() }))
    .openapi({ description: "Oldest-first daily totals, up to the last 7 IST days. Shorter if less history exists." }),
  journeyOrder: z.number().int().positive().openapi({
    example: 1,
    description:
      "This world's position in the learning journey (1 = Money World, the first world) - the " +
      "same `order` column GET /api/v1/worlds exposes, so the app can render this card without " +
      "a second catalog request.",
  }),
  theme: z.string().openapi({
    example: "#7C3AED",
    description: "Cosmetic accent hex color for this world's card - same value GET /api/v1/worlds exposes.",
  }),
  code: z.string().nullable().openapi({
    example: "MW",
    description:
      "This world's 2-letter staff-chosen code (e.g. \"MW\" for Money World) - the crest key " +
      "for this world's card. Arena crests never show photos (owner decision), so there's no " +
      "art/signed-URL field here at all. Null only for a pre-existing world that predates this " +
      "field (see src/db/schema/worlds.ts) - never null for a newly published one.",
  }),
});

const WorldsLeaderboardSelfSchema = z
  .object({
    worldId: z.uuid(),
    rank: z.number().int().positive().openapi({ example: 3 }),
    myContributionXp: z.number().int().nonnegative().openapi({ example: 180, description: "This learner's own weekly XP, already folded into their world's total above." }),
    gapToNextWorldXp: z.number().int().nonnegative().nullable().openapi({
      example: 1200,
      description: "XP gap to overtake the world ranked just above mine. Null when mine is already #1.",
    }),
    dailyTargetXp: z.number().int().nonnegative().openapi({
      example: 500,
      description: "A cosmetic admin-set daily pace guide (settings_kv arena_daily_xp_target_per_learner) - never a gate.",
    }),
  })
  .nullable()
  .openapi({ description: "Null only if no published world could be resolved for this learner at all." });

export const ArenaWorldsResponseSchema = z.object({
  data: z.object({
    weekStartDate: z.string().openapi({ example: "2026-09-28" }),
    worlds: z.array(WorldsLeaderboardRowSchema),
    self: WorldsLeaderboardSelfSchema,
  }),
});

// arena-update Phase 1 item 5. One unified, merged-and-sorted feed - a
// field is null whenever this item's kind has nothing to say for it (no new
// table backs any of this: xp_events + reward_rules for lesson/quiz/pulse/
// cheer/other, league_settlements for promotion, world_xp_snapshots for
// world_change).
const ActivityFeedKindSchema = z.enum(["lesson", "quiz", "pulse", "cheer", "promotion", "world_change", "other"]).openapi({
  description:
    "'pulse' never actually occurs today - Pulse Check pays VM only, never XP (docs/ARCHITECTURE.md " +
    "D51) - kept for forward-compatibility with reward_activity_kind's own 'pulse_check' value.",
});

const ActivityFeedItemSchema = z.object({
  kind: ActivityFeedKindSchema,
  handle: PeerHandleSchema.openapi({ description: "Null for a world_change item - no learner involved." }),
  avatarUrl: z.url().nullable().openapi({
    description: "This item's learner's avatar, or null for a world_change item (no learner involved) or if no avatar exists yet at all.",
  }),
  amount: z.number().int().nullable().openapi({ example: 80, description: "XP amount - set only for lesson/quiz/pulse/cheer/other items." }),
  worldName: LocalizedTextSchema.nullable().openapi({ description: "Set for promotion (when the scope was a world) and world_change items." }),
  deltaPct: z.number().int().nullable().openapi({ example: 21, description: "Set only for world_change items." }),
  createdAt: z.string().datetime().openapi({ example: "2026-09-28T10:12:00.000Z" }),
});

export const ArenaActivityResponseSchema = z.object({
  data: z.object({ items: z.array(ActivityFeedItemSchema) }),
});

export const SendCheerRequestSchema = z.object({
  receiverId: z.uuid().openapi({ example: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }),
});

export const SendCheerResponseSchema = z.object({
  data: z.object({
    alreadyCheeredToday: z.boolean().openapi({
      example: false,
      description: "true if you'd already cheered this learner today - no additional XP was awarded.",
    }),
    xpAwarded: z.number().int().nonnegative().openapi({ example: 5 }),
    dailyCapReached: z.boolean().openapi({
      example: false,
      description: "true if the receiver's daily cheer-XP cap limited (or zeroed) this award.",
    }),
  }),
});

export const MyCheersSummaryResponseSchema = z.object({
  data: z.object({
    receivedThisWeek: z.number().int().nonnegative().openapi({
      example: 12,
      description: "Aggregate count only - who sent them is never shown (docs/ARCHITECTURE.md D53).",
    }),
  }),
});

const AboutMeChipSchema = z.object({
  id: z.uuid(),
  name: LocalizedTextSchema,
  iconKey: z.string().nullable().openapi({ example: "piggy-bank" }),
});

export const AboutMeChipListResponseSchema = z.object({
  data: z.array(AboutMeChipSchema),
});

export const SetMySelectedChipsRequestSchema = z.object({
  chipIds: z.array(z.uuid()).max(3).openapi({
    description: "Replaces your whole chip selection - at most 3 (settings, not schema-fixed).",
  }),
});

export const MySelectedChipsResponseSchema = z.object({
  data: z.array(AboutMeChipSchema),
});

const PublicBadgeSchema = z.object({
  id: z.uuid(),
  name: LocalizedTextSchema,
  description: LocalizedTextSchema,
  iconKey: z.string().nullable(),
  // App asks batch, item A10.
  iconUrl: z.url().nullable(),
});

const PublicWorldProgressSchema = z
  .object({
    id: z.uuid(),
    title: LocalizedTextSchema,
    completedLessons: z.number().int().nonnegative().openapi({ example: 6 }),
    totalLessons: z.number().int().nonnegative().openapi({ example: 40 }),
  })
  .nullable();

export const PublicProfileResponseSchema = z.object({
  data: z.object({
    handle: PeerHandleSchema,
    avatarUrl: z.url().nullable().openapi({
      description: "Signed URL to this learner's chosen (or current default) avatar, or null if no avatar exists yet at all.",
    }),
    level: z.number().int().positive().openapi({ example: 4 }),
    rankTitle: LocalizedTextSchema.nullable(),
    badges: z.array(PublicBadgeSchema),
    chips: z.array(AboutMeChipSchema).openapi({
      description: "Preset chips this learner picked - never free text (docs/ARCHITECTURE.md D36).",
    }),
    weekXp: z.number().int().nonnegative().openapi({ example: 1240 }),
    streak: z.object({
      current: z.number().int().nonnegative().openapi({ example: 4 }),
      longest: z.number().int().nonnegative().openapi({ example: 12 }),
    }),
    quizAccuracyPct: z.number().int().min(0).max(100).nullable().openapi({ example: 82 }),
    currentWorld: PublicWorldProgressSchema,
    competitionRoiBps: z.number().int().nullable().openapi({
      example: 823,
      description:
        "This learner's live ROI% x 100 in the CURRENT Monthly Competition (823 = 8.23%). Null " +
        "if there's no active competition right now, or this learner hasn't entered it.",
    }),
  }),
});

// --- Khelo (arena-update Phase 1 item 7) ---

const KheloLessonSuggestionSchema = z
  .object({
    lessonId: z.uuid(),
    title: LocalizedTextSchema,
    worldId: z.uuid(),
    xpReward: z.number().int().nonnegative().nullable().openapi({
      description: "Via previewLessonReward/reward_rules - null only if no active reward rule exists for this lesson's kind.",
    }),
    lessonsRemainingInWorld: z.number().int().nonnegative().openapi({ example: 2 }),
  })
  .nullable()
  .openapi({ description: "Null when every published lesson in this learner's current world is already completed." });

const KheloPulseCheckSuggestionSchema = z.object({
  state: z.enum(["startable", "completed", "not_ready"]).openapi({
    description:
      "'not_ready' when today's edition hasn't been built yet (the daily job hasn't run, or " +
      "produced zero eligible questions) - 'completed' once the caller's first attempt for it is " +
      "done - otherwise 'startable'.",
  }),
  rewardKind: z.literal("vm").openapi({ description: "Pulse Check pays VM only, never XP (docs/ARCHITECTURE.md D51) - unchanged by this redesign." }),
  vmRemainingToday: z.number().int().nonnegative().openapi({
    example: 180,
    description: "settings_kv pulse_check_scoring.dailyVmCap minus what this learner has already banked today.",
  }),
});

export const ArenaKheloResponseSchema = z.object({
  data: z.object({
    nextLesson: KheloLessonSuggestionSchema,
    pulseCheck: KheloPulseCheckSuggestionSchema,
  }),
});

// --- Staff (admin) - plain Zod, not OpenAPI-registered (admin mutations are
// Server Actions per docs/ARCHITECTURE.md D16) ---

// All three languages required - same "no draft state to hold an
// incomplete row in" reasoning as rank_titles (src/server/rank-titles/schemas.ts).
const NonBlankLocalizedTextSchema = z.object({
  en: z.string().min(1, "English name is required"),
  hi: z.string().min(1, "Hindi name is required"),
  hx: z.string().min(1, "Hinglish name is required"),
});

export const AboutMeChipInputSchema = z.object({
  name: NonBlankLocalizedTextSchema,
  iconKey: z.string().nullable().optional(),
  active: z.boolean(),
});
export type AboutMeChipInput = z.infer<typeof AboutMeChipInputSchema>;

// Phase 6 Checkpoint 3 (docs/ARCHITECTURE.md D55/D56) - same MAX_REWARD_AMOUNT
// bound every other admin-authored VM figure in this codebase uses
// (src/server/economy/schemas.ts), since a league reward is the same order
// of magnitude as a lesson/badge reward, not a separate scale.
const MAX_ARENA_VM_AMOUNT = 5000;
export const ArenaLeagueSettingsInputSchema = z.object({
  promoteVmReward: z.number().int().nonnegative().max(MAX_ARENA_VM_AMOUNT),
  safeVmReward: z.number().int().nonnegative().max(MAX_ARENA_VM_AMOUNT),
  weeklyVmCap: z.number().int().nonnegative().max(MAX_ARENA_VM_AMOUNT),
  cheerWeeklySenderReceiverCap: z.number().int().nonnegative().max(MAX_ARENA_VM_AMOUNT),
  crestBadgeId: z.string().uuid().nullable(),
  // arena-update Phase 2 item 10: stored and admin-editable here now, but
  // NOT yet wired into computeZonesForRankedList (which still hardcodes
  // Math.round(n/4), i.e. 25%) - that change feeds live settlement and was
  // explicitly held back pending a separate review.
  zonePct: z.number().int().min(10).max(40),
  minLeaderboardPoolSize: z.number().int().min(5).max(500),
  dailyXpTargetPerLearner: z.number().int().min(1).max(5000),
});
export type ArenaLeagueSettingsInput = z.infer<typeof ArenaLeagueSettingsInputSchema>;
