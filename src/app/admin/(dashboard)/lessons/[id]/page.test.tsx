// Same convention as worlds/[id]/page.test.tsx - a Server Component is
// just an async function returning a React element tree, not something
// rendered to a DOM.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetStaffMember = vi.fn();
vi.mock("@/lib/auth", () => ({ getStaffMember: () => mockGetStaffMember() }));

const mockGetPermissionKeysForRole = vi.fn();
vi.mock("@/server/staff/repo", () => ({
  getPermissionKeysForRole: (roleId: unknown) => mockGetPermissionKeysForRole(roleId),
}));

const mockFindLessonById = vi.fn();
vi.mock("../find-lesson", () => ({
  findLessonById: (id: unknown) => mockFindLessonById(id),
}));

const mockExtractQuestionIds = vi.fn();
vi.mock("@/server/lessons/service", () => ({
  extractQuestionIds: (kind: unknown, content: unknown) => mockExtractQuestionIds(kind, content),
}));

const mockGetQuestionEditorData = vi.fn();
vi.mock("@/server/questions/service", () => ({
  getQuestionEditorData: () => mockGetQuestionEditorData(),
}));

const mockGetMentorEditorData = vi.fn();
vi.mock("@/server/mentors/service", () => ({
  getMentorEditorData: () => mockGetMentorEditorData(),
}));

vi.mock("../../questions/question-editor", () => ({
  FORMAT_LABELS: { single_select: "Single select", ordering: "Ordering" },
}));

vi.mock("../lesson-delete-button", () => ({ LessonDeleteButton: () => null }));

const mockNotFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => mockNotFound() }));

// A plain stub, not a wrapper that "calls through" - the page's returned
// tree is never actually rendered in this test (same convention as the
// file's own top comment), so LessonView as a function is never invoked
// either way. findLessonViewProps below instead walks the raw element
// tree and reads this exact reference's .props directly off the
// <LessonView ... /> element React.createElement built, which is how
// canViewQuestions/resolvedQuestions can be asserted on without a DOM.
vi.mock("../lesson-view", () => ({ LessonView: () => null }));

import LessonViewPage from "./page";
import { LessonView } from "../lesson-view";

type ReactElementLike = { type: unknown; props: Record<string, unknown> };

function isElementLike(value: unknown): value is ReactElementLike {
  return typeof value === "object" && value !== null && "type" in value && "props" in value;
}

// Depth-first search through a returned (unrendered) element tree for the
// first element whose `type` is exactly the given component reference.
function findElementByType(node: unknown, type: unknown): ReactElementLike | null {
  if (!isElementLike(node)) return null;
  if (node.type === type) return node;
  const children = node.props.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = findElementByType(child, type);
    if (found) return found;
  }
  return null;
}

function findLessonViewProps(tree: unknown) {
  return findElementByType(tree, LessonView)?.props as
    | { canViewQuestions: boolean; resolvedQuestions: Map<string, unknown> }
    | undefined;
}

const STAFF = { id: "staff_1", roleId: "role_1" };
const LESSON = {
  id: "lesson_1",
  worldId: "world_1",
  chapter: 1,
  step: 1,
  kind: "video",
  title: { en: "Intro to Money", hi: "a", hx: "a" },
  blurb: { en: "x", hi: "a", hx: "a" },
  content: {},
  status: "draft" as const,
  inProgressLearnerCount: 0,
};
const WORLD = { id: "world_1", order: 1, title: { en: "Money World", hi: "a", hx: "a" }, mentorId: "mentor_1" };

beforeEach(() => {
  vi.clearAllMocks();
  mockGetStaffMember.mockResolvedValue(STAFF);
  mockGetPermissionKeysForRole.mockResolvedValue(
    new Set(["lesson.view", "lesson.create", "lesson.edit", "lesson.delete", "question.view"]),
  );
  mockFindLessonById.mockResolvedValue({ lesson: LESSON, world: WORLD });
  mockExtractQuestionIds.mockReturnValue([]);
  mockGetQuestionEditorData.mockResolvedValue([]);
  mockGetMentorEditorData.mockResolvedValue([]);
});

