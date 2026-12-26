import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { CreateWeddingForm } from "@/components/wedding/create-wedding-form";
import { getServerSession } from "@/modules/auth/server";
import { getWeddingSummaryForUser } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Create Your Wedding — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function CreateWeddingPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const summary = await getWeddingSummaryForUser(session.user.id);
  if (summary.wedding) {
    redirect("/app");
  }

  return (
    <AuthShell
      imageSrc="/images/hero-udaipur-wedding.jpg"
      imageAlt="Sunlit sandstone mandap in a Udaipur courtyard dressed in ivory linen and white jasmine"
      panelTitle="Your celebration, thoughtfully centred."
      panelDescription="Once created, you become the first Admin and can invite parents, siblings, and family coordinators."
    >
      <CreateWeddingForm />
    </AuthShell>
  );
}
