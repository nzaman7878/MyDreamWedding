import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EventsManager } from "@/components/events/events-manager";
import { listEvents } from "@/modules/events/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Events — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [wedding, events] = await Promise.all([
    getWeddingById(workspace.context.weddingId),
    listEvents(workspace.context.weddingId, { includeArchived: false }),
  ]);

  return (
    <EventsManager
      initialEvents={events}
      defaultWeddingDate={wedding.weddingDate}
      timeZone={wedding.timeZone}
    />
  );
}
