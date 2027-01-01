"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  type ChangedFieldInput,
  ConfirmChangesDialog,
  diffChangedFields,
} from "@/components/admin/confirm-changes-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { GLASS_PANEL, GLASS_PANEL_SUBTLE } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import type { LocalizedText } from "@/server/shared/schemas";
import { MAX_COMPETITION_PRIZE_VM } from "@/server/competitions/schemas";
import {
  createCompetitionDraftAction,
  publishCompetitionAction,
  updateCompetitionDraftAction,
  updateCompetitionSettingsAction,
} from "./actions";
import { CompetitionsTable } from "./competitions-table";

type PrizeBand = { rankFrom: number; rankTo: number; vmAmount: number; badgeId: string | null };

type CompetitionRow = {
  id: string;
  name: LocalizedText;
  instrumentId: string;
  virtualCapitalPaise: number;
  windowStart: string; // ISO
  windowEnd: string; // ISO
  prizes: PrizeBand[];
  rules: LocalizedText;
  status: "draft" | "published";
  settledAt: string | null;
  unsettledReason: "no_entries" | "no_qualifying_entries" | "likely_no_price" | null;
};

type InstrumentOption = { id: string; symbol: string; name: string };
type BadgeOption = { id: string; name: LocalizedText };

const BLANK_TEXT: LocalizedText = { en: "", hi: "", hx: "" };
// D58's reduced defaults - a fixed 3-band structure, admin edits the
// amounts/badges, not the band shape itself.
const DEFAULT_PRIZES: PrizeBand[] = [
  { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: null },
  { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
  { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
];

function toDatetimeLocal(iso: string): string {
  return iso.slice(0, 16); // "2026-10-01T00:00:00.000Z" -> "2026-10-01T00:00"
}

function TextInputs({ value, onChange, label }: { value: LocalizedText; onChange: (v: LocalizedText) => void; label: string }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input placeholder="English" value={value.en} onChange={(e) => onChange({ ...value, en: e.target.value })} />
        <Input placeholder="Hindi" value={value.hi} onChange={(e) => onChange({ ...value, hi: e.target.value })} />
        <Input placeholder="Hinglish" value={value.hx} onChange={(e) => onChange({ ...value, hx: e.target.value })} />
      </div>
    </div>
  );
}

function RulesTextareas({ value, onChange }: { value: LocalizedText; onChange: (v: LocalizedText) => void }) {
  return (
    <div className="space-y-1">
      <Label>Rules text</Label>
      <Textarea placeholder="English" value={value.en} onChange={(e) => onChange({ ...value, en: e.target.value })} />
      <Textarea placeholder="Hindi" value={value.hi} onChange={(e) => onChange({ ...value, hi: e.target.value })} />
      <Textarea placeholder="Hinglish" value={value.hx} onChange={(e) => onChange({ ...value, hx: e.target.value })} />
    </div>
  );
}

function PrizeBandRow({
  band,
  label,
  badges,
  disabled,
  onChange,
}: {
  band: PrizeBand;
  label: string;
  badges: BadgeOption[];
  disabled?: boolean;
  onChange: (b: PrizeBand) => void;
}) {
  return (
    <div className="flex items-end gap-3 rounded-md border border-border p-3">
      <div className="w-20 text-sm font-medium text-foreground">{label}</div>
      <div className="space-y-1">
        <Label>VM amount</Label>
        <Input
          type="number"
          max={MAX_COMPETITION_PRIZE_VM}
          disabled={disabled}
          value={band.vmAmount}
          onChange={(e) => onChange({ ...band, vmAmount: Number(e.target.value) })}
        />
        <p className="text-xs text-muted-foreground">
          Up to {MAX_COMPETITION_PRIZE_VM.toLocaleString("en-IN")} VM per band - a separate, higher
          ceiling than lessons/badges/Arena (arena-update Phase 3, owner decision).
        </p>
      </div>
      <div className="space-y-1">
        <Label>Badge</Label>
        <Select
          value={band.badgeId ?? "none"}
          disabled={disabled}
          onValueChange={(v) => onChange({ ...band, badgeId: v === "none" ? null : v })}
        >
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            {badges.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name.en}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function CompetitionForm({
  competition,
  instruments,
  badges,
  vmIssuanceMultiplier,
  onSaved,
  onDirtyChange,
}: {
  competition: CompetitionRow | null;
  instruments: InstrumentOption[];
  badges: BadgeOption[];
  vmIssuanceMultiplier: number;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState<LocalizedText>(competition?.name ?? BLANK_TEXT);
  const [instrumentId, setInstrumentId] = useState(competition?.instrumentId ?? instruments[0]?.id ?? "");
  const [capitalRupees, setCapitalRupees] = useState(competition ? competition.virtualCapitalPaise / 100 : 100000);
  const [windowStart, setWindowStart] = useState(competition ? toDatetimeLocal(competition.windowStart) : "");
  const [windowEnd, setWindowEnd] = useState(competition ? toDatetimeLocal(competition.windowEnd) : "");
  const [prizes, setPrizes] = useState<PrizeBand[]>(competition?.prizes ?? DEFAULT_PRIZES);
  const [rules, setRules] = useState<LocalizedText>(competition?.rules ?? BLANK_TEXT);

  // arena-update Phase 2 item 11: once a PUBLISHED competition's window has
  // actually started, instrument/capital/window/prizes lock - the server
  // (updateCompetitionDraft, src/server/competitions/service.ts) is the
  // real enforcement; this only disables the inputs so staff aren't shown
  // controls that would just come back as a VALIDATION_FAILED error.
  const structuralFieldsLocked =
    competition !== null && competition.status === "published" && new Date(competition.windowStart) <= new Date();

  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);

  // Dirty the moment anything changes after the first render - safe here
  // (unlike a reset-in-place form) because onSaved() below always triggers
  // a full remount on success (the parent resets selectedId, changing this
  // component's `key`), so there's no "reset fields while keeping this
  // instance" case that would re-fire this effect and undo the save.
  const isFirstRender = useRef(true);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setDirty(true);
  }, [name, instrumentId, capitalRupees, windowStart, windowEnd, prizes, rules]);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const [confirmOpen, setConfirmOpen] = useState(false);

  function instrumentLabel(id: string): string {
    const i = instruments.find((x) => x.id === id);
    return i ? `${i.symbol} - ${i.name}` : id;
  }
  function badgeLabel(id: string | null): string {
    if (!id) return "None";
    return badges.find((b) => b.id === id)?.name.en ?? id;
  }

  // Task 7: review-before-save only applies to editing an EXISTING
  // competition - creating a brand-new one has no "old" value worth
  // confirming against. This component always remounts (a new `key`) on
  // a successful save (see the comment above), so comparing live state
  // directly against the original `competition` prop is safe - there's no
  // "saved once, kept editing the same instance" case that would need a
  // separately-advancing snapshot the way Badges/Rewards do.
  const changedFields: ChangedFieldInput[] = competition
    ? [
        { label: "Instrument", oldValue: instrumentLabel(competition.instrumentId), newValue: instrumentLabel(instrumentId) },
        // virtualCapitalPaise is explicitly NOT V Money (D57) - a sandbox
        // rupee balance - so this is pre-formatted as plain rupee text,
        // never the "vmoney" kind/label.
        {
          label: "Virtual capital",
          oldValue: `₹${(competition.virtualCapitalPaise / 100).toLocaleString("en-IN")}`,
          newValue: `₹${capitalRupees.toLocaleString("en-IN")}`,
        },
        { label: "Window start", oldValue: toDatetimeLocal(competition.windowStart), newValue: windowStart },
        { label: "Window end", oldValue: toDatetimeLocal(competition.windowEnd), newValue: windowEnd },
        { label: "1st prize (VM)", oldValue: competition.prizes[0]!.vmAmount, newValue: prizes[0]!.vmAmount, kind: "vmoney" },
        { label: "1st prize badge", oldValue: badgeLabel(competition.prizes[0]!.badgeId), newValue: badgeLabel(prizes[0]!.badgeId) },
        { label: "2nd-3rd prize (VM)", oldValue: competition.prizes[1]!.vmAmount, newValue: prizes[1]!.vmAmount, kind: "vmoney" },
        { label: "2nd-3rd prize badge", oldValue: badgeLabel(competition.prizes[1]!.badgeId), newValue: badgeLabel(prizes[1]!.badgeId) },
        { label: "4th-10th prize (VM)", oldValue: competition.prizes[2]!.vmAmount, newValue: prizes[2]!.vmAmount, kind: "vmoney" },
        { label: "4th-10th prize badge", oldValue: badgeLabel(competition.prizes[2]!.badgeId), newValue: badgeLabel(prizes[2]!.badgeId) },
        { label: "Name (en)", oldValue: competition.name.en, newValue: name.en },
        { label: "Name (hi)", oldValue: competition.name.hi, newValue: name.hi },
        { label: "Name (hx)", oldValue: competition.name.hx, newValue: name.hx },
        { label: "Rules (en)", oldValue: competition.rules.en, newValue: rules.en },
        { label: "Rules (hi)", oldValue: competition.rules.hi, newValue: rules.hi },
        { label: "Rules (hx)", oldValue: competition.rules.hx, newValue: rules.hx },
      ]
    : [];

  function doSave() {
    startTransition(async () => {
      const input = {
        name,
        instrumentId,
        virtualCapitalPaise: Math.round(capitalRupees * 100),
        windowStart,
        windowEnd,
        prizes,
        rules,
      };
      const result = competition
        ? await updateCompetitionDraftAction(competition.id, input)
        : await createCompetitionDraftAction(input);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(competition ? "Competition updated" : "Competition created");
      setDirty(false);
      onSaved();
    });
  }

  function save() {
    if (competition) {
      setConfirmOpen(true);
      return;
    }
    doSave();
  }

  function publish() {
    if (!competition) return;
    setPublishConfirmOpen(true);
  }

  function doPublish() {
    if (!competition) return;
    startTransition(async () => {
      const result = await publishCompetitionAction(competition.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Competition published");
    });
  }

  // arena-update Phase 2 item 11: the same prizePoolVm sum GET /arena/
  // competitions/current exposes to the app (src/server/competitions/
  // service.ts's getCurrentCompetitionView) - band size x vmAmount, summed -
  // x the current VM issuance multiplier, so staff see the real worst-case
  // total before committing real money to every qualifying entrant.
  const maxPayoutVm = prizes.reduce((sum, b) => sum + b.vmAmount * (b.rankTo - b.rankFrom + 1), 0);
  const maxPayoutVmAfterMultiplier = Math.round(maxPayoutVm * vmIssuanceMultiplier);
  const attachedBadgeNames = prizes
    .map((b) => (b.badgeId ? badgeLabel(b.badgeId) : null))
    .filter((n): n is string => n !== null);

  return (
    <div className={cn(GLASS_PANEL_SUBTLE, "space-y-4 p-4")}>
      <TextInputs label="Name" value={name} onChange={setName} />

      {structuralFieldsLocked && (
        <p className="rounded-md border border-admin-warning/40 bg-admin-warning-bg px-3 py-2 text-xs font-medium text-admin-warning-text">
          This competition&apos;s window has started - instrument, virtual capital, window and
          prizes are locked (real entries/trades already depend on them). Name and rules text stay
          editable.
        </p>
      )}

      <div className="space-y-1">
        <Label>Instrument</Label>
        <Select value={instrumentId} onValueChange={setInstrumentId} disabled={structuralFieldsLocked}>
          <SelectTrigger className="w-72">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {instruments.map((i) => (
              <SelectItem key={i.id} value={i.id}>
                {i.symbol} - {i.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>Virtual capital (₹)</Label>
          <Input
            type="number"
            disabled={structuralFieldsLocked}
            value={capitalRupees}
            onChange={(e) => setCapitalRupees(Number(e.target.value))}
          />
          <p className="text-xs text-muted-foreground">A sandbox balance - never V Money (D57).</p>
        </div>
        <div className="space-y-1">
          <Label>Window start</Label>
          <Input
            type="datetime-local"
            disabled={structuralFieldsLocked}
            value={windowStart}
            onChange={(e) => setWindowStart(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label>Window end</Label>
          <Input
            type="datetime-local"
            disabled={structuralFieldsLocked}
            value={windowEnd}
            onChange={(e) => setWindowEnd(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Prizes (D58 - admin-editable until the window starts)</Label>
        <PrizeBandRow
          label="1st"
          band={prizes[0]!}
          badges={badges}
          disabled={structuralFieldsLocked}
          onChange={(b) => setPrizes([b, prizes[1]!, prizes[2]!])}
        />
        <PrizeBandRow
          label="2nd-3rd"
          band={prizes[1]!}
          badges={badges}
          disabled={structuralFieldsLocked}
          onChange={(b) => setPrizes([prizes[0]!, b, prizes[2]!])}
        />
        <PrizeBandRow
          label="4th-10th"
          band={prizes[2]!}
          badges={badges}
          disabled={structuralFieldsLocked}
          onChange={(b) => setPrizes([prizes[0]!, prizes[1]!, b])}
        />
      </div>

      <RulesTextareas value={rules} onChange={setRules} />

      <div className="flex gap-2">
        <Button type="button" onClick={save} disabled={isPending}>
          {competition ? "Save" : "Create draft"}
        </Button>
        {competition?.status === "draft" && (
          <Button type="button" variant="outline" onClick={publish} disabled={isPending}>
            Publish
          </Button>
        )}
      </div>

      {competition && (
        <ConfirmChangesDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Save changes to "${competition.name.en || competition.id}"?`}
          fields={diffChangedFields(changedFields)}
          pending={isPending}
          onConfirm={() => {
            setConfirmOpen(false);
            doSave();
          }}
        />
      )}

      {competition && (
        <ConfirmChangesDialog
          open={publishConfirmOpen}
          onOpenChange={setPublishConfirmOpen}
          title={`Publish "${competition.name.en || competition.id}"?`}
          description="Once published, entrants can join and trade - instrument, virtual capital, window and prizes lock the moment the window starts."
          fields={diffChangedFields([
            {
              label: "Maximum total payout (every band fully qualifies, at the current VM multiplier)",
              oldValue: "—",
              newValue: maxPayoutVmAfterMultiplier,
              kind: "vmoney",
            },
            {
              label: "Badges awarded",
              oldValue: "—",
              newValue: attachedBadgeNames.length > 0 ? attachedBadgeNames.join(", ") : "None",
            },
          ])}
          confirmLabel="Publish"
          pending={isPending}
          onConfirm={() => {
            setPublishConfirmOpen(false);
            doPublish();
          }}
        />
      )}
    </div>
  );
}

type SettingsValue = { minQualifyingTrades: number; maxTrades: number; entryWindowPct: number };

function SettingsPanel({ initial }: { initial: SettingsValue }) {
  const [isPending, startTransition] = useTransition();
  const [settings, setSettings] = useState<SettingsValue>(initial);

  function save() {
    startTransition(async () => {
      const result = await updateCompetitionSettingsAction(settings);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Settings updated");
    });
  }

  return (
    <div className={cn(GLASS_PANEL, "space-y-3 p-4")}>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">Settings</h2>
        <p className="text-xs text-muted-foreground">
          Apply to every competition. D59: entries close after the window&apos;s first N%, and an entry
          needs at least the minimum trades to qualify for ranking/prizes at settlement.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>Min qualifying trades</Label>
          <Input
            type="number"
            value={settings.minQualifyingTrades}
            onChange={(e) => setSettings({ ...settings, minQualifyingTrades: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1">
          <Label>Max trades per entry</Label>
          <Input
            type="number"
            value={settings.maxTrades}
            onChange={(e) => setSettings({ ...settings, maxTrades: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1">
          <Label>Entry window (% of competition length)</Label>
          <Input
            type="number"
            value={settings.entryWindowPct}
            onChange={(e) => setSettings({ ...settings, entryWindowPct: Number(e.target.value) })}
          />
        </div>
      </div>
      <Button type="button" onClick={save} disabled={isPending}>
        Save settings
      </Button>
    </div>
  );
}

export function CompetitionsEditor({
  competitions,
  total,
  page,
  pageCount,
  pageSize,
  q,
  sort,
  dir,
  status,
  instruments,
  badges,
  settings,
  vmIssuanceMultiplier,
}: {
  competitions: CompetitionRow[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
  status: "draft" | "published" | null;
  instruments: InstrumentOption[];
  badges: BadgeOption[];
  settings: SettingsValue;
  vmIssuanceMultiplier: number;
}) {
  const [selectedId, setSelectedId] = useState<string | "new">(competitions[0]?.id ?? "new");
  const selected = competitions.find((c) => c.id === selectedId) ?? null;
  // Few-line confirm() guard, same pattern as the other competition.edit
  // pages - doesn't cover Prev/Next/search/sort/status, deferred to Task 4.
  const [isDirty, setIsDirty] = useState(false);

  function trySelect(id: string) {
    if (
      isDirty &&
      typeof window !== "undefined" &&
      !window.confirm("Discard unsaved changes to this competition?")
    ) {
      return;
    }
    setIsDirty(false);
    setSelectedId(id);
  }

  return (
    <div className="space-y-3">
      <div className={cn(GLASS_PANEL, "space-y-4 p-4")}>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Legacy sandbox Monthly Competition</h2>
          <p className="text-xs text-muted-foreground">
            Virtual capital never touches V Money (docs/ARCHITECTURE.md D57) - only the prize at
            settlement does. Entries are only accepted in the first part of the window and need a
            minimum number of trades to qualify for a prize (D59, see settings below).
          </p>
          <p className="rounded-md border border-admin-info/40 bg-admin-info-bg px-3 py-2 text-xs font-medium text-admin-info-text">
            For a new admin-run contest, use the Contests page instead - it ranks on learners&apos;
            own real Trade-tab orders rather than this isolated sandbox balance.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Select a competition below to edit it.</p>
          <Button type="button" size="sm" onClick={() => trySelect("new")}>
            + New competition
          </Button>
        </div>

        <CompetitionsTable
          rows={competitions.map((c) => ({
            id: c.id,
            name: c.name,
            windowStart: c.windowStart,
            windowEnd: c.windowEnd,
            status: c.status,
            settledAt: c.settledAt,
            unsettledReason: c.unsettledReason,
          }))}
          total={total}
          page={page}
          pageCount={pageCount}
          pageSize={pageSize}
          q={q}
          sort={sort}
          dir={dir}
          status={status}
          selectedId={selectedId}
          onSelect={trySelect}
        />

        <CompetitionForm
          key={selectedId}
          competition={selected}
          instruments={instruments}
          badges={badges}
          vmIssuanceMultiplier={vmIssuanceMultiplier}
          onDirtyChange={setIsDirty}
          onSaved={() => {
            setIsDirty(false);
            setSelectedId("new");
          }}
        />
      </div>

      <SettingsPanel initial={settings} />
    </div>
  );
}
