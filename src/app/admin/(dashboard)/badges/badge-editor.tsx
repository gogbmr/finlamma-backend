"use client";

import { Award } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  type ChangedFieldInput,
  ConfirmChangesDialog,
  diffChangedFields,
} from "@/components/admin/confirm-changes-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { StatusBadge } from "@/components/admin/status-badge";
import { GLASS_PANEL } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { LocalizedText } from "@/server/shared/schemas";
import {
  createBadgeDraftAction,
  previewBadgeAwardAction,
  publishBadgeAction,
  unpublishBadgeAction,
  updateBadgeDraftAction,
  uploadBadgeIconAction,
} from "./actions";
import { BadgesTable } from "./badges-table";

// Mirrors src/server/badges/schemas.ts's BadgeMetricEnum/BadgeWindowEnum -
// kept as plain arrays here (same convention as CATEGORIES/CRITERIA_TYPES
// below) rather than importing the server-side Zod enums into a client
// component.
const METRICS = [
  "lessons_completed",
  "worlds_cleared",
  "streak_days_longest",
  "streak_days_current",
  "quiz_accuracy_pct",
  "quizzes_taken",
  "xp_total",
  "cheers_received",
  "cheers_sent",
  "trades_filled",
  "pulse_checks_completed",
  "contest_top_n_finishes",
  "active_days",
  "time_in_app_minutes",
] as const;
type Metric = (typeof METRICS)[number];

const WINDOWS = ["all_time", "day", "week", "month", "last_n_days"] as const;
type Window = (typeof WINDOWS)[number];

// A streak length is a snapshot, not a count of events in a range - see
// evaluators.ts's own comment. Enforced again here so the window dropdown
// doesn't even offer a nonsensical choice.
const ALL_TIME_ONLY_METRICS = new Set<Metric>(["streak_days_longest", "streak_days_current"]);
const WINDOWS_FOR = (metric: Metric): readonly Window[] => (ALL_TIME_ONLY_METRICS.has(metric) ? ["all_time"] : WINDOWS);

const WINDOW_LABELS: Record<Window, string> = {
  all_time: "All time",
  day: "Today (IST)",
  week: "This week (Mon-Sun IST)",
  month: "This month (IST calendar month)",
  last_n_days: "Last N days",
};

// The display category (PR-17's filter chips) each metric most naturally
// belongs to - used only for the non-blocking "category/metric mismatch"
// warning below, never to restrict what staff can actually pick. A metric
// left out of every list (cheers_*, time_in_app_minutes) never triggers the
// warning regardless of category - it genuinely doesn't belong to one.
const METRIC_CATEGORY_HINTS: Partial<Record<Metric, Array<BadgeRow["category"]>>> = {
  lessons_completed: ["learning"],
  worlds_cleared: ["learning"],
  quiz_accuracy_pct: ["learning"],
  quizzes_taken: ["learning"],
  xp_total: ["learning"],
  active_days: ["learning", "streak"],
  streak_days_longest: ["streak"],
  streak_days_current: ["streak"],
  trades_filled: ["trading"],
  contest_top_n_finishes: ["trading"],
  pulse_checks_completed: ["news"],
};

type Condition = {
  metric: Metric;
  window: Window;
  windowDays?: number;
  comparison: ">=";
  value: number;
  params?: { n?: number };
};

type Criteria = { kind: "conditions"; conditions: Condition[] } | { kind: "external" };

type BadgeRow = {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  category: "learning" | "streak" | "trading" | "news";
  criteria: Criteria;
  vmReward: number;
  iconKey: string | null;
  iconUrl: string | null;
  seriesKey: string | null;
  tierOrder: number | null;
  status: "draft" | "published";
};

const LANGUAGES = ["en", "hi", "hx"] as const;
const EMPTY_LOCALIZED: LocalizedText = { en: "", hi: "", hx: "" };
const CATEGORIES = ["learning", "streak", "trading", "news"] as const;

function newCondition(): Condition {
  return { metric: "lessons_completed", window: "all_time", comparison: ">=", value: 1 };
}

function usesTimeInApp(conditions: Condition[]): boolean {
  return conditions.some((c) => c.metric === "time_in_app_minutes");
}

function LocalizedFields({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: LocalizedText;
  onChange: (value: LocalizedText) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">{label}</p>
      {LANGUAGES.map((lang) => (
        <div key={lang} className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground uppercase">{lang}</label>
          <Textarea value={value[lang]} disabled={disabled} onChange={(e) => onChange({ ...value, [lang]: e.target.value })} />
        </div>
      ))}
    </div>
  );
}

