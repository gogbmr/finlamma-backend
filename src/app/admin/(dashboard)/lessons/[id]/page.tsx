import { BookOpen, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@/components/admin/forbidden";
import { PageHeader } from "@/components/admin/page-header";
import { AdminGlassBackground } from "@/components/admin/glass";
import { Button } from "@/components/ui/button";
import { getStaffMember } from "@/lib/auth";
import { getPermissionKeysForRole } from "@/server/staff/repo";
import { countAnyLearnerProgressForLesson } from "@/server/lesson-progress/repo";
import { extractQuestionIds } from "@/server/lessons/service";
import { getQuestionEditorData } from "@/server/questions/service";
import { getMentorEditorData } from "@/server/mentors/service";
import { FORMAT_LABELS } from "../../questions/question-editor";
import { findLessonById } from "../find-lesson";
import { LessonDeleteButton } from "../lesson-delete-button";
import { LessonView, type ResolvedQuestion } from "../lesson-view";

const QUESTION_REFERENCING_KINDS = new Set(["video", "quiz", "boss_quiz", "role_play"]);

export default async function LessonViewPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaffMember();
  if (!staff) {
    return <Forbidden message="Staff sign-in required." />;
  }

  const grantedKeys = await getPermissionKeysForRole(staff.roleId);
  if (!grantedKeys.has("lesson.view")) {
    return <Forbidden message="You don't have permission to view lessons." />;
  }
  const canEdit = grantedKeys.has("lesson.edit");
  const canDelete = grantedKeys.has("lesson.delete");
  // Viewing a lesson must never leak quiz answers to staff who aren't
  // trusted with question content - this gate exists independently of
  // lesson.view (docs/admin-redesign-audit.md Part C #2).
  const canViewQuestions = grantedKeys.has("question.view");

  const { id } = await params;
  const found = await findLessonById(id);
  if (!found) notFound();
  const { lesson, world } = found;

  // Only fetch/resolve questions for a kind that can actually reference
  // one, and only when the viewer is allowed to see them at all - viewing
  // this page must never itself record learner progress, views or XP (it
  // only ever reads admin-editor data, never any learner-facing
  // serve/answer/complete endpoint).
  const resolvedQuestions = new Map<string, ResolvedQuestion>();
  if (canViewQuestions && QUESTION_REFERENCING_KINDS.has(lesson.kind)) {
    const questionIds = new Set(extractQuestionIds(lesson.kind, lesson.content));
    if (questionIds.size > 0) {
      const allQuestions = await getQuestionEditorData();
      for (const q of allQuestions) {
        if (questionIds.has(q.id)) {
          resolvedQuestions.set(q.id, {
            id: q.id,
            prompt: q.prompt,
            explanation: q.explanation,
            format: q.format,
            formatLabel: FORMAT_LABELS[q.format],
            status: q.status,
            payload: q.payload,
            answer: q.answer,
          });
        }
      }
    }
  }

  // Doubt Zone is the only kind with a mentor reference at all (the
  // script's own content.mentorKey, fixed at authoring time - D19,
  // docs/ARCHITECTURE.md) - resolved to the mentor's real name, never the
  // raw key, same "no internal codes" rule as everywhere else in this
  // redesign.
  let mentorName: string | null = null;
  if (lesson.kind === "doubt_zone") {
    const scriptedMentorKey =
      typeof lesson.content === "object" && lesson.content !== null
        ? (lesson.content as { mentorKey?: unknown }).mentorKey
        : undefined;
    if (typeof scriptedMentorKey === "string") {
      const mentors = await getMentorEditorData();
      mentorName = mentors.find((m) => m.key === scriptedMentorKey)?.name.en ?? null;
    }
  }

  // Only matters for a draft lesson (a published one is blocked by the
  // unpublish-first rule regardless - see deleteLesson's own check order,
  // src/server/lessons/service.ts), but cheap enough (one COUNT query) to
  // just always fetch, keeping this page's logic a plain mirror of the
  // server's - step 1D Part C #3.
  const learnerHistoryCount =
    canDelete && lesson.status === "draft" ? await countAnyLearnerProgressForLesson(lesson.id) : 0;

  return (
    <AdminGlassBackground>
      <div className="space-y-6">
        <PageHeader
          breadcrumbs={[
            { label: "Admin", href: "/admin" },
            { label: "Lessons", href: `/admin/lessons?worldId=${world.id}` },
            { label: lesson.title.en || "(untitled)" },
          ]}
          icon={BookOpen}
          title={lesson.title.en || "(untitled)"}
          action={
            (canEdit || canDelete) && (
              <div className="flex items-center gap-2">
                <Button asChild>
                  <Link href={`/admin/lessons/${lesson.id}/edit`}>
                    <Pencil className="h-4 w-4" /> Edit
                  </Link>
                </Button>
                {canDelete && (
                  <LessonDeleteButton
                    lessonId={lesson.id}
                    lessonTitle={lesson.title}
                    worldId={world.id}
                    status={lesson.status}
                    learnerHistoryCount={learnerHistoryCount}
                  />
                )}
              </div>
            )
          }
        />

        <LessonView
          lesson={lesson}
          worldTitle={world.title}
          canViewQuestions={canViewQuestions}
          resolvedQuestions={resolvedQuestions}
          mentorName={mentorName}
        />
      </div>
    </AdminGlassBackground>
  );
}
