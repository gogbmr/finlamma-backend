"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GLASS_PANEL } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import { setUserAvatarAction } from "../actions";

type AvatarOption = { id: string; name: { en: string }; imageUrl: string; isDefault: boolean };

export function UserAvatarControl({
  userId,
  currentAvatarId,
  avatars,
}: {
  userId: string;
  currentAvatarId: string | null;
  avatars: AvatarOption[];
}) {
  const [isPending, startTransition] = useTransition();
  // "" represents the null/"use default" choice - native <select> values
  // are always strings.
  const [selected, setSelected] = useState(currentAvatarId ?? "");

  const dirty = selected !== (currentAvatarId ?? "");
  const currentAvatar = avatars.find((a) => a.id === currentAvatarId);

  function save() {
    startTransition(async () => {
      const result = await setUserAvatarAction(userId, selected || null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Avatar updated");
    });
  }

  return (
    <div className={cn(GLASS_PANEL, "space-y-3 p-4")}>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">Avatar</h2>
        <p className="text-xs text-muted-foreground">
          Changes which predefined avatar this learner shows - never a photo upload. Audit-logged.
        </p>
      </div>

      <div className="flex items-center gap-3">
        {currentAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL, not a static asset
          <img src={currentAvatar.imageUrl} alt="" className="h-12 w-12 rounded-full border border-border object-cover" />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-border bg-muted/30 text-[10px] text-muted-foreground">
            Default
          </div>
        )}

        <select
          className="h-9 rounded-md border border-border bg-background px-2 text-sm"
          value={selected}
          disabled={isPending}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">— Use the default avatar —</option>
          {avatars.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name.en}
              {a.isDefault ? " (default)" : ""}
            </option>
          ))}
        </select>

        <Button type="button" size="sm" onClick={save} disabled={isPending || !dirty}>
          Save
        </Button>
      </div>
    </div>
  );
}
