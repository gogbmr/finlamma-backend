import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  answerSchemaForFormat,
  payloadSchemaForFormat,
  type QuestionFormat,
  type FillBlankAnswer,
  type FillBlankPayload,
  type MatchPairsAnswer,
  type MatchPairsPayload,
  type NumberGuessAnswer,
  type NumberGuessPayload,
  type OrderingAnswer,
  type OrderingPayload,
  type SingleSelectAnswer,
  type SingleSelectPayload,
  type SortBucketsAnswer,
  type SortBucketsPayload,
  type SpotMistakeAnswer,
  type SpotMistakePayload,
} from "@/server/questions/schemas";
import type { LocalizedText } from "@/server/shared/schemas";

// Renders a question's payload + answer in plain language, for every format
// the schema supports, with the correct answer clearly marked - the
// friendly replacement for showing staff raw payload/answer JSON
// (docs/admin-design-system.md). Used by the Lessons View page today;
// written generically (no lessons-specific import) so the Questions domain
// can reuse it in a later phase without this file needing to change.
//
// Staff WITHOUT question.view should never see this component rendered at
// all - that gate lives in the caller (the lesson View page), not here,
// since this component has no permission context of its own.

function Correct({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-status-published-bg px-2 py-0.5 text-sm font-medium text-status-published-fg">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
      {children}
    </span>
  );
}

function UnrecognizedContent() {
  return (
    <p className="text-sm text-muted-foreground italic">
      This question&apos;s content doesn&apos;t match the expected shape for its type - it may need
      to be re-saved in the Questions editor.
    </p>
  );
}

function SingleSelectView({ payload, answer }: { payload: SingleSelectPayload; answer: SingleSelectAnswer }) {
  return (
    <ol className="space-y-1.5">
      {payload.options.map((option, i) => (
        <li
          key={i}
          className={cn(
            "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
            i === answer.correctIndex ? "border-status-published-fg/30 bg-status-published-bg/40" : "border-border",
          )}
        >
          {option.icon && <span aria-hidden>{option.icon}</span>}
          <span className="flex-1">{option.en || "(untitled option)"}</span>
          {i === answer.correctIndex && <Correct>Correct</Correct>}
        </li>
      ))}
    </ol>
  );
}