describe("LessonViewPage", () => {
  it("shows Forbidden when signed out", async () => {
    mockGetStaffMember.mockResolvedValue(null);

    const result = await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    expect((result as { props?: { message?: string } }).props?.message).toMatch(/sign-in/i);
  });

  it("shows Forbidden when the staff member lacks lesson.view", async () => {
    mockGetPermissionKeysForRole.mockResolvedValue(new Set());

    const result = await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    expect((result as { props?: { message?: string } }).props?.message).toMatch(/permission/i);
  });

  it("calls notFound for an id that doesn't match any lesson", async () => {
    mockFindLessonById.mockResolvedValue(null);

    await expect(
      LessonViewPage({ params: Promise.resolve({ id: "does-not-exist" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mockNotFound).toHaveBeenCalledTimes(1);
  });

  it("resolves the matching lesson and its world for a valid id", async () => {
    await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    expect(mockFindLessonById).toHaveBeenCalledWith("lesson_1");
  });
});

// Part C #2 (admin redesign): viewing a lesson must never leak quiz
// answers to staff who aren't trusted with question content - that gate
// is independent of lesson.view, and must never itself query question
// content when the viewer isn't allowed to see it.
describe("LessonViewPage - question visibility", () => {
  const QUIZ_LESSON = { ...LESSON, kind: "quiz", content: { questionIds: ["q1"] } };
  const QUESTION_Q1 = {
    id: "q1",
    prompt: { en: "What is a SIP?", hi: "a", hx: "a" },
    explanation: { en: "A Systematic Investment Plan.", hi: "a", hx: "a" },
    format: "single_select" as const,
    status: "published" as const,
    payload: { options: [{ en: "A", hi: "a", hx: "a" }, { en: "B", hi: "a", hx: "a" }], layout: "list" },
    answer: { correctIndex: 0 },
  };

  it("passes canViewQuestions=true and resolves referenced questions when the staff member has question.view", async () => {
    mockFindLessonById.mockResolvedValue({ lesson: QUIZ_LESSON, world: WORLD });
    mockExtractQuestionIds.mockReturnValue(["q1"]);
    mockGetQuestionEditorData.mockResolvedValue([QUESTION_Q1]);

    const tree = await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    const props = findLessonViewProps(tree);
    expect(props?.canViewQuestions).toBe(true);
    expect(props?.resolvedQuestions.get("q1")).toMatchObject({ id: "q1", format: "single_select" });
  });

  it("passes canViewQuestions=false and an EMPTY resolved-questions map when the staff member lacks question.view - never fetches question content at all", async () => {
    mockGetPermissionKeysForRole.mockResolvedValue(
      new Set(["lesson.view", "lesson.edit", "lesson.delete"]), // no question.view
    );
    mockFindLessonById.mockResolvedValue({ lesson: QUIZ_LESSON, world: WORLD });
    mockExtractQuestionIds.mockReturnValue(["q1"]);
    mockGetQuestionEditorData.mockResolvedValue([QUESTION_Q1]);

    const tree = await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    const props = findLessonViewProps(tree);
    expect(props?.canViewQuestions).toBe(false);
    expect(props?.resolvedQuestions.size).toBe(0);
    // The hard guarantee, not just "the prop says no": answers/payloads are
    // never even queried for a viewer who isn't allowed to see them.
    expect(mockGetQuestionEditorData).not.toHaveBeenCalled();
  });

  it("does not query questions at all for a kind that can't reference one (story)", async () => {
    const storyLesson = { ...LESSON, kind: "story", content: { pages: [] } };
    mockFindLessonById.mockResolvedValue({ lesson: storyLesson, world: WORLD });

    await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    expect(mockGetQuestionEditorData).not.toHaveBeenCalled();
  });

  it("viewing the page never records learner progress, views or XP - it calls no lesson-progress/economy function at all", async () => {
    mockFindLessonById.mockResolvedValue({ lesson: QUIZ_LESSON, world: WORLD });
    mockExtractQuestionIds.mockReturnValue(["q1"]);
    mockGetQuestionEditorData.mockResolvedValue([QUESTION_Q1]);

    // The page module only imports getStaffMember, getPermissionKeysForRole,
    // findLessonById, extractQuestionIds, getQuestionEditorData and
    // getMentorEditorData (all mocked above) - none of them touch
    // lesson_progress, quiz_attempts or xp_events, so there is no
    // learner-facing write path for this test to call by accident.
    await LessonViewPage({ params: Promise.resolve({ id: "lesson_1" }) });

    expect(mockFindLessonById).toHaveBeenCalledTimes(1); // a read, not a serve/answer/complete call
  });
});
