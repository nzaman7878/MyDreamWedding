import type { Metadata } from "next";
import { AccountShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign In — MyDreamWedding",
};

export default function LoginPage() {
  return (
    <AccountShell>
      <LoginForm />
    </AccountShell>
  );
}
