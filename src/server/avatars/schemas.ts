import { z } from "zod";
// Side-effect import: registers Zod's .openapi() extension method - must run
// before any .openapi() call in this file (see src/lib/openapi.ts).
import "@/lib/openapi";
import { registry } from "@/lib/openapi";
import { LocalizedTextSchema } from "@/server/shared/schemas";

export { LocalizedTextSchema };
export type { LocalizedText } from "@/server/shared/schemas";

// --- App-facing (OpenAPI-registered) ---

export const AvatarSchema = registry.register(
  "Avatar",
  z.object({
    id: z.uuid(),
    name: LocalizedTextSchema.openapi({
      example: { en: "Panda", hi: "पांडा", hx: "Panda" },
    }),
    imageUrl: z.url().openapi({
      description: "Short-lived signed URL to the avatar's image (cached, src/lib/s3.ts getCachedSignedDownloadUrl).",
    }),
    isDefault: z.boolean().openapi({
      example: false,
      description: "Whether this is the avatar shown to anyone who hasn't picked one.",
    }),
  }),
);
export type Avatar = z.infer<typeof AvatarSchema>;

export const AvatarListResponseSchema = registry.register(
  "AvatarListResponse",
  z.object({ data: z.array(AvatarSchema) }),
);

export const SetMyAvatarRequestSchema = registry.register(
  "SetMyAvatarRequest",
  z.object({
    avatarId: z.uuid().openapi({ example: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }),
  }),
);
export type SetMyAvatarInput = z.infer<typeof SetMyAvatarRequestSchema>;

export const MyAvatarResponseSchema = registry.register(
  "MyAvatarResponse",
  z.object({
    data: z.object({
      avatarId: z.uuid(),
      avatarUrl: z.url(),
    }),
  }),
);

// --- Staff (admin) - plain Zod, not OpenAPI-registered (admin mutations are
// Server Actions per docs/ARCHITECTURE.md D16, same convention as
// src/server/mentors/schemas.ts / src/server/legal/schemas.ts) ---

// All three languages required and non-empty (trimmed) - unlike mentors/
// worlds, avatars have no separate draft/publish lifecycle gating this, so
// the completeness check applies at create/update time directly.
export const AvatarNameSchema = LocalizedTextSchema.refine(
  (v) => v.en.trim().length > 0 && v.hi.trim().length > 0 && v.hx.trim().length > 0,
  { message: "Provide a name in English, Hindi and Hinglish" },
);

export const CreateAvatarSchema = z.object({
  name: AvatarNameSchema,
});
export type CreateAvatarInput = z.infer<typeof CreateAvatarSchema>;

export const UpdateAvatarSchema = z.object({
  id: z.uuid(),
  name: AvatarNameSchema,
  active: z.boolean(),
});
export type UpdateAvatarInput = z.infer<typeof UpdateAvatarSchema>;

export const AvatarIdSchema = z.object({ id: z.uuid() });
export type AvatarIdInput = z.infer<typeof AvatarIdSchema>;

export const ReorderAvatarSchema = z.object({
  id: z.uuid(),
  newOrder: z.number().int().positive(),
});
export type ReorderAvatarInput = z.infer<typeof ReorderAvatarSchema>;

// /admin/users/[id] (avatar.edit) - staff changing a learner's avatar.
// `avatarId: null` reverts to "use the current default avatar", a real,
// valid choice here (unlike SetMyAvatarRequestSchema, this isn't the
// self-service endpoint, so it isn't restricted to active avatars either -
// staff can see and pick any avatar that exists).
export const AdminSetUserAvatarSchema = z.object({
  userId: z.uuid(),
  avatarId: z.uuid().nullable(),
});
export type AdminSetUserAvatarInput = z.infer<typeof AdminSetUserAvatarSchema>;
