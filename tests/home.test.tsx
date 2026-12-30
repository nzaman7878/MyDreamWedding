import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import Home from "../src/app/page";

afterEach(cleanup);

describe("Marketing landing page", () => {
  test("renders editorial hero, INR dashboard preview, and sections", () => {
    render(<Home />);

    const main = screen.getByRole("main");
    const heading = screen.getByRole("heading", {
      level: 1,
      name: /Two families\. One celebration\./i,
    });
    expect(main.contains(heading)).toBe(true);
    expect(screen.getByRole("region", { name: "Workspace preview" })).toBeTruthy();
    for (const link of main.querySelectorAll('a[href^="#"]')) {
      expect(document.querySelector(link.getAttribute("href")!)).toBeTruthy();
    }
    expect(screen.getByText("₹12,45,000")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Confirm the photographer" }));
    expect(screen.getByText("2 of 3 sample tasks complete")).toBeTruthy();
    expect(screen.getByText("Aarav & Meera")).toBeTruthy();
    expect(screen.getByText("42 days to go")).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: /Udaipur courtyard/i,
      }),
    ).toBeTruthy();
  });

  test("routes all Sign In and Start Planning CTAs to /login and /signup", () => {
    render(<Home />);

    const signInLinks = screen.getAllByRole("link", { name: "Sign In" });
    expect(signInLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of signInLinks) {
      expect(link.getAttribute("href")).toBe("/login");
    }

    const planLinks = screen.getAllByRole("link", { name: "Start Planning" });
    expect(planLinks.length).toBeGreaterThanOrEqual(3);
    for (const link of planLinks) {
      expect(link.getAttribute("href")).toBe("/signup");
    }

    const explore = screen.getByRole("link", { name: "See How It Works" });
    expect(explore.getAttribute("href")).toBe("#how-it-works");
  });

  test("supports keyboard-accessible mobile menu toggle and Escape dismissal", () => {
    render(<Home />);

    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink.getAttribute("href")).toBe("#main-content");

    const openBtn = screen.getByRole("button", { name: "Open menu" });
    expect(openBtn.getAttribute("aria-expanded")).toBe("false");
    expect(openBtn.className).toContain("h-[44px]");
    expect(openBtn.className).toContain("w-[44px]");

    openBtn.focus();
    fireEvent.click(openBtn);

    const mobileNav = screen.getByRole("navigation", { name: "Mobile" });
    expect(within(mobileNav).getByRole("link", { name: "Sign In" }).getAttribute("href")).toBe(
      "/login",
    );
    expect(
      within(mobileNav).getByRole("link", { name: "Start Planning" }).getAttribute("href"),
    ).toBe("/signup");

    const closeBtn = screen.getByRole("button", { name: "Close menu" });
    expect(closeBtn.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Mobile" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open menu" }));
  });
});