export function BadgeEditor({
  badges,
  canCreate,
  canEdit,
  total,
  page,
  pageCount,
  pageSize,
  q,
  sort,
  dir,
  status,
}: {
  badges: BadgeRow[];
  canCreate: boolean;
  canEdit: boolean;
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
  status: "draft" | "published" | null;
}) {
  const [selectedId, setSelectedId] = useState<string | "new" | null>(badges[0]?.id ?? "new");
  // Few-line confirm() guard, same pattern as Worlds/Mentors - doesn't
  // cover Prev/Next/search/sort/status (plain <Link>s), deferred to Task 4.
  const [isDirty, setIsDirty] = useState(false);

  function trySelect(id: string | "new") {
    if (
      isDirty &&
      typeof window !== "undefined" &&
      !window.confirm("Discard unsaved changes to this badge?")
    ) {
      return;
    }
    setIsDirty(false);
    setSelectedId(id);
  }

  if (total === 0 && !canCreate) {
    return <EmptyState icon={Award} title="No badges yet" description="A staff member with badge.create can create the first one." />;
  }

  const effectiveId: string | "new" =
    selectedId === "new" || badges.some((b) => b.id === selectedId)
      ? (selectedId as string | "new")
      : badges[0]?.id ?? "new";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Select a badge below to edit it.</p>
        {canCreate && (
          <Button type="button" size="sm" onClick={() => trySelect("new")}>
            + New badge
          </Button>
        )}
      </div>

      <BadgesTable
        rows={badges.map((b) => ({ id: b.id, name: b.name, category: b.category, vmReward: b.vmReward, status: b.status }))}
        total={total}
        page={page}
        pageCount={pageCount}
        pageSize={pageSize}
        q={q}
        sort={sort}
        dir={dir}
        status={status}
        selectedId={effectiveId}
        onSelect={trySelect}
      />

      {effectiveId === "new" && canCreate ? (
        <BadgeForm canManage={canCreate} onDirtyChange={setIsDirty} />
      ) : (
        (() => {
          const badge = badges.find((b) => b.id === effectiveId);
          if (!badge) return null;
          return (
            <BadgeForm key={badge.id} badge={badge} canManage={canEdit} onDirtyChange={setIsDirty} />
          );
        })()
      )}
    </div>
  );
}

