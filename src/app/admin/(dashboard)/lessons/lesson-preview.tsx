"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { GLASS_PANEL } from "@/components/admin/glass";
import { cn } from "@/lib/cn";
import {
  contentSchemaForKind,
  type DoubtZoneContent,
  type LessonKindCreate,
  type QuizLikeContent,
  type StoryContent,
  type VideoContent,
} from "@/server/lessons/schemas";

const LANGUAGES = ["en", "hi", "hx"] as const;
type Lang = (typeof LANGUAGES)[number];

// Preview shows exactly what the app would receive for a published lesson
// at this position (answer-free, see docs/ARCHITECTURE.md D18) - in plain
// language per kind, never as raw JSON (docs/admin-design-system.md).
// Quiz/boss_quiz/role_play only show a question COUNT here, not resolved
// prompts - this is deliberately the app's own exact shape (an ordered list
// of ids the app fetches separately), not the staff-facing, answer-visible
// rendering the lesson's own View page gives (gated by question.view).
function firstUrl(video: VideoContent["video"] | undefined, lang: Lang): string | null {
  if (!video) return null;
  return video.url[lang] ?? video.url.en ?? video.url.hi ?? video.url.hx ?? null;
}

function PreviewBody({ kind, content, lang }: { kind: string; content: unknown; lang: Lang }) {
  const parsed = contentSchemaForKind(kind as LessonKindCreate).safeParse(content);
  if (!parsed.success) {
    return <p className="text-sm text-muted-foreground italic">Content doesn&apos;t match this kind&apos;s shape.</p>;
  }

  if (kind === "video") {
    const video = parsed.data as VideoContent;
    const url = firstUrl(video.video, lang);
    return (
      <div className="space-y-2">
        {url ? (
          <video controls className="w-full max-w-md rounded-md border border-border" src={url} />
        ) : (
          <p className="text-sm text-muted-foreground">No video uploaded yet.</p>
        )}
        {video.scenes.length > 0 && (
          <ul className="space-y-1 text-sm text-foreground/80">
            {video.scenes.map((s, i) => (
              <li key={i}>
                {s.at}s - {s.caption[lang] || s.caption.en || "(no caption)"}
              </li>
            ))}
          </ul>
        )}
        {video.cues.length > 0 && (
          <p className="text-xs text-muted-foreground">{video.cues.length} pop-quiz question(s) included.</p>
        )}
      </div>
    );
  }

  if (kind === "story") {
    const story = parsed.data as StoryContent;
    return (
      <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground/80">
        {story.pages.map((p, i) => (
          <li key={i}>{p.text[lang] || p.text.en || "(untitled)"}</li>
        ))}
      </ol>
    );
  }

  if (kind === "quiz" || kind === "boss_quiz" || kind === "role_play") {
    const quiz = parsed.data as QuizLikeContent;
    return (
      <div className="space-y-1 text-sm text-foreground/80">
        {quiz.framing?.[lang] && <p>{quiz.framing[lang]}</p>}
        <p className="text-muted-foreground">
          {quiz.questionIds.length} question{quiz.questionIds.length === 1 ? "" : "s"}, in order.
        </p>
      </div>
    );
  }

  if (kind === "doubt_zone") {
    const doubtZone = parsed.data as DoubtZoneContent;
    return (
      <div className="space-y-2 text-sm text-foreground/80">
        <p>{doubtZone.educationalOnlyNote[lang] || doubtZone.educationalOnlyNote.en}</p>
        <ul className="space-y-1">
          {doubtZone.chips.map((c, i) => (
            <li key={i}>&ldquo;{c.chipLabel[lang] || c.chipLabel.en}&rdquo;</li>
          ))}
        </ul>
      </div>
    );
  }

  return null;
}

export function LessonPreview({
  data,
  onClose,
}: {
  data: { id: string; chapter: number; step: number; kind: string; title: unknown; blurb: unknown; content: unknown };
  onClose: () => void;
}) {
  const [lang, setLang] = useState<Lang>("en");
  const title = (data.title as Record<Lang, string>)[lang] || (data.title as Record<Lang, string>).en;
  const blurb = (data.blurb as Record<Lang, string>)[lang] || (data.blurb as Record<Lang, string>).en;

  return (
    <div className={cn(GLASS_PANEL, "space-y-3 p-5")}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-foreground">
          Preview - the exact answer-free shape the app receives for a published lesson at this
          position.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>

      <div className="flex gap-1">
        {LANGUAGES.map((l) => (
          <Button
            key={l}
            type="button"
            size="sm"
            variant={lang === l ? "default" : "outline"}
            onClick={() => setLang(l)}
          >
            {l.toUpperCase()}
          </Button>
        ))}
      </div>

      <div className="space-y-2 rounded-md border border-border bg-muted/40 p-4">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Ch{data.chapter}/Step{data.step} - {data.kind}
        </p>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="text-sm text-foreground/80">{blurb}</p>
        <div className="border-t border-border pt-2">
          <PreviewBody kind={data.kind} content={data.content} lang={lang} />
        </div>
      </div>
    </div>
  );
}
