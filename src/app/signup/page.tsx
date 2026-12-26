import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = {
  title: "Create Account — MyDreamWedding",
};

export default function SignupPage() {
  return (
    <AuthShell
      imageSrc="/images/sangeet-lanterns.jpg"
      imageAlt="Evening Udaipur courtyard illuminated by warm brass lanterns and ivory linen tables"
      panelTitle="Every detail. Every moment. Together."
      panelDescription="From Roka to Reception, bring your guest list, events, and family memories into one place."
    >
      <SignupForm />
    </AuthShell>
  );
}