function ConditionRow({
  condition,
  editable,
  onChange,
  onRemove,
}: {
  condition: Condition;
  editable: boolean;
  onChange: (next: Condition) => void;
  onRemove: () => void;
}) {
  const allowedWindows = WINDOWS_FOR(condition.metric);

  function setMetric(metric: Metric) {
    const windows = WINDOWS_FOR(metric);
    onChange({
      ...condition,
      metric,
      window: windows.includes(condition.window) ? condition.window : windows[0]!,
      params: metric === "contest_top_n_finishes" ? { n: condition.params?.n ?? 10 } : undefined,
    });
  }

  return (
    <div className="grid grid-cols-1 gap-2 rounded-md border border-border/60 p-3 sm:grid-cols-5">
      <div className="space-y-1">
        <Label className="text-xs">Metric</Label>
        <Select value={condition.metric} onValueChange={(v) => setMetric(v as Metric)} disabled={!editable}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {METRICS.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Window</Label>
        <Select
          value={condition.window}
          onValueChange={(v) => onChange({ ...condition, window: v as Window })}
          disabled={!editable || allowedWindows.length === 1}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {allowedWindows.map((w) => (
              <SelectItem key={w} value={w}>
                {WINDOW_LABELS[w]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {condition.window === "last_n_days" && (
        <div className="space-y-1">
          <Label className="text-xs">Days</Label>
          <Input
            type="number"
            min={1}
            value={condition.windowDays ?? ""}
            disabled={!editable}
            onChange={(e) => onChange({ ...condition, windowDays: Number(e.target.value) || undefined })}
          />
        </div>
      )}
      {condition.metric === "contest_top_n_finishes" && (
        <div className="space-y-1">
          <Label className="text-xs">Top N (rank cutoff)</Label>
          <Input
            type="number"
            min={1}
            value={condition.params?.n ?? ""}
            disabled={!editable}
            onChange={(e) => onChange({ ...condition, params: { n: Number(e.target.value) || undefined } })}
          />
        </div>
      )}
      <div className="space-y-1">
        <Label className="text-xs">Value (&gt;=)</Label>
        <Input
          type="number"
          min={1}
          value={condition.value}
          disabled={!editable}
          onChange={(e) => onChange({ ...condition, value: Number(e.target.value) || 0 })}
        />
      </div>
      {editable && (
        <div className="flex items-end">
          <Button type="button" variant="outline" size="sm" onClick={onRemove}>
            Remove
          </Button>
        </div>
      )}
    </div>
  );
}

function BadgeForm({
  badge,
  canManage,
  onDirtyChange,
}: {
  badge?: BadgeRow;
  canManage: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<LocalizedText>(badge?.name ?? EMPTY_LOCALIZED);
  const [description, setDescription] = useState<LocalizedText>(badge?.description ?? EMPTY_LOCALIZED);
  const [category, setCategory] = useState<BadgeRow["category"]>(badge?.category ?? "learning");
  const [criteriaKind, setCriteriaKind] = useState<Criteria["kind"]>(badge?.criteria.kind ?? "conditions");
  const [conditions, setConditions] = useState<Condition[]>(
    badge?.criteria.kind === "conditions" ? badge.criteria.conditions : [newCondition()],
  );
  const [vmReward, setVmReward] = useState(String(badge?.vmReward ?? ""));
  const [iconKey, setIconKey] = useState(badge?.iconKey ?? "");
  const [seriesKey, setSeriesKey] = useState(badge?.seriesKey ?? "");
  const [tierOrder, setTierOrder] = useState(badge?.tierOrder != null ? String(badge.tierOrder) : "");
  const [preview, setPreview] = useState<{ wouldAwardUserCount: number; totalVm: number } | null>(null);

  // Two independent reasons vmReward must be 0 - see
  // src/server/badges/schemas.ts's vmRewardMustBeZero. Derived (not an
  // effect-driven setState) so staff see the "0" land immediately without
  // a cascading-render risk - `vmReward` itself is left untouched, so
  // removing the locking condition later restores whatever staff had typed.
  const vmRewardLocked = criteriaKind === "external" || usesTimeInApp(conditions);
  const effectiveVmReward = vmRewardLocked ? "0" : vmReward;

  // Advisory only, never blocks saving - a category whose display taxonomy
  // doesn't match any condition's natural metric category might just be an
  // intentional choice by staff.
  const categoryMismatch =
    criteriaKind === "conditions" &&
    conditions.length > 0 &&
    conditions.every((c) => {
      const hints = METRIC_CATEGORY_HINTS[c.metric];
      return hints && !hints.includes(category);
    });

  // One form serves both create and edit (unlike Worlds/Mentors' separate
  // New*Form) - the "pristine" baseline is the loaded badge's fields, or
  // this form's own empty defaults when creating. Moves forward after a
  // successful save, same reasoning as Worlds' WorldForm.
  const [savedSnapshot, setSavedSnapshot] = useState(
    badge
      ? {
          name: badge.name,
          description: badge.description,
          category: badge.category,
          criteriaKind: badge.criteria.kind,
          conditions: badge.criteria.kind === "conditions" ? badge.criteria.conditions : [],
          vmReward: String(badge.vmReward),
          iconKey: badge.iconKey ?? "",
          seriesKey: badge.seriesKey ?? "",
          tierOrder: badge.tierOrder != null ? String(badge.tierOrder) : "",
        }
      : {
          name: EMPTY_LOCALIZED,
          description: EMPTY_LOCALIZED,
          category: "learning" as BadgeRow["category"],
          criteriaKind: "conditions" as Criteria["kind"],
          conditions: [newCondition()],
          vmReward: "",
          iconKey: "",
          seriesKey: "",
          tierOrder: "",
        },
  );

  const dirty =
    LANGUAGES.some((l) => name[l] !== savedSnapshot.name[l]) ||
    LANGUAGES.some((l) => description[l] !== savedSnapshot.description[l]) ||
    category !== savedSnapshot.category ||
    criteriaKind !== savedSnapshot.criteriaKind ||
    JSON.stringify(conditions) !== JSON.stringify(savedSnapshot.conditions) ||
    vmReward !== savedSnapshot.vmReward ||
    iconKey !== savedSnapshot.iconKey ||
    seriesKey !== savedSnapshot.seriesKey ||
    tierOrder !== savedSnapshot.tierOrder;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const isDraft = !badge || badge.status === "draft";
  const editable = canManage && isDraft;

  const [confirmOpen, setConfirmOpen] = useState(false);

  function payload() {
    const criteria: Criteria =
      criteriaKind === "external" ? { kind: "external" } : { kind: "conditions", conditions };
    return {
      name,
      description,
      category,
      criteria,
      vmReward: Number(effectiveVmReward),
      iconKey: iconKey || null,
      seriesKey: seriesKey || null,
      tierOrder: tierOrder ? Number(tierOrder) : null,
    };
  }

  // Task 7: review-before-save only applies to editing an EXISTING badge -
  // creating a brand-new one has no "old" value worth confirming against
  // (every field starts blank), so that path saves directly, same as
  // before this task.
  const changedFields: ChangedFieldInput[] = [
    { label: "Category", oldValue: savedSnapshot.category, newValue: category },
    { label: "Icon key", oldValue: savedSnapshot.iconKey || null, newValue: iconKey || null },
    { label: "Series key", oldValue: savedSnapshot.seriesKey || null, newValue: seriesKey || null },
    { label: "Tier order", oldValue: savedSnapshot.tierOrder || null, newValue: tierOrder || null },
    { label: "Criteria kind", oldValue: savedSnapshot.criteriaKind, newValue: criteriaKind },
    {
      label: "Conditions",
      oldValue: JSON.stringify(savedSnapshot.conditions),
      newValue: JSON.stringify(conditions),
    },
    { label: "V Money reward", oldValue: Number(savedSnapshot.vmReward) || 0, newValue: Number(effectiveVmReward) || 0, kind: "vmoney" },
    { label: "Name (en)", oldValue: savedSnapshot.name.en, newValue: name.en },
    { label: "Name (hi)", oldValue: savedSnapshot.name.hi, newValue: name.hi },
    { label: "Name (hx)", oldValue: savedSnapshot.name.hx, newValue: name.hx },
    { label: "Description (en)", oldValue: savedSnapshot.description.en, newValue: description.en },
    { label: "Description (hi)", oldValue: savedSnapshot.description.hi, newValue: description.hi },
    { label: "Description (hx)", oldValue: savedSnapshot.description.hx, newValue: description.hx },
  ];

  function doSave() {
    startTransition(async () => {
      const result = badge
        ? await updateBadgeDraftAction({ id: badge.id, ...payload() })
        : await createBadgeDraftAction(payload());
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(badge ? "Draft saved" : "Badge created as a draft");
      setSavedSnapshot({ name, description, category, criteriaKind, conditions, vmReward, iconKey, seriesKey, tierOrder });
    });
  }

  function save() {
    if (badge) {
      setConfirmOpen(true);
      return;
    }
    doSave();
  }

  function preview_() {
    if (!badge) return;
    startTransition(async () => {
      const result = await previewBadgeAwardAction({ id: badge.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setPreview({ wouldAwardUserCount: result.wouldAwardUserCount, totalVm: result.totalVm });
    });
  }

  function publish() {
    if (!badge) return;
    startTransition(async () => {
      const result = await publishBadgeAction({ id: badge.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Published");
    });
  }

  function unpublish() {
    if (!badge) return;
    startTransition(async () => {
      const result = await unpublishBadgeAction({ id: badge.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Unpublished - back to draft");
    });
  }

  function uploadIcon(file: File) {
    if (!badge) return;
    startTransition(async () => {
      const formData = new FormData();
      formData.append("id", badge.id);
      formData.append("file", file);
      const result = await uploadBadgeIconAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Icon uploaded");
    });
  }

  const hasAtLeastOneCondition = criteriaKind === "external" || conditions.length > 0;

  return (
    <div className={cn(GLASS_PANEL, "space-y-4 p-4")}>
      {badge && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <StatusBadge status={badge.status}>{badge.status}</StatusBadge>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label>Category</Label>
          <Select value={category} onValueChange={(v) => setCategory(v as BadgeRow["category"])} disabled={!editable}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Icon key (optional)</Label>
          <Input value={iconKey} disabled={!editable} onChange={(e) => setIconKey(e.target.value)} placeholder="pehla-kadam" />
        </div>
        <div className="space-y-1">
          <Label>Series key (optional)</Label>
          <Input
            value={seriesKey}
            disabled={!editable}
            onChange={(e) => setSeriesKey(e.target.value)}
            placeholder="e.g. trading_streak - groups Bronze/Silver/Gold"
          />
        </div>
        {seriesKey && (
          <div className="space-y-1">
            <Label>Tier order (lower = earlier tier)</Label>
            <Input type="number" value={tierOrder} disabled={!editable} onChange={(e) => setTierOrder(e.target.value)} />
          </div>
        )}
        {badge && (
          <div className="col-span-2 space-y-1">
            <Label>Icon image (optional, app ask A10)</Label>
            {badge.iconUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- signed URL, not a static asset
              <img src={badge.iconUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
            )}
            {canManage && (
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadIcon(file);
                }}
              />
            )}
          </div>
        )}
        <div className="space-y-1">
          <Label>Criteria kind</Label>
          <Select value={criteriaKind} onValueChange={(v) => setCriteriaKind(v as Criteria["kind"])} disabled={!editable}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="conditions">Conditions (auto-evaluated)</SelectItem>
              <SelectItem value="external">External (awarded by other code - Arena crest, Competition prizes)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>V Money reward{vmRewardLocked && " (locked to 0)"}</Label>
          <Input
            type="number"
            value={effectiveVmReward}
            disabled={!editable || vmRewardLocked}
            onChange={(e) => setVmReward(e.target.value)}
          />
        </div>
      </div>

      {criteriaKind === "conditions" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>
              Conditions - ALL must pass to unlock this badge. Week resets every Monday (IST); month resets on the
              1st (IST). Only the CURRENT period counts, never a past one.
            </Label>
          </div>
          {conditions.map((c, i) => (
            <ConditionRow
              key={i}
              condition={c}
              editable={editable}
              onChange={(next) => setConditions(conditions.map((existing, idx) => (idx === i ? next : existing)))}
              onRemove={() => setConditions(conditions.filter((_, idx) => idx !== i))}
            />
          ))}
          {editable && (
            <Button type="button" variant="outline" size="sm" onClick={() => setConditions([...conditions, newCondition()])}>
              + Add condition
            </Button>
          )}
          {!hasAtLeastOneCondition && (
            <p className="text-xs text-destructive">A conditions badge needs at least one condition.</p>
          )}
        </div>
      )}

      {criteriaKind === "external" && (
        <p className="rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          This badge is never auto-evaluated &mdash; it&apos;s only awarded directly by other code (the Arena league
          crest, or a Competition&apos;s prize bands). V Money reward is locked to 0 here because the awarding code
          pays its own reward separately.
        </p>
      )}

      {categoryMismatch && (
        <p className="rounded-md border border-admin-warning/40 bg-admin-warning-bg px-3 py-2 text-xs font-medium text-admin-warning-text">
          Heads up: &ldquo;{category}&rdquo; doesn&apos;t match the usual category for this badge&apos;s metric(s)
          &mdash; double-check that&apos;s intentional.
        </p>
      )}

      <LocalizedFields label="Name" value={name} onChange={setName} disabled={!editable} />
      <LocalizedFields label="Description" value={description} onChange={setDescription} disabled={!editable} />

      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <Button type="button" onClick={save} disabled={isPending || !effectiveVmReward || !hasAtLeastOneCondition}>
            {badge ? "Save draft" : "Create draft"}
          </Button>
        )}
        {canManage && badge && isDraft && criteriaKind === "conditions" && (
          <Button type="button" variant="outline" onClick={preview_} disabled={isPending}>
            Preview impact
          </Button>
        )}
        {canManage && badge && isDraft && (
          <Button type="button" variant="outline" onClick={publish} disabled={isPending}>
            Publish
          </Button>
        )}
        {canManage && badge && !isDraft && (
          <Button type="button" variant="outline" onClick={unpublish} disabled={isPending}>
            Unpublish
          </Button>
        )}
      </div>

      {preview && (
        <p className="rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-sm">
          Publishing this badge today would award <strong>{preview.wouldAwardUserCount}</strong> user(s), totaling{" "}
          <strong>{preview.totalVm} VM</strong>.
        </p>
      )}

      {badge && (
        <ConfirmChangesDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Save changes to "${badge.name.en || badge.id}"?`}
          fields={diffChangedFields(changedFields)}
          pending={isPending}
          onConfirm={() => {
            setConfirmOpen(false);
            doSave();
          }}
        />
      )}
    </div>
  );
}
