"use client";

import { Images } from "lucide-react";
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
import { GLASS_PANEL, GLASS_PANEL_SUBTLE, GlassIconChip } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import type { LocalizedText } from "@/server/shared/schemas";
import { MAX_COMPETITION_PRIZE_VM, MAX_COMPETITION_PRIZE_XP } from "@/server/competitions/schemas";
import {
  createContestDraftAction,
  forceSettleContestAction,
  publishContestAction,
  removeContestImageAction,
  updateContestDraftAction,
  uploadContestImageAction,
} from "./actions";
import { ContestsTable } from "./contests-table";

type Criterion = "roi_pct" | "win_rate_pct" | "total_realized_profit";
type PrizeBand = { rankFrom: number; rankTo: number; vmAmount: number; xpAmount?: number; badgeId: string | null };

type ContestRow = {
  id: string;
  name: LocalizedText;
  instrumentId: string;
  windowStart: string; // ISO
  windowEnd: string; // ISO
  criterion: Criterion;
  entryWindowPct: number;
  minQualifyingTrades: number;
  minInvestedVm: number;
  prizes: PrizeBand[];
  rules: LocalizedText;
  status: "draft" | "published";
  settledAt: string | null;
  settlementClosingPricePaise: number | null;
  unsettledReason: "mock_provider_in_production" | "price_fetch_failed" | "missing_closing_bar" | "pending" | null;
  imageUrl: string | null;
};

const UNSETTLED_REASON_COPY: Record<Exclude<ContestRow["unsettledReason"], null>, string> = {
  mock_provider_in_production: "The Mock market data provider is active in production - auto-settlement refuses to run against fabricated prices.",
  price_fetch_failed: "The last daily-candle fetch from the market data provider failed.",
  missing_closing_bar: "No daily bar was found for this contest's effective last trading day.",
  pending: "No settlement attempt has run yet.",
};

type InstrumentOption = { id: string; symbol: string; name: string };
type BadgeOption = { id: string; name: LocalizedText };

const BLANK_TEXT: LocalizedText = { en: "", hi: "", hx: "" };
const MAX_CONTEST_RANK = 10;
const DEFAULT_PRIZES: PrizeBand[] = [{ rankFrom: 1, rankTo: MAX_CONTEST_RANK, vmAmount: 500, xpAmount: 50, badgeId: null }];

const CRITERION_OPTIONS: { value: Criterion; label: string; caveat?: string }[] = [
  {
    value: "roi_pct",
    label: "ROI % (total P&L / total invested)",
    caveat:
      "Gameable: an entrant who risks very little V Money on one lucky trade can post a huge ROI% without " +
      "much actually at stake. minInvestedVm below is the main lever to curb this - it isn't enforced beyond that.",
  },
  { value: "win_rate_pct", label: "Win rate % (share of profitable sells)" },
  { value: "total_realized_profit", label: "Realized profit (paise, ignores open positions)" },
];

