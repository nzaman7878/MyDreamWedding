import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LoginForm } from "../../src/components/auth/login-form";
import { PasswordField } from "../../src/components/auth/password-field";
import { SignupForm } from "../../src/components/auth/signup-form";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

beforeEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PasswordField", () => {
  test("toggles visibility accessibly with a 44px button", () => {
    render(<PasswordField label="Password" name="password" defaultValue="secret123" />);

    const input = screen.getByLabelText("Password") as HTMLInputElement;
    expect(input.type).toBe("password");

    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.className).toContain("h-[44px]");
    expect(toggle.className).toContain("w-[44px]");

    fireEvent.click(toggle);
    expect(input.type).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });
});

describe("LoginForm", () => {
  test("displays server error alert on invalid credentials", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHENTICATED", message: "Invalid email or password." },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "meera@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/), {
      target: { value: "wrong-pass" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In to Workspace" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("Invalid email or password.");
    });
    expect(pushMock).not.toHaveBeenCalled();
  });

  test("redirects to onboarding when user has no wedding yet", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: { user: { id: "1", name: "Meera", email: "meera@example.com" }, hasWedding: false },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "meera@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/), {
      target: { value: "StrongPassword123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In to Workspace" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/onboarding/create-wedding");
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});

describe("SignupForm", () => {
  test("surfaces field validation errors and redirects on success", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid request data",
            details: { password: "Password must be at least 8 characters" },
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: "Meera Kapoor" } });
    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "meera@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Wedding Workspace" }));

    await waitFor(() => {
      expect(screen.getByText("Password must be at least 8 characters")).toBeTruthy();
    });

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: { user: { id: "1", name: "Meera Kapoor", email: "meera@example.com" }, hasWedding: false },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    fireEvent.change(screen.getByLabelText(/^Password/), {
      target: { value: "StrongPassword123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Wedding Workspace" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/onboarding/create-wedding");
    });
  });
});
