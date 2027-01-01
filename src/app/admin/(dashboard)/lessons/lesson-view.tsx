import { BookOpen, Film, HelpCircle, Info, MessageSquareText, Type } from "lucide-react";
import { EmptyState } from "@/components/admin/empty-state";
import { QuestionCard } from "@/components/admin/question-render";
import { SectionCard } from "@/components/admin/section-card";
import { StatusBadge } from "@/components/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GLASS_PANEL } from "@/components/admin/glass";
import {
  contentSchemaForKind,
  type DoubtZoneContent,
  type QuizLikeContent,
  type StoryContent,
  type VideoContent,
} from "@/server/lessons/schemas";
import type { QuestionFormat } from "@/server/questions/schemas";
import type { LocalizedText } from "@/server/shared/schemas";
import { KIND_LABELS } from "./lessons-table";
import type { LessonRow } from "./lesson-editor";

const LANGUAGES = [
  { key: "en", label: "English" },
  { key: "hi", label: "Hindi" },
  { key: "hx", label: "Hinglish" },
] as const;

export type ResolvedQuestion = {
  id: string;
  prompt: LocalizedText;
  explanation: LocalizedText;
  format: QuestionFormat;
  formatLabel: string;
  status: "draft" | "published";
  payload: unknown;
  answer: unknown;
};

function InfoTile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <div className="text-sm font-medium text-foreground">{value}</div>
    </div>
  );
}

