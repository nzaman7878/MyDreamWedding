import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ForgotPasswordForm } from "../../src/components/auth/forgot-password-form";
import { LoginForm } from "../../src/components/auth/login-form";
import { ResetPasswordForm } from "../../src/components/auth/reset-password-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Password recovery forms", () => {
  test("LoginForm links to /forgot-password", () => {
    render(<LoginForm />);
    expect(screen.getByRole("link", { name: "Forgot password?" }).getAttribute("href")).toBe(
      "/forgot-password",
    );
  });

  test("ForgotPasswordForm submits email and shows confirmation state", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText(/Email address/), {
      target: { value: "meera@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Reset Link" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("Check your inbox");
    });
    expect(screen.getByRole("link", { name: "Return to Sign In" }).getAttribute("href")).toBe(
      "/login",
    );
  });

  test("ResetPasswordForm handles missing token cleanly", () => {
    render(<ResetPasswordForm token={null} />);
    expect(screen.getByRole("heading", { name: "Reset link unavailable" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Request New Reset Link" }).getAttribute("href"),
    ).toBe("/forgot-password");
  });

  test("ResetPasswordForm validates matching passwords and completes reset", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<ResetPasswordForm token="valid-reset-token" />);
    fireEvent.change(screen.getByLabelText(/^New password/), {
      target: { value: "NewStrongPass123" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), {
      target: { value: "Mismatch123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Passwords do not match")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Confirm new password/), {
      target: { value: "NewStrongPass123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("Password updated");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Sign In to Workspace" }).getAttribute("href")).toBe(
      "/login",
    );
  });
});
