import type { ComboboxOption } from "@/components/ui/combobox";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { getMentorEditorData } from "@/server/mentors/service";
import { getWorldEditorData } from "@/server/worlds/service";
import { getLessonEditorData } from "@/server/lessons/service";
import { getQuestionEditorData } from "@/server/questions/service";
import { FORMAT_LABELS } from "../questions/question-editor";

type QuestionEditorRow = Awaited<ReturnType<typeof getQuestionEditorData>>[number];
type MentorEditorRow = Awaited<ReturnType<typeof getMentorEditorData>>[number];

// A lesson's own row doesn't say which world it's in until you already
// know the world to ask getLessonEditorData(worldId) for - there's no
// "get one lesson across every world" admin query (deliberately not
// adding one to src/server/lessons/service.ts just for this; composing
// the existing per-world function here, same cost as the list page's own
// "All worlds" filter, keeps this page-layer-only). Used by the view/edit
// pages (worlds/page.tsx, this file's siblings), which only have the
// lesson id from the URL, not its world.
export async function findLessonById(id: string) {
  const worlds = await getWorldEditorData();
  const perWorld = await runWithConcurrencyLimit(
    worlds.map((w) => () => getLessonEditorData(w.id)),
    DB_CONCURRENCY_LIMIT,
  );
  for (let i = 0; i < worlds.length; i++) {
    const lesson = perWorld[i]!.find((l) => l.id === id);
    if (lesson) return { lesson, world: worlds[i]! };
  }
  return null;
}

// The Lessons editor never lets staff type a question id or mentor key by
// hand (docs/admin-design-system.md - "the admin isn't a developer") - it
// picks from these name-labelled option lists instead. Every question
// (draft or published) is offered, same as the old raw-id field allowed;
// a draft question's label is marked so staff know it still needs
// publishing before the lesson referencing it can go live. Pure mappers
// (not their own fetch) so a page that already loaded mentors for another
// reason (e.g. the edit page's worldMentorKey lookup) can reuse that same
// array instead of querying twice.
export function questionsToOptions(questions: QuestionEditorRow[]): ComboboxOption[] {
  return questions.map((q) => ({
    value: q.id,
    label: q.prompt.en || "(untitled question)",
    description: `${FORMAT_LABELS[q.format]}${q.status === "draft" ? " · draft" : ""}`,
  }));
}

export function mentorsToOptions(mentors: MentorEditorRow[]): ComboboxOption[] {
  return mentors.map((m) => ({
    value: m.key,
    label: m.name.en || "(untitled mentor)",
    description: m.status === "draft" ? "draft" : undefined,
  }));
}

// Convenience for a page that hasn't already fetched mentors for another
// reason (e.g. the New lesson page) - fetches both lists once and maps
// them straight to picker options.
export async function getLessonPickerOptions(): Promise<{
  questionOptions: ComboboxOption[];
  mentorOptions: ComboboxOption[];
}> {
  // Sequential, not Promise.all: getMentorEditorData() already runs 2
  // queries internally, so pairing it with a bare Promise.all here would be
  // 3 concurrent DB calls - exactly what CLAUDE.md rule 15 forbids.
  const questions = await getQuestionEditorData();
  const mentors = await getMentorEditorData();
  return { questionOptions: questionsToOptions(questions), mentorOptions: mentorsToOptions(mentors) };
}
