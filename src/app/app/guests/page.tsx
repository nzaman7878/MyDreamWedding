import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GuestsManager } from "@/components/guests/guests-manager";
import { listEvents } from "@/modules/events/service";
import { listGuests } from "@/modules/guests/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Guests — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function GuestsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [events, guestList] = await Promise.all([
    listEvents(workspace.context.weddingId, { includeArchived: false }),
    listGuests(workspace.context.weddingId, { page: 1, limit: 20 }),
  ]);

  return (
    <GuestsManager
      initialGuests={guestList.data}
      initialPagination={guestList.pagination}
      activeEvents={events.map((e) => ({ id: e.id, name: e.name }))}
    />
  );
}
