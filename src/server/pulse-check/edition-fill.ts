// fix-pulse-check-fill: pure selection logic for buildTodaysEdition
// (service.ts) - split out so the fill algorithm is directly unit-
// testable without a DB, same "pure function, its own file" pattern as
// news/classify.ts's classifyRawNewsItem/capPerCategory.
export type EligibleQuestion = { id: string; category: string; publishedAt: Date };

// Step 1: one question per category - whichever is FIRST for that
// category in the given array wins. The caller controls what "first"
// means (today: a DB-level `random()` order, preserved exactly as it was
// before this fix) - this function never re-orders step 1's pick, only
// the step 2 fill below.
//
// Step 2: if step 1 didn't reach questionCount, fill the remaining slots
// from each category's LEFTOVER questions (everything not picked in step
// 1), newest first within each category, round-robining across
// categories one at a time so no single category's backlog fills every
// remaining slot by itself - a day with one huge category and nine small
// ones still spreads the fill across all of them as evenly as the
// available counts allow.
//
// Never pads beyond what's actually eligible: fewer than questionCount
// total eligible questions returns all of them, exactly once each.
export function selectEditionQuestionIds(eligible: EligibleQuestion[], questionCount: number): string[] {
  const byCategory = new Map<string, EligibleQuestion[]>();
  for (const q of eligible) {
    const list = byCategory.get(q.category);
    if (list) list.push(q);
    else byCategory.set(q.category, [q]);
  }

  const result: string[] = [];
  const picked = new Set<string>();

  for (const list of byCategory.values()) {
    if (result.length >= questionCount) break;
    const first = list[0]!;
    result.push(first.id);
    picked.add(first.id);
  }

  if (result.length >= questionCount) return result;

  const leftoverQueues = [...byCategory.values()]
    .map((list) => list.filter((q) => !picked.has(q.id)))
    .map((list) => [...list].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()))
    .filter((list) => list.length > 0);

  let index = 0;
  while (result.length < questionCount && leftoverQueues.some((queue) => queue.length > 0)) {
    const queue = leftoverQueues[index % leftoverQueues.length]!;
    const next = queue.shift();
    if (next) result.push(next.id);
    index++;
  }

  return result;
}
