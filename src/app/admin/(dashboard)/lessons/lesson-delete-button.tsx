"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { LocalizedText } from "@/server/shared/schemas";
import { deleteLessonAction } from "./actions";

// Delete, from the lesson's own View page - same deleteLessonAction (and
// the same server-side learner-progress block, see
// src/server/lessons/service.ts's deleteLesson) the Lessons list page's
// Delete button already uses, just reachable from here too
// (docs/admin-redesign-audit.md Part C #4).
export function LessonDeleteButton({
  lessonId,
  lessonTitle,
  worldId,
}: {
  lessonId: string;
  lessonTitle: LocalizedText;
  worldId: string;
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

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} disabled={isPending}>
        <Trash2 className="h-4 w-4" /> Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this lesson?"
        description={
          <>
            This permanently removes &quot;{lessonTitle.en || "(untitled)"}&quot;. If any learner has
            started or completed it, deleting is blocked - unpublish it instead to hide it from new
            learners without losing their progress or history.
          </>
        }
        confirmLabel={isPending ? "Deleting…" : "Delete"}
        onConfirm={confirmDelete}
      />
    </>
  );
}
