// @vitest-environment jsdom
//
// Step 1E: a real hydration mismatch was reported on /admin/worlds with a
// saved dark theme - React logged server/client disagreement in both
// AdminLogo (which image renders) and ThemeToggle (aria-checked/className).
// This test reproduces the actual mechanics: render server HTML via
// react-dom/server's renderToString (the server never knows the saved
// theme - next-themes' own docs: "the active theme is not available on the
// server"), then hydrate that exact markup on the client via
// react-dom/client's hydrateRoot with next-themes already resolved to
// "dark" (simulating a saved theme) and assert React logs no hydration
// warning - proving the first client render genuinely matches the server,
// not just that the two components "look right" once mounted.
import { act } from "react";
import { renderToString } from "react-dom/server";
import { createRoot, hydrateRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { AdminLogo } from "./admin-logo";
import { ThemeToggle } from "./theme-toggle";

// react-dom's `act()` only runs synchronously/warning-free when this flag
// is set - @testing-library/react sets it automatically for its own
// render(), but this test drives react-dom/client directly (the only way
// to exercise a REAL hydrateRoot hydration pass, which is the whole point
// here), so it has to be set explicitly, the same way React's own docs
// describe for custom test renderers.
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A mutable mock so the same module can answer differently for the
// "server" render (simulated below by just not changing this - the real
// server genuinely has no theme) vs. a "saved dark theme" client hydrate.
let mockResolvedTheme: string | undefined = undefined;
const mockSetTheme = vi.fn();
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: mockResolvedTheme, setTheme: mockSetTheme }),
}));

function Widgets() {
  return (
    <div>
      <AdminLogo />
      <ThemeToggle />
    </div>
  );
}

afterEach(() => {
  vi.clearAllMocks();
  mockResolvedTheme = undefined;
  document.documentElement.className = "";
});

describe("AdminLogo + ThemeToggle - hydration safety (step 1E)", () => {
  it("hydrates cleanly with a saved dark theme and no console error", async () => {
    // The server render: next-themes' useTheme() always resolves
    // undefined here (no access to localStorage/matchMedia), matching
    // this mock's default - this IS what the real server renders, not a
    // simplification.
    expect(mockResolvedTheme).toBeUndefined();
    const serverHtml = renderToString(<Widgets />);

    // A staff member with a saved dark theme: next-themes' blocking inline
    // script (not under test here - it's plain, non-React script markup)
    // sets <html class="dark"> before React even starts, and by the time
    // the client hydrates, next-themes' own context can already have
    // resolved the real theme - unlike the server, which never does. This
    // is deliberately set AFTER renderToString (server saw undefined) and
    // BEFORE hydrateRoot (client already knows "dark") - exactly the
    // mismatch window the old "resolvedTheme !== undefined" mounted-flag
    // trick didn't survive, since `mounted` would differ in step with this
    // value. The new local-state mounted flag doesn't read this at all
    // until after its own effect, so it can't be fooled by it.
    document.documentElement.classList.add("dark");
    mockResolvedTheme = "dark";

    const container = document.createElement("div");
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    const errors: unknown[][] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
      errors.push(args);
    });

    await act(async () => {
      hydrateRoot(container, <Widgets />);
    });

    expect(errors).toEqual([]);
    errorSpy.mockRestore();
    container.remove();
  });

  it("then shows the real dark-mode state once next-themes resolves and the mount effect fires", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);

    // Simulates next-themes having resolved "dark" by the time this
    // component tree mounts (e.g. a fresh client-only render, not a
    // hydration) - a plain createRoot render is enough to prove the
    // post-mount behavior without re-testing hydration itself (covered by
    // the test above).
    mockResolvedTheme = "dark";
    const root = createRoot(container);
    await act(async () => {
      root.render(<Widgets />);
    });

    const darkButton = container.querySelector('button[aria-label="Dark mode"]');
    const lightButton = container.querySelector('button[aria-label="Light mode"]');
    expect(darkButton).toHaveAttribute("aria-checked", "true");
    expect(lightButton).toHaveAttribute("aria-checked", "false");
    expect(darkButton?.className).toContain("bg-admin-primary");

    // Both logo images are always present - the .dark class (already on
    // <html> from next-themes' own script, not this test) is what
    // actually picks the visible one via CSS, not React.
    const images = container.querySelectorAll("img");
    expect(images.length).toBe(2);

    root.unmount();
    container.remove();
  });
});
