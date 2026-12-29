import { z } from "zod";
import { DEFAULT_USER_PREFERENCES, languageEnum, themeEnum } from "@/db/schema";
import { registry } from "@/lib/openapi";
import { PeerHandleSchema } from "@/server/peer-handles/schemas";
import { IndianStateSchema } from "@/server/shared/schemas";

const LanguageSchema = z.enum(languageEnum.enumValues).openapi({
  example: "en",
  description: "en (English), hi (Hindi) or hx (Hinglish).",
});
const ThemeSchema = z.enum(themeEnum.enumValues).openapi({ example: "dark" });

// SET-08/09/10: sound/haptics/data-saver toggles, one small jsonb blob per
// docs/DATA_MODEL.md rather than three narrow columns.
const PreferencesSchema = z
  .object({
    sound: z.boolean().openapi({ example: true, description: "In-app sound effects on/off." }),
    haptics: z.boolean().openapi({ example: true, description: "Haptic feedback on/off." }),
    dataSaver: z.boolean().openapi({
      example: false,
      description: "Serves lower-resolution lesson videos when on.",
    }),
    cheersEnabled: z.boolean().openapi({
      example: true,
      description:
        "Off hides this learner's cheer button from every other learner's Arena view - no " +
        "cheers can be sent to them while off. Never affects cheers they've already received.",
    }),
    homePopupsEnabled: z.boolean().openapi({
      example: true,
      description:
        "Off stops every home popup - both milestone celebrations and the daily news popup - " +
        "from ever being shown to this learner. Default true.",
    }),
  })
  .openapi({ example: DEFAULT_USER_PREFERENCES });

// docs/ARCHITECTURE.md D36 (settled, not aspirational): this field is NEVER
// rendered to any other learner, in this endpoint or any future one -
// including Arena's public player profile (Phase 6, FEATURE_MAP AR-20),
// which shows a set of admin-curated preset chips instead of this free text.
// Free text a minor writes, shown to other minors, with no moderation
// pipeline, is a child-safety risk (contact details, school names, a
// grooming vector) this app does not take on. If a future feature ever
// needs to surface something learner-authored to other learners, it must be
// a new, separately-reviewed field/mechanism - never this one.
const BIO_MAX_LENGTH = 280;
const BioSchema = z
  .string()
  .trim()
  .max(BIO_MAX_LENGTH, `Bio must be ${BIO_MAX_LENGTH} characters or fewer`)
  .nullable()
  .openapi({
    example: "Saving up for my first SIP!",
    description: "Free-text, self-editable, private to the owner - never shown to any other learner.",
  });

// Optional (docs/PRODUCT_SPEC.md §3, decided): used only to place the
// learner in Arena's state-scope leaderboard. Never returned by, or
// readable from, any endpoint another learner can see - not even Arena's
// public player profile.
const StateSchema = IndianStateSchema.nullable().openapi({
  example: "Maharashtra",
  description:
    "Optional. Used only to place you in Arena's state-scope leaderboard - never shown on " +
    "your or anyone else's public profile.",
});

// Derived from the exact same logic requireFullAccess uses to gate access
// (src/server/onboarding/service.ts getOnboardingConsentState) - never a
// parallel computation, so this can never silently disagree with what the
// app can actually do. Private to the owner only: never returned on any
// endpoint another learner can see.
const ParentConsentStatusSchema = z
  .enum(["not_required", "not_requested", "pending", "consented", "refused", "withdrawn"])
  .openapi({
    example: "not_required",
    description:
      "Onboarding/consent step for this account. \"not_required\": an adult account, or date " +
      "of birth not set yet. \"not_requested\": a minor account with date of birth set, but no " +
      "parent-consent email sent yet. \"pending\": a consent email was sent and the parent " +
      "hasn't acted yet. \"consented\" / \"refused\" / \"withdrawn\": the parent's resolution. " +
      "Always \"not_required\" once the account turns 18, regardless of any earlier parent " +
      "decision - this mirrors requireFullAccess, which stops checking consent at that point too.",
  });

export const MeDataSchema = registry.register(
  "Me",
  z.object({
    id: z.uuid().openapi({ example: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }),
    firstName: z.string().nullable().openapi({
      example: "Chirag",
      description:
        "Private to the owner (D73, docs/ARCHITECTURE.md) - never shown to another learner. " +
        "Only ever first name, never the full last name.",
    }),
    lastInitial: z.string().length(1).nullable().openapi({
      example: "B",
      description:
        "Legacy field, retired (D73) - no longer written for new or existing accounts going " +
        "forward. Kept here, still private to the owner, only for accounts that already had " +
        "one before this change.",
    }),
    handle: PeerHandleSchema,
    avatarUrl: z.url().nullable().openapi({
      description:
        "Signed URL to the caller's chosen (or current default) avatar, or null if no avatar " +
        "exists yet at all - the app shows initials in that case.",
    }),
    email: z.string().nullable().openapi({ example: "chirag@example.com" }),
    phone: z.string().nullable().openapi({ example: "+919876543210" }),
    language: LanguageSchema,
    theme: ThemeSchema,
    bio: BioSchema,
    state: StateSchema,
    preferences: PreferencesSchema,
    dobSet: z.boolean().openapi({
      example: true,
      description: "Whether this account has set its date of birth yet (PATCH /me/date-of-birth).",
    }),
    isMinor: z.boolean().nullable().openapi({
      example: false,
      description:
        "Null until dobSet is true. Computed live from date of birth on every call, so this " +
        "flips to false the moment the account turns 18.",
    }),
    parentConsentStatus: ParentConsentStatusSchema,
  }),
);

export const MeResponseSchema = registry.register(
  "MeResponse",
  z.object({ data: MeDataSchema }),
);

// language/theme/bio/preferences - the fields our DB owns outright. Name,
// email and phone are Clerk-owned identity fields: they're changed through
// Clerk's own UI on the mobile app and flow in automatically via the
// existing user.updated webhook, so there's no second write path to keep in
// sync. `preferences` is always sent whole (not deep-merged) - the app
// already holds the full current object from GET /me before it ever shows a
// toggle to change one field of it, so a partial-merge endpoint would only
// add complexity for a case the client never actually has.
export const UpdateMeRequestSchema = registry.register(
  "UpdateMeRequest",
  z
    .object({
      language: LanguageSchema.optional(),
      theme: ThemeSchema.optional(),
      bio: BioSchema.optional(),
      state: StateSchema.optional(),
      preferences: PreferencesSchema.optional(),
    })
    .refine(
      (v) =>
        v.language !== undefined ||
        v.theme !== undefined ||
        v.bio !== undefined ||
        v.state !== undefined ||
        v.preferences !== undefined,
      { message: "Provide at least one of language, theme, bio, state or preferences" },
    ),
);

export type UpdateMeInput = z.infer<typeof UpdateMeRequestSchema>;

export const DeleteMeResponseSchema = registry.register(
  "DeleteMeResponse",
  z.object({ data: z.object({ deleted: z.literal(true) }) }),
);
