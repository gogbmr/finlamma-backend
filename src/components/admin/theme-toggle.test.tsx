// @vitest-environment jsdom
// Step 1C: the sun/moon theme toggle must reflect the current resolved
// theme and call next-themes' setTheme with an explicit choice on click -
// docs/admin-ui-master-spec.md §4B ("the theme toggle must work instantly,
// persist the selected theme, have accessible labels").
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeToggle } from "./theme-toggle";

const mockSetTheme = vi.fn();
let mockResolvedTheme = "light";
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: mockResolvedTheme, setTheme: mockSetTheme }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ThemeToggle", () => {
  it("marks Light as selected (purple background, aria-checked) when the resolved theme is light", async () => {
    mockResolvedTheme = "light";
    render(<ThemeToggle />);

    // Mounts async (avoids an SSR/client markup mismatch - see the
    // component's own comment), so wait for the real, mounted state.
    const lightButton = await screen.findByRole("radio", { name: "Light mode" });
    const darkButton = screen.getByRole("radio", { name: "Dark mode" });

    expect(lightButton).toHaveAttribute("aria-checked", "true");
    expect(darkButton).toHaveAttribute("aria-checked", "false");
    expect(lightButton.className).toContain("bg-admin-primary");
  });

  it("marks Dark as selected when the resolved theme is dark", async () => {
    mockResolvedTheme = "dark";
    render(<ThemeToggle />);

    const darkButton = await screen.findByRole("radio", { name: "Dark mode" });
    const lightButton = screen.getByRole("radio", { name: "Light mode" });

    expect(darkButton).toHaveAttribute("aria-checked", "true");
    expect(lightButton).toHaveAttribute("aria-checked", "false");
    expect(darkButton.className).toContain("bg-admin-primary");
  });

  it("calls setTheme with an explicit choice on click - light then dark", async () => {
    mockResolvedTheme = "light";
    const user = userEvent.setup();
    render(<ThemeToggle />);

    await user.click(await screen.findByRole("radio", { name: "Dark mode" }));
    expect(mockSetTheme).toHaveBeenCalledWith("dark");

    await user.click(screen.getByRole("radio", { name: "Light mode" }));
    expect(mockSetTheme).toHaveBeenCalledWith("light");
  });

  it("has accessible labels on both buttons regardless of mount state", () => {
    mockResolvedTheme = "light";
    render(<ThemeToggle />);

    expect(screen.getByRole("radio", { name: "Light mode" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Dark mode" })).toBeInTheDocument();
  });
});
