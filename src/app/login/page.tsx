import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign In — MyDreamWedding",
};

export default function LoginPage() {
  return (
    <AuthShell
      imageSrc="/images/auth-signin.jpg"
      imageAlt="Sunlit sandstone palace colonnade in Udaipur with ivory linen curtains"
      panelTitle="A calm, shared home for both families."
      panelDescription="Coordinate ceremonies, guest households, vendor agreements, and wedding memories in one thoughtful workspace."
    >
      <LoginForm />
    </AuthShell>
  );
}
