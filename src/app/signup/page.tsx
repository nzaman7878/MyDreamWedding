import type { Metadata } from "next";
import { AccountShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = {
  title: "Create Account — MyDreamWedding",
};

export default function SignupPage() {
  return (
    <AccountShell>
      <SignupForm />
    </AccountShell>
  );
}
