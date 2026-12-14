"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GLASS_PANEL } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import { MAX_TRADING_ACCESS_REASON_LENGTH } from "@/server/trading/schemas";
import { setUserTradingAccessAction } from "../actions";

type TradingAccessMode = "default" | "force_enabled" | "force_disabled";
type TradingAccessReason = "unlocked" | "locked_by_progress" | "disabled_by_admin";

const MODE_LABEL: Record<TradingAccessMode, string> = {
  default: "Default (world progress)",
  force_enabled: "Force enabled",
  force_disabled: "Force disabled",
};

const MODES: TradingAccessMode[] = ["default", "force_enabled", "force_disabled"];

function modeEffect(mode: TradingAccessMode): string {
  switch (mode) {
    case "default":
      return "Trading follows the normal rule: unlocked once this learner clears enough worlds.";
    case "force_enabled":
      return "Trading is unlocked for this learner right now, regardless of world progress.";
    case "force_disabled":
      return "Trading is locked for this learner right now. Every OPEN order is cancelled and every ACTIVE SIP is paused immediately. Holdings are left untouched. Re-enabling never auto-resumes a paused SIP - the learner resumes it themselves.";
  }
}

const REASON_LABEL: Record<TradingAccessReason, string> = {
  unlocked: "Unlocked",
  locked_by_progress: "Locked - world progress",
  disabled_by_admin: "Locked - disabled by staff",
};

export function TradingAccessControl({
  userId,
  access,
  status,
}: {
  userId: string;
  access: { mode: TradingAccessMode; reason: string | null; updatedAt: string } | null;
  status: { unlocked: boolean; reason: TradingAccessReason; worldsToGo: number };
}) {
  const currentMode = access?.mode ?? "default";
  const [isPending, startTransition] = useTransition();
  const [pendingMode, setPendingMode] = useState<TradingAccessMode | null>(null);
  const [reason, setReason] = useState("");

  const reasonRequired = pendingMode !== null && pendingMode !== "default";
  const reasonError = reasonRequired
    ? reason.trim().length === 0
      ? "A reason is required"
      : reason.length > MAX_TRADING_ACCESS_REASON_LENGTH
        ? `Must be at most ${MAX_TRADING_ACCESS_REASON_LENGTH} characters`
        : null
    : null;

  function confirm() {
    if (!pendingMode || reasonError) return;
    const mode = pendingMode;
    const reasonText = reason.trim();
    setPendingMode(null);
    setReason("");
    startTransition(async () => {
      const result = await setUserTradingAccessAction(userId, mode, reasonText || undefined);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Trading access set to ${MODE_LABEL[mode]}`);
    });
  }

  return (
    <div className={cn(GLASS_PANEL, "space-y-4 p-4")}>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">Trading access</h2>
        <p className="text-xs text-muted-foreground">
          Overrides the normal world-progress rule for this one learner. Parental consent, DOB and
          legal-document requirements are never affected by this control.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Badge variant={status.unlocked ? "success" : "warning"}>
          {status.unlocked ? "Unlocked" : "Locked"}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {REASON_LABEL[status.reason]}
          {status.reason === "locked_by_progress" &&
            ` - ${status.worldsToGo} more world${status.worldsToGo === 1 ? "" : "s"} to go`}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {MODES.map((mode) => (
          <Button
            key={mode}
            type="button"
            size="sm"
            variant={currentMode === mode ? "default" : "outline"}
            disabled={isPending || currentMode === mode}
            onClick={() => setPendingMode(mode)}
          >
            {MODE_LABEL[mode]}
          </Button>
        ))}
      </div>

      {access?.reason && (
        <p className="text-xs text-muted-foreground">
          Current reason: <span className="text-foreground">{access.reason}</span>
        </p>
      )}

      <AlertDialog open={pendingMode !== null} onOpenChange={(open) => !open && setPendingMode(null)}>
        <AlertDialogContent className={GLASS_PANEL}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Set trading access to {pendingMode ? MODE_LABEL[pendingMode] : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>{pendingMode ? modeEffect(pendingMode) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1 px-6 pb-2">
            <Label htmlFor="trading-access-reason">
              Reason {reasonRequired ? "(required)" : "(optional)"}
            </Label>
            <Textarea
              id="trading-access-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. founder testing account, support escalation #1234"
              className={cn(reasonError && "border-destructive")}
            />
            {reasonError && <p className="text-xs text-destructive">{reasonError}</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirm} disabled={reasonError !== null}>
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