function toDatetimeLocal(iso: string): string {
  return iso.slice(0, 16);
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
  index,
  badges,
  disabled,
  canRemove,
  onChange,
  onRemove,
}: {
  band: PrizeBand;
  index: number;
  badges: BadgeOption[];
  disabled?: boolean;
  canRemove: boolean;
  onChange: (b: PrizeBand) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
      <div className="space-y-1">
        <Label>Rank from</Label>
        <Input
          type="number"
          min={1}
          max={MAX_CONTEST_RANK}
          className="w-20"
          disabled={disabled}
          value={band.rankFrom}
          onChange={(e) => onChange({ ...band, rankFrom: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label>Rank to</Label>
        <Input
          type="number"
          min={1}
          max={MAX_CONTEST_RANK}
          className="w-20"
          disabled={disabled}
          value={band.rankTo}
          onChange={(e) => onChange({ ...band, rankTo: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label>VM amount</Label>
        <Input
          type="number"
          max={MAX_COMPETITION_PRIZE_VM}
          disabled={disabled}
          value={band.vmAmount}
          onChange={(e) => onChange({ ...band, vmAmount: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label>XP amount</Label>
        <Input
          type="number"
          max={MAX_COMPETITION_PRIZE_XP}
          disabled={disabled}
          value={band.xpAmount ?? 0}
          onChange={(e) => onChange({ ...band, xpAmount: Number(e.target.value) })}
        />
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
      {canRemove && !disabled && (
        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
          Remove band {index + 1}
        </Button>
      )}
    </div>
  );
}

// contest-images: upload/preview/replace/remove for the app's contest-card
// image. Only shown once a contest has been saved at least once (the
// upload needs a real id, same reasoning worlds' art/background sections
// only ever appear on WorldForm, never on the create-new form) - a brand
// new, unsaved draft has nowhere to upload to yet. Previewed at a 16:9
// landscape ratio (the actual shape a contest card is shown in), unlike
// worlds' background section which previews in a tall phone frame. The
// real checks (byte-sniffed still-image-only format, 2MB cap, non-blocking
// 800x800 warning) live in uploadContestImage (src/server/competitions/
// service.ts) - this is UI-only.
function ImageSection({
  imageUrl,
  disabled,
  onUpload,
  onRemove,
  isPending,
}: {
  imageUrl: string | null;
  disabled: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
  isPending: boolean;
}) {
  return (
    <div className={cn(GLASS_PANEL, "space-y-3 p-4")}>
      <h3 className="flex items-center gap-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        <GlassIconChip icon={Images} className="h-6 w-6 rounded-md" />
        Contest card image
      </h3>
      <div className="flex items-start gap-4">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL, not a static asset
          <img
            src={imageUrl}
            alt=""
            className="aspect-video w-48 rounded-lg border border-border object-cover shadow-sm"
          />
        ) : (
          <div className="flex aspect-video w-48 items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 text-center text-xs text-muted-foreground">
            No image yet
          </div>
        )}
        {!disabled && (
          <div className="flex-1 space-y-2">
            <div className="space-y-1">
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUpload(file);
                  e.target.value = "";
                }}
              />
              <p className="text-xs text-muted-foreground">
                PNG, JPG or WebP, still images only (no GIF, no SVG, no animated WebP/PNG), up to 2MB.
                Any size is accepted - below 800x800 shows a blurriness warning after upload, but still
                saves. A new contest can&apos;t be published without this image.
              </p>
            </div>
            {imageUrl && (
              <Button type="button" variant="outline" size="sm" onClick={onRemove} disabled={isPending}>
                Remove image
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ContestForm({
  contest,
  instruments,
  badges,
  vmIssuanceMultiplier,
  onSaved,
  onDirtyChange,
}: {
  contest: ContestRow | null;
  instruments: InstrumentOption[];
  badges: BadgeOption[];
  vmIssuanceMultiplier: number;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState<LocalizedText>(contest?.name ?? BLANK_TEXT);
  const [instrumentId, setInstrumentId] = useState(contest?.instrumentId ?? instruments[0]?.id ?? "");
  const [windowStart, setWindowStart] = useState(contest ? toDatetimeLocal(contest.windowStart) : "");
  const [windowEnd, setWindowEnd] = useState(contest ? toDatetimeLocal(contest.windowEnd) : "");
  const [criterion, setCriterion] = useState<Criterion>(contest?.criterion ?? "total_realized_profit");
  const [entryWindowPct, setEntryWindowPct] = useState(contest?.entryWindowPct ?? 50);
  const [minQualifyingTrades, setMinQualifyingTrades] = useState(contest?.minQualifyingTrades ?? 3);
  const [minInvestedVm, setMinInvestedVm] = useState(contest?.minInvestedVm ?? 500);
  const [prizes, setPrizes] = useState<PrizeBand[]>(contest?.prizes ?? DEFAULT_PRIZES);
  const [rules, setRules] = useState<LocalizedText>(contest?.rules ?? BLANK_TEXT);

  // Same reasoning as the sandbox editor (arena-update Phase 2 item 11):
  // once a published contest's window has actually started, real entries/
  // orders already depend on every one of these fields - instrument,
  // window, criterion, qualification settings and prizes all lock. Name
  // and rules text (pure display copy) stay editable forever.
  const structuralFieldsLocked = contest !== null && contest.status === "published" && new Date(contest.windowStart) <= new Date();

  // Force-settle is only offered once the window has genuinely ended and
  // the contest isn't settled yet - matches forceSettleContest's own
  // server-side gates (VALIDATION_FAILED otherwise), so staff are never
  // shown a control that would just bounce.
  const canForceSettle =
    contest !== null && contest.status === "published" && contest.settledAt === null && new Date(contest.windowEnd) < new Date();

  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [forceSettleOpen, setForceSettleOpen] = useState(false);
  const [forceSettlePriceRupees, setForceSettlePriceRupees] = useState(0);

  const isFirstRender = useRef(true);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setDirty(true);
  }, [name, instrumentId, windowStart, windowEnd, criterion, entryWindowPct, minQualifyingTrades, minInvestedVm, prizes, rules]);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const [confirmOpen, setConfirmOpen] = useState(false);

  function instrumentLabel(id: string): string {
    const i = instruments.find((x) => x.id === id);
    return i ? `${i.symbol} - ${i.name}` : id;
  }

  const changedFields: ChangedFieldInput[] = contest
    ? [
        { label: "Instrument", oldValue: instrumentLabel(contest.instrumentId), newValue: instrumentLabel(instrumentId) },
        { label: "Window start", oldValue: toDatetimeLocal(contest.windowStart), newValue: windowStart },
        { label: "Window end", oldValue: toDatetimeLocal(contest.windowEnd), newValue: windowEnd },
        { label: "Criterion", oldValue: contest.criterion, newValue: criterion },
        { label: "Entry window %", oldValue: contest.entryWindowPct, newValue: entryWindowPct },
        { label: "Min qualifying trades", oldValue: contest.minQualifyingTrades, newValue: minQualifyingTrades },
        { label: "Min invested VM", oldValue: contest.minInvestedVm, newValue: minInvestedVm, kind: "vmoney" },
        { label: "Prize bands (count)", oldValue: contest.prizes.length, newValue: prizes.length },
        { label: "Name (en)", oldValue: contest.name.en, newValue: name.en },
        { label: "Rules (en)", oldValue: contest.rules.en, newValue: rules.en },
      ]
    : [];

  function doSave() {
    startTransition(async () => {
      const input = {
        name,
        instrumentId,
        windowStart,
        windowEnd,
        criterion,
        entryWindowPct,
        minQualifyingTrades,
        minInvestedVm,
        prizes,
        rules,
      };
      const result = contest
        ? await updateContestDraftAction(contest.id, input)
        : await createContestDraftAction(input);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(contest ? "Contest updated" : "Contest created");
      setDirty(false);
      onSaved();
    });
  }

  function save() {
    if (contest) {
      setConfirmOpen(true);
      return;
    }
    doSave();
  }

  function publish() {
    if (!contest) return;
    setPublishConfirmOpen(true);
  }

  function doPublish() {
    if (!contest) return;
    startTransition(async () => {
      const result = await publishContestAction(contest.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Contest published");
    });
  }

  function doForceSettle() {
    if (!contest) return;
    startTransition(async () => {
      const result = await forceSettleContestAction(contest.id, {
        settlementClosingPricePaise: Math.round(forceSettlePriceRupees * 100),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Contest force-settled");
      setForceSettleOpen(false);
    });
  }

  // Deliberately does NOT call onSaved() (which resets the editor's
  // selection back to "new") - revalidatePath inside the action already
  // refreshes this contest's own imageUrl from the server, and the preview
  // below reads `contest.imageUrl` straight from props (never copied into
  // local state), so it updates in place without losing the staff's
  // current selection.
  function uploadImage(file: File) {
    if (!contest) return;
    startTransition(async () => {
      const formData = new FormData();
      formData.append("id", contest.id);
      formData.append("file", file);
      const result = await uploadContestImageAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.warning) {
        toast.warning(result.warning);
      } else {
        toast.success("Image uploaded");
      }
    });
  }

  function removeImage() {
    if (!contest) return;
    startTransition(async () => {
      const result = await removeContestImageAction({ id: contest.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Image removed");
    });
  }

  // Owner decision (Phase 2 publish dialog): show the maximum possible
  // total payout for BOTH VM and XP before committing - VM at the current
  // issuance multiplier (same as the sandbox model's publish dialog); XP is
  // never multiplied (the multiplier is VM-only).
  const maxPayoutVm = prizes.reduce((sum, b) => sum + b.vmAmount * (b.rankTo - b.rankFrom + 1), 0);
  const maxPayoutVmAfterMultiplier = Math.round(maxPayoutVm * vmIssuanceMultiplier);
  const maxPayoutXp = prizes.reduce((sum, b) => sum + (b.xpAmount ?? 0) * (b.rankTo - b.rankFrom + 1), 0);
  const attachedBadgeNames = prizes
    .map((b) => (b.badgeId ? badges.find((x) => x.id === b.badgeId)?.name.en ?? b.badgeId : null))
    .filter((n): n is string => n !== null);

  const selectedCriterion = CRITERION_OPTIONS.find((c) => c.value === criterion);

  return (
    <div className={cn(GLASS_PANEL_SUBTLE, "space-y-4 p-4")}>
      <TextInputs label="Name" value={name} onChange={setName} />

      {structuralFieldsLocked && (
        <p className="rounded-md border border-admin-warning/40 bg-admin-warning-bg px-3 py-2 text-xs font-medium text-admin-warning-text">
          This contest&apos;s window has started - instrument, window, criterion, qualification settings and
          prizes are locked (real entries/orders already depend on them). Name and rules text stay editable.
        </p>
      )}

      {/* contest-images: only once a contest has actually been saved (an
          upload needs a real id) - never shown on the "new contest" form.
          Independent of structuralFieldsLocked above: the image can be
          added or replaced at any contest status, including while running
          or ended, without unlocking any other field. */}
      {contest && (
        <ImageSection
          imageUrl={contest.imageUrl}
          disabled={false}
          onUpload={uploadImage}
          onRemove={removeImage}
          isPending={isPending}
        />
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

      <div className="space-y-1">
        <Label>Ranking criterion</Label>
        <Select value={criterion} onValueChange={(v) => setCriterion(v as Criterion)} disabled={structuralFieldsLocked}>
          <SelectTrigger className="w-full sm:w-96">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CRITERION_OPTIONS.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {selectedCriterion?.caveat && (
          <p className="rounded-md border border-admin-warning/40 bg-admin-warning-bg px-3 py-2 text-xs font-medium text-admin-warning-text">
            {selectedCriterion.caveat}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>Entry window (% of contest length)</Label>
          <Input
            type="number"
            min={1}
            max={100}
            disabled={structuralFieldsLocked}
            value={entryWindowPct}
            onChange={(e) => setEntryWindowPct(Number(e.target.value))}
          />
        </div>
        <div className="space-y-1">
          <Label>Min qualifying trades</Label>
          <Input
            type="number"
            min={1}
            disabled={structuralFieldsLocked}
            value={minQualifyingTrades}
            onChange={(e) => setMinQualifyingTrades(Number(e.target.value))}
          />
        </div>
        <div className="space-y-1">
          <Label>Min invested V Money</Label>
          <Input
            type="number"
            min={0}
            disabled={structuralFieldsLocked}
            value={minInvestedVm}
            onChange={(e) => setMinInvestedVm(Number(e.target.value))}
          />
          <p className="text-xs text-muted-foreground">
            An entry needs both the min trade count AND this much invested before it ranks - curbs a
            one-share, lucky-trade ROI game.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Prize bands (ranks 1-{MAX_CONTEST_RANK})</Label>
        {prizes.map((band, i) => (
          <PrizeBandRow
            key={i}
            band={band}
            index={i}
            badges={badges}
            disabled={structuralFieldsLocked}
            canRemove={prizes.length > 1}
            onChange={(b) => setPrizes(prizes.map((p, j) => (j === i ? b : p)))}
            onRemove={() => setPrizes(prizes.filter((_, j) => j !== i))}
          />
        ))}
        {!structuralFieldsLocked && prizes.length < MAX_CONTEST_RANK && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const lastRankTo = prizes.reduce((max, p) => Math.max(max, p.rankTo), 0);
              setPrizes([
                ...prizes,
                { rankFrom: lastRankTo + 1, rankTo: Math.min(lastRankTo + 1, MAX_CONTEST_RANK), vmAmount: 0, xpAmount: 0, badgeId: null },
              ]);
            }}
          >
            + Add band
          </Button>
        )}
      </div>

      <RulesTextareas value={rules} onChange={setRules} />

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={save} disabled={isPending}>
          {contest ? "Save" : "Create draft"}
        </Button>
        {contest?.status === "draft" && (
          <Button type="button" variant="outline" onClick={publish} disabled={isPending}>
            Publish
          </Button>
        )}
      </div>

      {canForceSettle && (
        <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
          <Label>Force-settle with manual closing price</Label>
          <p className="text-xs text-muted-foreground">
            Use when the automated nightly sweep can&apos;t find a usable daily closing price for this
            instrument, or settlement needs to happen sooner than the sweep would run. Enter the exact
            price to settle against, then confirm below - this pays out prizes immediately and cannot be
            undone.
          </p>
          {contest?.unsettledReason && (
            <p className="rounded-md border border-admin-warning/40 bg-admin-warning-bg px-3 py-2 text-xs font-medium text-admin-warning-text">
              Why it&apos;s still unsettled: {UNSETTLED_REASON_COPY[contest.unsettledReason]}
            </p>
          )}
          <div className="flex items-end gap-3">
            <div className="space-y-1">
              <Label>Closing price (₹)</Label>
              <Input
                type="number"
                min={0.01}
                step={0.01}
                className="w-40"
                value={forceSettlePriceRupees}
                onChange={(e) => setForceSettlePriceRupees(Number(e.target.value))}
              />
            </div>
            <Button
              type="button"
              variant="destructive"
              disabled={isPending || forceSettlePriceRupees <= 0}
              onClick={() => setForceSettleOpen(true)}
            >
              Force-settle
            </Button>
          </div>
        </div>
      )}

      {contest?.settledAt && (
        <p className="text-xs text-muted-foreground">
          Settled {new Date(contest.settledAt).toLocaleString("en-IN")}
          {contest.settlementClosingPricePaise !== null &&
            ` at a closing price of ₹${(contest.settlementClosingPricePaise / 100).toLocaleString("en-IN")}.`}
        </p>
      )}

      {contest && (
        <ConfirmChangesDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Save changes to "${contest.name.en || contest.id}"?`}
          fields={diffChangedFields(changedFields)}
          pending={isPending}
          onConfirm={() => {
            setConfirmOpen(false);
            doSave();
          }}
        />
      )}

      {contest && (
        <ConfirmChangesDialog
          open={publishConfirmOpen}
          onOpenChange={setPublishConfirmOpen}
          title={`Publish "${contest.name.en || contest.id}"?`}
          description="Once published, learners can join and trade on this instrument via their own real Trade tab - instrument, window, criterion, qualification settings and prizes lock the moment the window starts."
          fields={diffChangedFields([
            {
              label: "Maximum total VM payout (every band fully qualifies, at the current VM multiplier)",
              oldValue: "—",
              newValue: maxPayoutVmAfterMultiplier,
              kind: "vmoney",
            },
            {
              label: "Maximum total XP payout (every band fully qualifies, never multiplied)",
              oldValue: "—",
              newValue: `${maxPayoutXp.toLocaleString("en-IN")} XP`,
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

      {contest && (
        <ConfirmChangesDialog
          open={forceSettleOpen}
          onOpenChange={setForceSettleOpen}
          title={`Force-settle "${contest.name.en || contest.id}" at ₹${forceSettlePriceRupees.toLocaleString("en-IN")}?`}
          description={
            "This settles the contest right now using the price above instead of waiting for the automated " +
            "nightly sweep, pays out every qualifying entry's VM/XP/badge prize immediately, and cannot be undone."
          }
          fields={diffChangedFields([
            { label: "Closing price (₹)", oldValue: "—", newValue: forceSettlePriceRupees },
          ])}
          confirmLabel="Force-settle"
          pending={isPending}
          onConfirm={() => {
            setForceSettleOpen(false);
            doForceSettle();
          }}
        />
      )}
    </div>
  );
}

export function ContestsEditor({
  contests,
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
  vmIssuanceMultiplier,
}: {
  contests: ContestRow[];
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
  vmIssuanceMultiplier: number;
}) {
  const [selectedId, setSelectedId] = useState<string | "new">(contests[0]?.id ?? "new");
  const selected = contests.find((c) => c.id === selectedId) ?? null;
  const [isDirty, setIsDirty] = useState(false);

  function trySelect(id: string) {
    if (isDirty && typeof window !== "undefined" && !window.confirm("Discard unsaved changes to this contest?")) {
      return;
    }
    setIsDirty(false);
    setSelectedId(id);
  }

  return (
    <div className="space-y-3">
      <div className={cn(GLASS_PANEL, "space-y-4 p-4")}>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Trade-tab Contests</h2>
          <p className="text-xs text-muted-foreground">
            Admin-run contests ranked on learners&apos; own real Trade-tab orders - never an isolated sandbox
            balance. Multiple contests can run at once. Entries are only accepted in the first part of the
            window and need both a minimum trade count AND minimum invested V Money to qualify for ranking/prizes.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Select a contest below to edit it.</p>
          <Button type="button" size="sm" onClick={() => trySelect("new")}>
            + New contest
          </Button>
        </div>

        <ContestsTable
          rows={contests.map((c) => ({
            id: c.id,
            name: c.name,
            windowStart: c.windowStart,
            windowEnd: c.windowEnd,
            criterion: c.criterion,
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

        <ContestForm
          key={selectedId}
          contest={selected}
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
    </div>
  );
}
