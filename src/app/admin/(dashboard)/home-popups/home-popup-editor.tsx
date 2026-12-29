"use client";

import { PartyPopper } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/admin/empty-state";
import { glassPanel } from "@/components/admin/glass";
import { StatusBadge } from "@/components/admin/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { HomePopupLimits } from "@/server/home-popups/schemas";
import type { getHomePopupRuleEditorData } from "@/server/home-popups/service";
import type { LocalizedText } from "@/server/shared/schemas";
import {
  createHomePopupRuleDraftAction,
  deleteHomePopupRuleDraftAction,
  previewHomePopupRuleAudienceAction,
  publishHomePopupRuleAction,
  turnOffHomePopupRuleAction,
  updateHomePopupLimitsAction,
  updateHomePopupRuleDraftAction,
  uploadHomePopupRulePictureAction,
} from "./actions";

type RuleRow = Awaited<ReturnType<typeof getHomePopupRuleEditorData>>[number];

// Mirrors src/server/home-popups/schemas.ts's enums - plain arrays, same
// "don't import the server-side Zod enum into a client component"
// convention badge-editor.tsx follows.
const METRICS = [
  "streak_days_current",
  "return_after_break_days",
  "lessons_completed",
  "chapters_cleared",
  "worlds_cleared",
  "perfect_quizzes",
  "news_stories_read",
  "pulse_checks_done",
  "perfect_pulse_checks",
  "vmoney_earned_total",
  "xp_total",
  "badge_earned_count",
  "contest_joined",
  "contest_top_n_finish",
  "trades_filled",
  "sip_plans_created",
  "booked_profit_total",
  "booked_profit_one_sale",
  "daily_goal_completed",
  "daily_goal_percent",
] as const;
type Metric = (typeof METRICS)[number];

const REPEATABLE_METRICS = new Set<Metric>(["return_after_break_days", "daily_goal_completed", "daily_goal_percent"]);
const AMOUNT_METRICS = new Set<Metric>(["vmoney_earned_total", "booked_profit_total", "booked_profit_one_sale"]);
const PROFIT_METRICS = new Set<Metric>(["booked_profit_total", "booked_profit_one_sale"]);

const SCREENS = [
  "home",
  "lessons",
  "world_map",
  "quiz",
  "trade",
  "portfolio",
  "badges",
  "arena_contests",
  "pulse_check",
  "news_feed",
  "settings",
  "none",
] as const;

const EMPTY_TEXT: LocalizedText = { en: "", hi: "", hx: "" };

type FormState = {
  metric: Metric;
  value: string;
  metricParam: string;
  repeatable: boolean;
  minDaysBetweenRepeats: string;
  position: "top" | "bottom";
  title: LocalizedText;
  text: LocalizedText;
  buttonLabel: LocalizedText;
  buttonDestination: (typeof SCREENS)[number] | "";
  priority: string;
  startDate: string;
  endDate: string;
};

function ruleToForm(rule?: RuleRow): FormState {
  return {
    metric: (rule?.metric as Metric) ?? "lessons_completed",
    value: rule ? String(rule.value) : "1",
    metricParam: rule?.metricParam != null ? String(rule.metricParam) : "",
    repeatable: rule?.repeatable ?? false,
    minDaysBetweenRepeats: rule?.minDaysBetweenRepeats != null ? String(rule.minDaysBetweenRepeats) : "",
    position: rule?.position ?? "bottom",
    title: rule?.title ?? EMPTY_TEXT,
    text: rule?.text ?? EMPTY_TEXT,
    buttonLabel: rule?.buttonLabel ?? EMPTY_TEXT,
    buttonDestination: (rule?.buttonDestination as (typeof SCREENS)[number] | null) ?? "",
    priority: rule ? String(rule.priority) : "0",
    startDate: rule?.startDate ? new Date(rule.startDate).toISOString().slice(0, 10) : "",
    endDate: rule?.endDate ? new Date(rule.endDate).toISOString().slice(0, 10) : "",
  };
}

