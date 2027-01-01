"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { LocalizedText } from "@/server/shared/schemas";
import { deleteLessonAction, unpublishLessonAction } from "./actions";

// Delete, from the lesson's own View page - same deleteLessonAction (and
// the same server-side learner-progress block, see
// src/server/lessons/service.ts's deleteLesson) the Lessons list page's
// Delete button already uses, just reachable from here too
// (docs/admin-redesign-audit.md Part C #4).
//
// Step 1D Part C #3: a red, clickable Delete button only renders when
// deletion is genuinely possible right now - a published lesson shows an
// Unpublish action instead (same lesson.delete permission as Delete, since
// unpublishLessonAction requires it too - the page only renders this
// component at all when canDelete is true), and a draft with real learner
// history shows a plain explanation, no button at all. The server-side
// check in deleteLesson/countAnyLearnerProgressForLesson stays the
// authoritative guard either way - this only improves what the button
// looks like before that check ever runs.
export function LessonDeleteButton({
  lessonId,
  lessonTitle,
  worldId,
  status,
  learnerHistoryCount,
}: {
  lessonId: string;
  lessonTitle: LocalizedText;
  worldId: string;
  status: "draft" | "published";
  learnerHistoryCount: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  function confirmDelete() {
    startTransition(async () => {
      const result = await deleteLessonAction({ id: lessonId });
      setOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Lesson deleted");
      router.push(`/admin/lessons?worldId=${worldId}`);
    });
  }

  function confirmUnpublish() {
    startTransition(async () => {
      const result = await unpublishLessonAction({ id: lessonId });
      setOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Lesson unpublished");
      router.refresh();
    });
  }

  if (status === "published") {
    return (
      <>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          Unpublish to delete
        </Button>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="Unpublish this lesson?"
          description={
            <>
              &quot;{lessonTitle.en || "(untitled)"}&quot; is published, so it can&apos;t be deleted yet
              - unpublish it first to hide it from new learners (without losing anyone&apos;s existing
              progress or history), then delete it from here or the Lessons list.
            </>
          }
          confirmLabel={isPending ? "Unpublishing…" : "Unpublish"}
          onConfirm={confirmUnpublish}
        />
      </>
    );
  }

  if (learnerHistoryCount > 0) {
    return (
      <p className="max-w-[16rem] text-right text-xs text-muted-foreground">
        Can&apos;t delete: {learnerHistoryCount} learner{learnerHistoryCount > 1 ? "s" : ""} started or
        completed this lesson, so its progress history has to stay.
      </p>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={isPending}
      >
        <Trash2 className="h-4 w-4" /> Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this lesson?"
        description={
          <>This permanently removes &quot;{lessonTitle.en || "(untitled)"}&quot;. This cannot be undone.</>
        }
        confirmLabel={isPending ? "Deleting…" : "Delete"}
        onConfirm={confirmDelete}
      />
    </>
  );
}
