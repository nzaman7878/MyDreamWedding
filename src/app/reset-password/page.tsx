import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Reset Password — MyDreamWedding",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export interface ResetPasswordPageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = typeof rawToken === "string" && rawToken.trim().length > 0 ? rawToken.trim() : null;

  return (
    <AuthShell
      imageSrc="/images/auth-signin.jpg"
      imageAlt="Sunlit sandstone palace colonnade in Udaipur with ivory linen curtains"
      panelTitle="Welcome back to your celebration."
      panelDescription="Choose a strong new password to protect your wedding workspace and family details."
    >
      <ResetPasswordForm token={token} />
    </AuthShell>
  );
}
