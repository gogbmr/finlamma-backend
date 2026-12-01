"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { glassPanel } from "@/components/admin/glass";
import { updateDoubtZoneAccessSettingsAction } from "./actions";

export type DoubtZoneAccessSettings = {
  enabledForEveryone: boolean;
  allowlistEmails: string[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseEmailLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function settingsError(allowlistText: string): string | null {
  const lines = parseEmailLines(allowlistText);
  const bad = lines.find((line) => !EMAIL_RE.test(line));
  if (bad) return `"${bad}" doesn't look like a valid email`;
  return null;
}

// docs/WORK_LOG.md's "Open blockers" section lists exactly these two items
// - keep this text and that list in sync; remove both together once an
// item is actually resolved, not just one side.
const OPEN_BLOCKERS = [
  "No server-side block on revealing an open quiz question's answer yet (prompt-instruction only, today's app-level Chat hiding is the real protection).",
  "No chat message retention/TTL policy or lawyer answer yet - messages are stored indefinitely.",
];

export function DoubtZoneAccessSettingsEditor({ settings }: { settings: DoubtZoneAccessSettings }) {
  const [isPending, startTransition] = useTransition();
  const [enabledForEveryone, setEnabledForEveryone] = useState(settings.enabledForEveryone);
  const [allowlistText, setAllowlistText] = useState(settings.allowlistEmails.join("\n"));

  const error = settingsError(allowlistText);

  function save() {
    if (error) return;
    const allowlistEmails = parseEmailLines(allowlistText);
    startTransition(async () => {
      const result = await updateDoubtZoneAccessSettingsAction({ enabledForEveryone, allowlistEmails });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Doubt Zone access settings saved");
    });
  }

  return (
    <div className={glassPanel("max-w-2xl space-y-4 p-4")}>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">Doubt Zone access</h2>
        <p className="text-xs text-muted-foreground">
          Who can use Doubt Zone (&quot;Lamma AI&quot;) right now. An active staff member&apos;s
          own account is always allowed, in addition to anyone listed below.
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={enabledForEveryone}
          onChange={(e) => setEnabledForEveryone(e.target.checked)}
        />
        Enabled for everyone (turns off the allowlist restriction entirely)
      </label>

      {enabledForEveryone && !settings.enabledForEveryone && (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          <p className="font-semibold">Open blockers - review before enabling for everyone:</p>
          <ul className="list-inside list-disc space-y-0.5">
            {OPEN_BLOCKERS.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-1">
        <Label>Allowlisted emails (one per line)</Label>
        <Textarea
          value={allowlistText}
          onChange={(e) => setAllowlistText(e.target.value)}
          rows={4}
          placeholder="deepakbmr07@gmail.com"
        />
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button type="button" onClick={save} disabled={isPending || error !== null}>
        Save
      </Button>
    </div>
  );
}
