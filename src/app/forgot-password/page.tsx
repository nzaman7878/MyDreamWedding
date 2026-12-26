import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot Password — MyDreamWedding",
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      imageSrc="/images/auth-signin.jpg"
      imageAlt="Sunlit sandstone palace colonnade in Udaipur with ivory linen curtains"
      panelTitle="Calm, secure access for your family."
      panelDescription="We'll help you regain access to your wedding workspace without disturbing your plans."
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
