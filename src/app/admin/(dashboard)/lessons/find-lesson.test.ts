import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetWorldEditorData = vi.fn();
vi.mock("@/server/worlds/service", () => ({
  getWorldEditorData: () => mockGetWorldEditorData(),
}));

const mockGetLessonEditorData = vi.fn();
vi.mock("@/server/lessons/service", () => ({
  getLessonEditorData: (worldId: unknown) => mockGetLessonEditorData(worldId),
}));

const mockGetMentorEditorData = vi.fn();
vi.mock("@/server/mentors/service", () => ({
  getMentorEditorData: () => mockGetMentorEditorData(),
}));

const mockGetQuestionEditorData = vi.fn();
vi.mock("@/server/questions/service", () => ({
  getQuestionEditorData: () => mockGetQuestionEditorData(),
}));

vi.mock("../questions/question-editor", () => ({
  FORMAT_LABELS: { single_select: "Single select" },
}));

import { findLessonById, getLessonPickerOptions, mentorsToOptions, questionsToOptions } from "./find-lesson";

function world(id: string, order: number) {
  return { id, order, title: { en: `World ${order}`, hi: "a", hx: "a" }, mentorId: "mentor_1" };
}

function lesson(id: string) {
  return {
    id,
    chapter: 1,
    step: 1,
    kind: "video",
    title: { en: "Lesson", hi: "a", hx: "a" },
    blurb: { en: "x", hi: "a", hx: "a" },
    content: {},
    status: "draft" as const,
    inProgressLearnerCount: 0,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("findLessonById", () => {
  it("finds a lesson in whichever world it actually belongs to, not just the first", async () => {
    mockGetWorldEditorData.mockResolvedValue([world("world_1", 1), world("world_2", 2)]);
    mockGetLessonEditorData.mockImplementation((worldId: string) =>
      Promise.resolve(worldId === "world_2" ? [lesson("lesson_1")] : []),
    );

    const result = await findLessonById("lesson_1");

    expect(result?.lesson.id).toBe("lesson_1");
    expect(result?.world.id).toBe("world_2");
  });

  it("returns null when no world has a lesson with that id", async () => {
    mockGetWorldEditorData.mockResolvedValue([world("world_1", 1)]);
    mockGetLessonEditorData.mockResolvedValue([]);

    const result = await findLessonById("does-not-exist");

    expect(result).toBeNull();
  });
});

// The Lessons editor's question/mentor pickers (docs/admin-design-system.md
// - "the admin isn't a developer") never show a raw id - these map
// question/mentor rows to {value, label} options by NAME.
describe("questionsToOptions / mentorsToOptions", () => {
  it("labels a question by its prompt, never its id, and flags a draft", () => {
    const options = questionsToOptions([
      { id: "q1", prompt: { en: "What is a SIP?" }, format: "single_select", status: "published" },
      { id: "q2", prompt: { en: "" }, format: "single_select", status: "draft" },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test fixture, only the fields above matter
    ] as any);

    expect(options[0]).toEqual({ value: "q1", label: "What is a SIP?", description: "Single select" });
    expect(options[1]?.label).toBe("(untitled question)");
    expect(options[1]?.description).toBe("Single select · draft");
  });

  it("labels a mentor by its name, never its key", () => {
    const options = mentorsToOptions([
      { key: "priya", name: { en: "Priya" }, status: "published" },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test fixture, only the fields above matter
    ] as any);

    expect(options[0]).toEqual({ value: "priya", label: "Priya", description: undefined });
  });
});

describe("getLessonPickerOptions", () => {
  it("maps both lists without running them as a bare concurrent Promise.all (rule 15)", async () => {
    mockGetQuestionEditorData.mockResolvedValue([
      { id: "q1", prompt: { en: "Q1" }, format: "single_select", status: "published" },
    ]);
    mockGetMentorEditorData.mockResolvedValue([{ key: "priya", name: { en: "Priya" }, status: "published" }]);

    const { questionOptions, mentorOptions } = await getLessonPickerOptions();

    expect(questionOptions).toEqual([{ value: "q1", label: "Q1", description: "Single select" }]);
    expect(mentorOptions).toEqual([{ value: "priya", label: "Priya", description: undefined }]);
  });
});