function OrderingView({ payload, answer }: { payload: OrderingPayload; answer: OrderingAnswer }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground uppercase">Shown to the learner (scrambled)</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {payload.pool.map((item, i) => (
            <li key={i}>{item.en || "(untitled)"}</li>
          ))}
        </ol>
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground uppercase">Correct order</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm font-medium text-status-published-fg">
          {answer.correctOrder.map((poolIndex, i) => (
            <li key={i}>{payload.pool[poolIndex]?.en || "(untitled)"}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function SortBucketsView({ payload, answer }: { payload: SortBucketsPayload; answer: SortBucketsAnswer }) {
  const byBucket: string[][] = [[], []];
  payload.items.forEach((item, i) => {
    const bucket = answer.bucketByItemIndex[i] ?? 0;
    byBucket[bucket]?.push(item.en || "(untitled)");
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {payload.buckets.map((bucket, b) => (
        <div key={b} className="rounded-md border border-border p-3">
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {bucket.en || `Bucket ${b + 1}`}
          </p>
          <ul className="space-y-1 text-sm">
            {(byBucket[b] ?? []).map((label, i) => (
              <li key={i}>{label}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function FillBlankView({ payload, answer }: { payload: FillBlankPayload; answer: FillBlankAnswer }) {
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed">
        {payload.sentenceParts.map((part, i) => (
          <span key={i}>
            {part.en}
            {i < payload.sentenceParts.length - 1 && (
              <span className="mx-1 rounded bg-status-published-bg px-1.5 py-0.5 font-medium text-status-published-fg">
                {payload.pool[answer.correctFillIndices[i] ?? -1]?.en || "___"}
              </span>
            )}
          </span>
        ))}
      </p>
      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground uppercase">Word pool offered</p>
        <p className="text-sm text-muted-foreground">{payload.pool.map((w) => w.en || "(untitled)").join(" · ")}</p>
      </div>
    </div>
  );
}

function MatchPairsView({ payload, answer }: { payload: MatchPairsPayload; answer: MatchPairsAnswer }) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {payload.left.map((item, i) => (
          <tr key={i} className="border-b border-border last:border-0">
            <td className="py-1.5 pr-3">{item.en || "(untitled)"}</td>
            <td className="py-1.5 pl-3 font-medium text-status-published-fg">
              → {payload.right[answer.rightIndexByLeftIndex[i] ?? -1]?.en || "(untitled)"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SpotMistakeView({ payload, answer }: { payload: SpotMistakePayload; answer: SpotMistakeAnswer }) {
  return (
    <ol className="space-y-1.5">
      {payload.lines.map((line, i) => (
        <li
          key={i}
          className={cn(
            "flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm",
            i === answer.wrongLineIndex ? "border-destructive/30 bg-destructive/5" : "border-border",
          )}
        >
          <span>{line.en || "(untitled line)"}</span>
          {i === answer.wrongLineIndex && (
            <span className="shrink-0 rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
              The mistake
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function NumberGuessView({ payload, answer }: { payload: NumberGuessPayload; answer: NumberGuessAnswer }) {
  return (
    <div className="space-y-1 text-sm">
      <p>
        <span className="text-muted-foreground">{payload.unit.en || "Value"} · slider from</span>{" "}
        {payload.min} to {payload.max} (step {payload.step})
      </p>
      <p className="font-medium text-status-published-fg">
        Correct answer: {answer.correctValue} ± {answer.tolerance}
      </p>
    </div>
  );
}

export function QuestionAnswerView({
  format,
  payload,
  answer,
}: {
  format: QuestionFormat;
  payload: unknown;
  answer: unknown;
}) {
  const p = payloadSchemaForFormat(format).safeParse(payload);
  const a = answerSchemaForFormat(format).safeParse(answer);
  if (!p.success || !a.success) return <UnrecognizedContent />;

  switch (format) {
    case "single_select":
      return <SingleSelectView payload={p.data as SingleSelectPayload} answer={a.data as SingleSelectAnswer} />;
    case "ordering":
      return <OrderingView payload={p.data as OrderingPayload} answer={a.data as OrderingAnswer} />;
    case "sort_buckets":
      return <SortBucketsView payload={p.data as SortBucketsPayload} answer={a.data as SortBucketsAnswer} />;
    case "fill_blank":
      return <FillBlankView payload={p.data as FillBlankPayload} answer={a.data as FillBlankAnswer} />;
    case "match_pairs":
      return <MatchPairsView payload={p.data as MatchPairsPayload} answer={a.data as MatchPairsAnswer} />;
    case "spot_mistake":
      return <SpotMistakeView payload={p.data as SpotMistakePayload} answer={a.data as SpotMistakeAnswer} />;
    case "number_guess":
      return <NumberGuessView payload={p.data as NumberGuessPayload} answer={a.data as NumberGuessAnswer} />;
  }
}

// A question card wrapping QuestionAnswerView with its prompt/explanation -
// the unit the Lessons View page renders one of per referenced question.
export function QuestionCard({
  order,
  prompt,
  explanation,
  format,
  formatLabel,
  status,
  payload,
  answer,
}: {
  order?: number;
  prompt: LocalizedText;
  explanation: LocalizedText;
  format: QuestionFormat;
  formatLabel: string;
  status: "draft" | "published";
  payload: unknown;
  answer: unknown;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-foreground">
          {order !== undefined && <span className="text-muted-foreground">{order}. </span>}
          {prompt.en || "(untitled question)"}
        </p>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
            status === "published"
              ? "bg-status-published-bg text-status-published-fg"
              : "bg-status-draft-bg text-status-draft-fg",
          )}
        >
          {formatLabel} · {status}
        </span>
      </div>
      <QuestionAnswerView format={format} payload={payload} answer={answer} />
      {explanation.en && (
        <p className="border-t border-border pt-2 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Explanation: </span>
          {explanation.en}
        </p>
      )}
    </div>
  );
}
