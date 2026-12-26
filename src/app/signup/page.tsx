import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { getSafeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = {
  title: "Create Account — MyDreamWedding",
};

export interface SignupPageProps {
  searchParams: Promise<{ next?: string | string[]; email?: string | string[] }>;
}

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const nextPath = getSafeNextPath(params.next, "");
  const rawEmail = Array.isArray(params.email) ? params.email[0] : params.email;
  const defaultEmail = typeof rawEmail === "string" ? rawEmail.trim() : "";

  return (
    <AuthShell
      imageSrc="/images/sangeet-lanterns.jpg"
      imageAlt="Evening Udaipur courtyard illuminated by warm brass lanterns and ivory linen tables"
      panelTitle="Every detail. Every moment. Together."
      panelDescription="From Roka to Reception, bring your guest list, events, and family memories into one place."
    >
      <SignupForm nextPath={nextPath || null} defaultEmail={defaultEmail} />
    </AuthShell>
  );
}
