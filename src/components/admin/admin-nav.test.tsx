// @vitest-environment jsdom
// Step 1C: every existing admin menu (22 of them - one per
// AdminNavVisibility flag, src/lib/admin/nav-visibility.ts) must still
// appear, grouped exactly per the founder's 5-group list, each gated on
// its own visibility flag - regrouping the sidebar must never drop a menu
// or its permission gate.
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AdminSidebar, getActiveNavLabel, type AdminNavVisibility } from "./admin-nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/lessons" }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Every flag granted - the "can see everything" case, used to prove every
// menu is reachable by label and grouped correctly.
const ALL_VISIBLE: AdminNavVisibility = {
  worlds: true,
  lessons: true,
  questions: true,
  mentors: true,
  avatars: true,
  consent: true,
  doubtZoneModeration: true,
  staff: true,
  roles: true,
  activityLog: true,
  legal: true,
  settings: true,
  badges: true,
  homePopups: true,
  rewards: true,
  coachNotes: true,
  instruments: true,
  opsConsole: true,
  newsDesk: true,
  competitions: true,
  contests: true,
  analytics: true,
};

const NONE_VISIBLE: AdminNavVisibility = Object.fromEntries(
  Object.keys(ALL_VISIBLE).map((k) => [k, false]),
) as unknown as AdminNavVisibility;

// label -> the flag that must control it, and which of the founder's 5
// groups it belongs to (docs/admin-ui-master-spec.md's step 1C prompt).
const EXPECTED_MENUS: { label: string; flag: keyof AdminNavVisibility; group: string }[] = [
  // CONTENT
  { label: "Worlds", flag: "worlds", group: "Content" },
  { label: "Lessons", flag: "lessons", group: "Content" },
  { label: "Questions", flag: "questions", group: "Content" },
  { label: "Mentors", flag: "mentors", group: "Content" },
  { label: "Avatars", flag: "avatars", group: "Content" },
  { label: "News Desk", flag: "newsDesk", group: "Content" },
  // ENGAGEMENT
  { label: "Contests", flag: "contests", group: "Engagement" },
  { label: "Legacy sandbox competitions", flag: "competitions", group: "Engagement" },
  { label: "Badges", flag: "badges", group: "Engagement" },
  { label: "Rewards", flag: "rewards", group: "Engagement" },
  { label: "Coach Notes", flag: "coachNotes", group: "Engagement" },
  { label: "Home Popups", flag: "homePopups", group: "Engagement" },
  // TRADING
  { label: "Instruments", flag: "instruments", group: "Trading" },
  { label: "Ops Console", flag: "opsConsole", group: "Trading" },
  // PEOPLE & OPERATIONS
  { label: "Consent", flag: "consent", group: "People & Operations" },
  { label: "Doubt Zone", flag: "doubtZoneModeration", group: "People & Operations" },
  { label: "Staff", flag: "staff", group: "People & Operations" },
  { label: "Roles", flag: "roles", group: "People & Operations" },
  { label: "Activity Log", flag: "activityLog", group: "People & Operations" },
  // SYSTEM
  { label: "Analytics", flag: "analytics", group: "System" },
  { label: "Legal", flag: "legal", group: "System" },
  { label: "Settings", flag: "settings", group: "System" },
];

describe("AdminSidebar - every existing menu, step 1C's 5 groups", () => {
  it("covers all 22 AdminNavVisibility flags exactly once - the grouping list itself isn't missing or duplicating a menu", () => {
    const flagsCovered = EXPECTED_MENUS.map((m) => m.flag);
    expect(new Set(flagsCovered).size).toBe(flagsCovered.length); // no duplicates
    expect(flagsCovered.sort()).toEqual(Object.keys(ALL_VISIBLE).sort()); // nothing missing or extra
  });

  it("shows every menu, under its correct group heading, when every permission is granted", () => {
    render(<AdminSidebar visibility={ALL_VISIBLE} />);

    for (const { label, group } of EXPECTED_MENUS) {
      const link = screen.getByRole("link", { name: label });
      expect(link).toBeInTheDocument();
      // The group heading is the nearest preceding sibling in the same
      // group <div> - walk up to that container and check its own heading
      // button's text, so this also proves the label is grouped where the
      // founder's list says it should be, not just present somewhere.
      const groupContainer = link.closest("nav > div > div");
      expect(groupContainer?.textContent).toContain(group);
    }
  });

  it("hides every menu (and collapses every group) when no permission is granted - hiding a link never means the page itself is unprotected, every page still re-checks server-side", () => {
    render(<AdminSidebar visibility={NONE_VISIBLE} />);

    for (const { label } of EXPECTED_MENUS) {
      expect(screen.queryByRole("link", { name: label })).not.toBeInTheDocument();
    }
  });

  it("shows only the menus a role's flags grant, nothing else - a partial-permission spot check", () => {
    const partial: AdminNavVisibility = { ...NONE_VISIBLE, lessons: true, opsConsole: true, staff: true };
    render(<AdminSidebar visibility={partial} />);

    expect(screen.getByRole("link", { name: "Lessons" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ops Console" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Staff" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Worlds" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Roles" })).not.toBeInTheDocument();
  });
});

describe("getActiveNavLabel", () => {
  it("names the active section from the current pathname, for the header's page title", () => {
    expect(getActiveNavLabel(ALL_VISIBLE, "/admin/lessons")).toBe("Lessons");
    expect(getActiveNavLabel(ALL_VISIBLE, "/admin/lessons/abc-123/edit")).toBe("Lessons");
    expect(getActiveNavLabel(ALL_VISIBLE, "/admin/ops")).toBe("Ops Console");
  });

  it("returns null for a path with no matching menu (e.g. the bare /admin landing redirect)", () => {
    expect(getActiveNavLabel(ALL_VISIBLE, "/admin")).toBeNull();
  });

  it("never names a section the role can't see", () => {
    expect(getActiveNavLabel(NONE_VISIBLE, "/admin/lessons")).toBeNull();
  });
});