function LocalizedInputs({
  label,
  value,
  onChange,
  multiline,
}: {
  label: string;
  value: LocalizedText;
  onChange: (next: LocalizedText) => void;
  multiline?: boolean;
}) {
  const Field = multiline ? Textarea : Input;
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {(["en", "hi", "hx"] as const).map((lang) => (
          <div key={lang} className="space-y-1">
            <span className="text-xs uppercase text-muted-foreground">{lang}</span>
            <Field
              value={value[lang]}
              onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
              placeholder={`{{count}} / {{amount}} placeholders allowed`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// A simple phone-shaped preview of how the popup reads in each language -
// not pixel-accurate to the app, just enough for staff to sanity-check
// tone/length before publishing.
function PhonePreview({ form }: { form: FormState }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {(["en", "hi", "hx"] as const).map((lang) => (
        <div key={lang} className="rounded-2xl border border-border bg-background p-3 shadow-sm">
          <p className="mb-2 text-center text-[10px] uppercase tracking-wide text-muted-foreground">{lang}</p>
          <div className={form.position === "top" ? "" : "flex h-48 flex-col justify-end"}>
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-sm font-semibold">{form.title[lang] || "(title)"}</p>
              <p className="mt-1 text-xs text-muted-foreground">{form.text[lang] || "(text)"}</p>
              {form.buttonLabel[lang] && (
                <div className="mt-2 rounded-md bg-primary px-2 py-1 text-center text-xs text-primary-foreground">
                  {form.buttonLabel[lang]}
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function RuleForm({
  rule,
  canManage,
}: {
  rule?: RuleRow;
  canManage: boolean;
}) {
  const [form, setForm] = useState<FormState>(() => ruleToForm(rule));
  const [isPending, startTransition] = useTransition();
  const [preview, setPreview] = useState<number | null>(null);

  function patch(next: Partial<FormState>) {
    setForm((f) => ({ ...f, ...next }));
  }

  function toPayload() {
    return {
      metric: form.metric,
      value: Number(form.value),
      metricParam: form.metricParam ? Number(form.metricParam) : null,
      repeatable: form.repeatable,
      minDaysBetweenRepeats: form.minDaysBetweenRepeats ? Number(form.minDaysBetweenRepeats) : null,
      position: form.position,
      title: form.title,
      text: form.text,
      buttonLabel: form.buttonLabel.en || form.buttonLabel.hi || form.buttonLabel.hx ? form.buttonLabel : null,
      pictureKey: rule?.pictureKey ?? null,
      buttonDestination: form.buttonDestination || null,
      priority: Number(form.priority),
      startDate: form.startDate || null,
      endDate: form.endDate || null,
    };
  }

  function handleSave() {
    startTransition(async () => {
      const result = rule
        ? await updateHomePopupRuleDraftAction({ ...toPayload(), id: rule.id })
        : await createHomePopupRuleDraftAction(toPayload());
      if (!result.ok) toast.error(result.error);
      else toast.success("Saved as draft");
    });
  }

  function handlePublish() {
    if (!rule) return;
    startTransition(async () => {
      const result = await publishHomePopupRuleAction({ id: rule.id });
      if (!result.ok) toast.error(result.error);
      else toast.success(`Published - ${result.skippedCount} user(s) who already qualified were skipped`);
    });
  }

  function handleTurnOff() {
    if (!rule) return;
    startTransition(async () => {
      const result = await turnOffHomePopupRuleAction({ id: rule.id });
      if (!result.ok) toast.error(result.error);
      else toast.success("Turned off");
    });
  }

  function handleDelete() {
    if (!rule) return;
    if (typeof window !== "undefined" && !window.confirm("Delete this draft rule?")) return;
    startTransition(async () => {
      const result = await deleteHomePopupRuleDraftAction({ id: rule.id });
      if (!result.ok) toast.error(result.error);
      else toast.success("Draft deleted");
    });
  }

  function handlePreviewAudience() {
    if (!rule) return;
    startTransition(async () => {
      const result = await previewHomePopupRuleAudienceAction({ id: rule.id });
      if (!result.ok) toast.error(result.error);
      else setPreview(result.wouldSeeCount);
    });
  }

  function handleUpload(file: File) {
    if (!rule) return;
    const formData = new FormData();
    formData.set("id", rule.id);
    formData.set("file", file);
    startTransition(async () => {
      const result = await uploadHomePopupRulePictureAction(formData);
      if (!result.ok) toast.error(result.error);
      else toast.success("Picture uploaded");
    });
  }

  const disabled = !canManage || isPending || (rule != null && rule.status !== "draft");

  return (
    <div className={glassPanel("space-y-5 p-5")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Metric</Label>
          <Select value={form.metric} onValueChange={(v) => patch({ metric: v as Metric, repeatable: REPEATABLE_METRICS.has(v as Metric) ? form.repeatable : false })} disabled={disabled}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {METRICS.map((m) => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>{form.metric === "contest_top_n_finish" ? "How many times (value)" : "Value (threshold)"}</Label>
          <Input type="number" value={form.value} onChange={(e) => patch({ value: e.target.value })} disabled={disabled} />
        </div>
        {form.metric === "contest_top_n_finish" && (
          <div className="space-y-1.5">
            <Label>Rank N (metricParam) - &quot;top N&quot;</Label>
            <Input type="number" value={form.metricParam} onChange={(e) => patch({ metricParam: e.target.value })} disabled={disabled} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label>Position</Label>
          <Select value={form.position} onValueChange={(v) => patch({ position: v as "top" | "bottom" })} disabled={disabled}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="bottom">Bottom</SelectItem>
              <SelectItem value="top">Top</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Priority (higher shows first)</Label>
          <Input type="number" value={form.priority} onChange={(e) => patch({ priority: e.target.value })} disabled={disabled} />
        </div>
        <div className="space-y-1.5">
          <Label>Button destination</Label>
          <Select
            value={form.buttonDestination || "none"}
            onValueChange={(v) => patch({ buttonDestination: v === "none" ? "" : (v as (typeof SCREENS)[number]) })}
            disabled={disabled || PROFIT_METRICS.has(form.metric)}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(PROFIT_METRICS.has(form.metric) ? (["portfolio", "none"] as const) : SCREENS).map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {PROFIT_METRICS.has(form.metric) && (
            <p className="text-xs text-muted-foreground">Profit popups can only point at the portfolio (or nowhere).</p>
          )}
        </div>
        {REPEATABLE_METRICS.has(form.metric) && (
          <>
            <div className="flex items-center gap-2 pt-6">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={form.repeatable}
                onChange={(e) => patch({ repeatable: e.target.checked })}
                disabled={disabled}
              />
              <Label>Repeatable</Label>
            </div>
            {form.repeatable && (
              <div className="space-y-1.5">
                <Label>Minimum days between repeats</Label>
                <Input
                  type="number"
                  value={form.minDaysBetweenRepeats}
                  onChange={(e) => patch({ minDaysBetweenRepeats: e.target.value })}
                  disabled={disabled}
                />
              </div>
            )}
          </>
        )}
        <div className="space-y-1.5">
          <Label>Start date (optional)</Label>
          <Input type="date" value={form.startDate} onChange={(e) => patch({ startDate: e.target.value })} disabled={disabled} />
        </div>
        <div className="space-y-1.5">
          <Label>End date (optional)</Label>
          <Input type="date" value={form.endDate} onChange={(e) => patch({ endDate: e.target.value })} disabled={disabled} />
        </div>
      </div>

      <LocalizedInputs label="Title" value={form.title} onChange={(v) => patch({ title: v })} />
      <LocalizedInputs label="Text" value={form.text} onChange={(v) => patch({ text: v })} multiline />
      <LocalizedInputs label="Button label (optional)" value={form.buttonLabel} onChange={(v) => patch({ buttonLabel: v })} />

      {AMOUNT_METRICS.has(form.metric) && (
        <p className="text-xs text-muted-foreground">
          This metric sends an {"{{amount}}"} placeholder (paise) - the app draws its own currency symbol.
        </p>
      )}

      <div className="space-y-1.5">
        <Label>Picture</Label>
        <div className="flex items-center gap-3">
          {rule?.pictureUrl && <img src={rule.pictureUrl} alt="" className="h-12 w-12 rounded object-cover" />}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={!rule || !canManage}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUpload(file);
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button type="button" onClick={handleSave} disabled={disabled}>Save draft</Button>
        {rule && rule.status === "draft" && (
          <Button type="button" variant="outline" onClick={handlePublish} disabled={!canManage || isPending}>Publish</Button>
        )}
        {rule && rule.status !== "draft" && (
          <Button type="button" variant="outline" onClick={handleTurnOff} disabled={!canManage || isPending}>Turn off</Button>
        )}
        {rule && rule.status === "draft" && (
          <Button type="button" variant="destructive" onClick={handleDelete} disabled={!canManage || isPending}>Delete draft</Button>
        )}
        {rule && (
          <Button type="button" variant="outline" onClick={handlePreviewAudience} disabled={isPending}>
            How many users would see this?
          </Button>
        )}
        {preview !== null && <span className="text-sm text-muted-foreground">{preview} user(s) right now</span>}
      </div>

      {rule && (
        <p className="text-xs text-muted-foreground">
          Delivered {rule.delivery.shown} - tapped {rule.delivery.tapped} - closed {rule.delivery.closed}
        </p>
      )}

      <div className="space-y-2 border-t border-border pt-4">
        <p className="text-sm font-medium">Phone preview</p>
        <PhonePreview form={form} />
      </div>
    </div>
  );
}

function LimitsEditor({ limits, canEdit }: { limits: HomePopupLimits; canEdit: boolean }) {
  const [form, setForm] = useState(limits);
  const [isPending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await updateHomePopupLimitsAction(form);
      if (!result.ok) toast.error(result.error);
      else toast.success("Limits saved");
    });
  }

  const fields: { key: keyof HomePopupLimits; label: string }[] = [
    { key: "maxPerAppOpen", label: "Max per app open" },
    { key: "maxPerDayIst", label: "Max per IST day" },
    { key: "minMinutesBetween", label: "Minutes between two" },
    { key: "pendingExpiryDays", label: "Pending expires after (days)" },
    { key: "closedStreakThreshold", label: "Closed-in-a-row threshold" },
    { key: "closedStreakThrottleDays", label: "Throttle days after that" },
  ];

  return (
    <div className={glassPanel("space-y-4 p-5")}>
      <p className="text-sm font-medium">Delivery limits</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {fields.map(({ key, label }) => (
          <div key={key} className="space-y-1.5">
            <Label>{label}</Label>
            <Input
              type="number"
              value={form[key]}
              disabled={!canEdit}
              onChange={(e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }))}
            />
          </div>
        ))}
      </div>
      <Button type="button" onClick={save} disabled={!canEdit || isPending}>Save limits</Button>
    </div>
  );
}

export function HomePopupEditor({
  rules,
  limits,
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
  rules: RuleRow[];
  limits: HomePopupLimits;
  canCreate: boolean;
  canEdit: boolean;
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
  status: "draft" | "published" | "off" | null;
}) {
  const [selectedId, setSelectedId] = useState<string | "new" | null>(rules[0]?.id ?? "new");

  if (total === 0 && !canCreate) {
    return <EmptyState icon={PartyPopper} title="No home popup rules yet" description="A staff member with home_popup.create can create the first one." />;
  }

  const effectiveId = selectedId === "new" || rules.some((r) => r.id === selectedId) ? selectedId : (rules[0]?.id ?? "new");
  const selectedRule = effectiveId === "new" ? undefined : rules.find((r) => r.id === effectiveId);

  function qs(extra: Record<string, string | number | null>) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (sort) params.set("sort", sort);
    if (dir) params.set("dir", dir);
    if (status) params.set("status", status);
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    for (const [k, v] of Object.entries(extra)) {
      if (v === null) params.delete(k);
      else params.set(k, String(v));
    }
    return `?${params.toString()}`;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Select a rule below to edit it. {total} total.</p>
        {canCreate && (
          <Button type="button" size="sm" onClick={() => setSelectedId("new")}>+ New rule</Button>
        )}
      </div>

      <div className={glassPanel("overflow-x-auto p-2")}>
        <div className="flex items-center gap-2 p-2">
          {(["draft", "published", "off"] as const).map((s) => (
            <Link key={s} href={qs({ status: status === s ? null : s, page: 1 })}>
              <Button type="button" variant={status === s ? "default" : "outline"} size="sm">{s}</Button>
            </Link>
          ))}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted-foreground">
              <th className="p-2">Title (en)</th>
              <th className="p-2">Metric</th>
              <th className="p-2">Value</th>
              <th className="p-2">Status</th>
              <th className="p-2">Priority</th>
              <th className="p-2">Delivered</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr
                key={r.id}
                className={`cursor-pointer border-t border-border hover:bg-muted/50 ${effectiveId === r.id ? "bg-muted" : ""}`}
                onClick={() => setSelectedId(r.id)}
              >
                <td className="p-2">{r.title.en || "(untitled)"}</td>
                <td className="p-2">{r.metric}</td>
                <td className="p-2">{r.value}</td>
                <td className="p-2"><StatusBadge status={r.status}>{r.status}</StatusBadge></td>
                <td className="p-2">{r.priority}</td>
                <td className="p-2">{r.delivery.shown}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-end gap-2 p-2">
          <Link href={qs({ page: Math.max(1, page - 1) })}>
            <Button type="button" variant="outline" size="sm" disabled={page <= 1}>Prev</Button>
          </Link>
          <span className="text-xs text-muted-foreground">Page {page} of {pageCount}</span>
          <Link href={qs({ page: Math.min(pageCount, page + 1) })}>
            <Button type="button" variant="outline" size="sm" disabled={page >= pageCount}>Next</Button>
          </Link>
        </div>
      </div>

      <RuleForm key={effectiveId} rule={selectedRule} canManage={effectiveId === "new" ? canCreate : canEdit} />

      <LimitsEditor limits={limits} canEdit={canEdit} />
    </div>
  );
}
