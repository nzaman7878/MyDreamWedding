import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getSafeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = {
  title: "Sign In — MyDreamWedding",
};

export interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = getSafeNextPath(params.next, "");

  return (
    <AuthShell
      imageSrc="/images/auth-signin.jpg"
      imageAlt="Sunlit sandstone palace colonnade in Udaipur with ivory linen curtains"
      panelTitle="A calm, shared home for both families."
      panelDescription="Coordinate ceremonies, guest households, vendor agreements, and wedding memories in one thoughtful workspace."
    >
      <LoginForm nextPath={nextPath || null} />
    </AuthShell>
  );
}
