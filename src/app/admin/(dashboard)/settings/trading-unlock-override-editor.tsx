"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmChangesDialog, diffChangedFields } from "@/components/admin/confirm-changes-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GLASS_PANEL } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import type { TradingUnlockOverride } from "@/server/settings/schemas";
import { updateTradingUnlockOverrideAction } from "./actions";

// watchlist-update (owner-approved, internal/support use only): a staff-
// editable list of user ids exempted from the normal world-progress
// trading-unlock gate - e.g. the founder's own test account, or a named
// tester. One id per line, trimmed and deduped on save - not a fancy
// tag-input, since this is a rarely-touched support lever, not a
// day-to-day editing surface. MUST be emptied before beta/launch
// (docs/ROADMAP.md's pre-launch checklist).
function parseUserIdLines(text: string): string[] {
  const ids = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return Array.from(new Set(ids));
}

export function TradingUnlockOverrideEditor({ override }: { override: TradingUnlockOverride }) {
  const [isPending, startTransition] = useTransition();
  const [text, setText] = useState(override.userIds.join("\n"));
  const [savedUserIds, setSavedUserIds] = useState(override.userIds);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const nextUserIds = parseUserIdLines(text);
  const changedFields = diffChangedFields([
    { label: "Override user ids", oldValue: savedUserIds.join(", ") || null, newValue: nextUserIds.join(", ") || null },
  ]);

  function doSave() {
    startTransition(async () => {
      const result = await updateTradingUnlockOverrideAction({ userIds: nextUserIds });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Trading-unlock override saved");
      setSavedUserIds(nextUserIds);
      setText(nextUserIds.join("\n"));
    });
  }

  return (
    <div className={cn(GLASS_PANEL, "max-w-2xl space-y-4 p-4")}>
      <h2 className="text-sm font-semibold text-foreground">Trading-unlock override (internal testing only)</h2>
      <p className="text-xs text-muted-foreground">
        User ids listed here can trade without clearing the normal world-progress gate above. This
        is a support/testing escape hatch, not a product rule - it must be empty before beta/launch.
        It never touches XP, quiz attempts or lesson progress, and has zero effect on any user not
        listed here.
      </p>

      <div className="space-y-1">
        <Label>User ids (one per line)</Label>
        <Textarea
          className="font-mono text-xs"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="c2d51380-27eb-4d0f-86f6-73e79898ef03"
        />
      </div>

      <Button type="button" onClick={() => setConfirmOpen(true)} disabled={isPending}>
        Save
      </Button>

      <ConfirmChangesDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Save trading-unlock override list?"
        description="Every listed user id trades immediately with no world-progress gate, until removed from this list."
        fields={changedFields}
        pending={isPending}
        onConfirm={() => {
          setConfirmOpen(false);
          doSave();
        }}
      />
    </div>
  );
}