function LocalizedTextCard({ label, value }: { label: string; value: LocalizedText }) {
  return (
    <Card className={GLASS_PANEL}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{label}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        {LANGUAGES.map(({ key, label: langLabel }) => (
          <div key={key} className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{langLabel}</p>
            <p className={value[key] ? "text-sm text-foreground" : "text-sm text-muted-foreground italic"}>
              {value[key] || "Not filled in"}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// First non-null URL across languages, preferring English - a learner's
// actual player picks by their own language, but one admin preview player
// only needs one source to play.
function firstVideoUrl(video: VideoContent["video"] | undefined): string | null {
  if (!video) return null;
  return video.url.en ?? video.url.hi ?? video.url.hx ?? null;
}

function QuestionList({
  questionIds,
  resolvedQuestions,
  canViewQuestions,
}: {
  questionIds: string[];
  resolvedQuestions: Map<string, ResolvedQuestion>;
  canViewQuestions: boolean;
}) {
  if (questionIds.length === 0) {
    return <EmptyState icon={HelpCircle} title="No questions linked yet" />;
  }
  if (!canViewQuestions) {
    return (
      <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
        This lesson links {questionIds.length} question{questionIds.length > 1 ? "s" : ""} - you need
        the question-view permission to see their content and answers.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {questionIds.map((qid, i) => {
        const q = resolvedQuestions.get(qid);
        if (!q) {
          return (
            <p key={qid} className="rounded-md border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
              Question {i + 1}: this question no longer exists.
            </p>
          );
        }
        return (
          <QuestionCard
            key={qid}
            order={i + 1}
            prompt={q.prompt}
            explanation={q.explanation}
            format={q.format}
            formatLabel={q.formatLabel}
            status={q.status}
            payload={q.payload}
            answer={q.answer}
          />
        );
      })}
    </div>
  );
}

function VideoView({
  content,
  resolvedQuestions,
  canViewQuestions,
}: {
  content: unknown;
  resolvedQuestions: Map<string, ResolvedQuestion>;
  canViewQuestions: boolean;
}) {
  const parsed = contentSchemaForKind("video").safeParse(content);
  if (!parsed.success) {
    return (
      <p className="text-sm text-muted-foreground italic">
        This lesson&apos;s content doesn&apos;t match the expected video shape - open Edit to fix it.
      </p>
    );
  }
  const video = parsed.data as VideoContent;
  const url = firstVideoUrl(video.video);

  return (
    <div className="space-y-4">
      <SectionCard title="Video" icon={Film}>
        {url ? (
          <video controls className="w-full max-w-xl rounded-md border border-border" src={url} />
        ) : (
          <EmptyState icon={Film} title="No video uploaded yet" description="This lesson has no video URL set for any language." />
        )}
      </SectionCard>

      {video.scenes.length > 0 && (
        <SectionCard title="Scenes">
          <ol className="space-y-2">
            {video.scenes.map((scene, i) => (
              <li key={i} className="rounded-md border border-border p-3 text-sm">
                <p className="text-xs text-muted-foreground">At {scene.at}s · {scene.kind}</p>
                <p className="font-medium text-foreground">{scene.title.en || "(untitled)"}</p>
                {scene.caption.en && <p className="text-muted-foreground">{scene.caption.en}</p>}
              </li>
            ))}
          </ol>
        </SectionCard>
      )}

      <SectionCard title="In-video quiz questions" icon={HelpCircle}>
        <QuestionList
          questionIds={video.cues.map((c) => c.questionId)}
          resolvedQuestions={resolvedQuestions}
          canViewQuestions={canViewQuestions}
        />
      </SectionCard>
    </div>
  );
}

function StoryView({ content }: { content: unknown }) {
  const parsed = contentSchemaForKind("story").safeParse(content);
  if (!parsed.success) {
    return (
      <p className="text-sm text-muted-foreground italic">
        This lesson&apos;s content doesn&apos;t match the expected story shape - open Edit to fix it.
      </p>
    );
  }
  const story = parsed.data as StoryContent;
  return (
    <SectionCard title="Story pages" icon={BookOpen}>
      <ol className="space-y-2">
        {story.pages.map((page, i) => (
          <li key={i} className="rounded-md border border-border p-3 text-sm">
            <p className="text-xs text-muted-foreground">Page {i + 1}</p>
            <p className="text-foreground">{page.text.en || "(untitled)"}</p>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

function QuizLikeView({
  kind,
  content,
  resolvedQuestions,
  canViewQuestions,
}: {
  kind: "quiz" | "boss_quiz" | "role_play";
  content: unknown;
  resolvedQuestions: Map<string, ResolvedQuestion>;
  canViewQuestions: boolean;
}) {
  const parsed = contentSchemaForKind(kind).safeParse(content);
  if (!parsed.success) {
    return (
      <p className="text-sm text-muted-foreground italic">
        This lesson&apos;s content doesn&apos;t match the expected quiz shape - open Edit to fix it.
      </p>
    );
  }
  const quiz = parsed.data as QuizLikeContent;
  return (
    <div className="space-y-4">
      {quiz.framing?.en && (
        <SectionCard title="Framing">
          <p className="text-sm text-foreground">{quiz.framing.en}</p>
        </SectionCard>
      )}
      <SectionCard title="Questions" icon={HelpCircle}>
        <QuestionList
          questionIds={quiz.questionIds}
          resolvedQuestions={resolvedQuestions}
          canViewQuestions={canViewQuestions}
        />
      </SectionCard>
    </div>
  );
}

function DoubtZoneView({ content, mentorName }: { content: unknown; mentorName: string | null }) {
  const parsed = contentSchemaForKind("doubt_zone").safeParse(content);
  if (!parsed.success) {
    return (
      <p className="text-sm text-muted-foreground italic">
        This lesson&apos;s content doesn&apos;t match the expected Doubt Zone shape - open Edit to
        fix it.
      </p>
    );
  }
  const doubtZone = parsed.data as DoubtZoneContent;
  return (
    <div className="space-y-4">
      <SectionCard title="Doubt Zone script" icon={MessageSquareText}>
        <InfoTile label="Written in the voice of" value={mentorName ?? "(mentor not found)"} />
        {doubtZone.educationalOnlyNote.en && (
          <p className="mt-2 text-sm text-muted-foreground">{doubtZone.educationalOnlyNote.en}</p>
        )}
      </SectionCard>
      <SectionCard title="Suggested questions (chips)">
        <ul className="space-y-2">
          {doubtZone.chips.map((chip, i) => (
            <li key={i} className="rounded-md border border-border p-3 text-sm">
              <p className="font-medium text-foreground">{chip.chipLabel.en || "(untitled)"}</p>
              <p className="text-muted-foreground">{chip.reply.en}</p>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}

export function LessonView({
  lesson,
  worldTitle,
  canViewQuestions,
  resolvedQuestions,
  mentorName,
}: {
  lesson: LessonRow;
  worldTitle: LocalizedText;
  canViewQuestions: boolean;
  resolvedQuestions: Map<string, ResolvedQuestion>;
  mentorName: string | null;
}) {
  return (
    <div className="space-y-4">
      <Card className={GLASS_PANEL}>
        <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
          {/* No title here (step 1D Part C #2) - the page header above
              already shows it; repeating it in this first card was
              redundant. The short description is the lead text instead. */}
          <p className="text-sm text-muted-foreground">{lesson.blurb.en || "No short description yet"}</p>
          <StatusBadge status={lesson.status} />
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <InfoTile label="World" value={worldTitle.en || "(untitled)"} />
          <InfoTile label="Position" value={`Chapter ${lesson.chapter}, Step ${lesson.step}`} />
          <InfoTile label="Kind" value={KIND_LABELS[lesson.kind] ?? lesson.kind} />
          <InfoTile
            label="In progress"
            value={
              lesson.inProgressLearnerCount > 0 ? (
                <Badge variant="info">
                  {lesson.inProgressLearnerCount} learner{lesson.inProgressLearnerCount > 1 ? "s" : ""}
                </Badge>
              ) : (
                "—"
              )
            }
          />
        </CardContent>
      </Card>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Type className="h-3.5 w-3.5" aria-hidden />
        <span>Languages</span>
      </div>
      <LocalizedTextCard label="Title" value={lesson.title} />
      <LocalizedTextCard label="Short description" value={lesson.blurb} />

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Info className="h-3.5 w-3.5" aria-hidden />
        <span>{KIND_LABELS[lesson.kind] ?? lesson.kind}</span>
      </div>
      {lesson.kind === "video" && (
        <VideoView content={lesson.content} resolvedQuestions={resolvedQuestions} canViewQuestions={canViewQuestions} />
      )}
      {lesson.kind === "story" && <StoryView content={lesson.content} />}
      {(lesson.kind === "quiz" || lesson.kind === "boss_quiz" || lesson.kind === "role_play") && (
        <QuizLikeView
          kind={lesson.kind}
          content={lesson.content}
          resolvedQuestions={resolvedQuestions}
          canViewQuestions={canViewQuestions}
        />
      )}
      {lesson.kind === "doubt_zone" && <DoubtZoneView content={lesson.content} mentorName={mentorName} />}
    </div>
  );
}
