import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VendorsManager } from "@/components/vendors/vendors-manager";
import { listEvents } from "@/modules/events/service";
import { listVendors } from "@/modules/vendors/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "My Vendors — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [events, vendorList, wedding] = await Promise.all([
    listEvents(workspace.context.weddingId, { includeArchived: false }),
    listVendors(workspace.context.weddingId, { page: 1, limit: 20, includeArchived: false }),
    getWeddingById(workspace.context.weddingId),
  ]);

  const defaultLocation =
    [wedding.location.city, wedding.location.state].filter(Boolean).join(", ") || null;

  return (
    <VendorsManager
      initialVendors={vendorList.data}
      initialPagination={vendorList.pagination}
      activeEvents={events.map((e) => ({ id: e.id, name: e.name }))}
      defaultLocation={defaultLocation}
    />
  );
}
