import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ExpensesManager } from "@/components/expenses/expenses-manager";
import { listEvents } from "@/modules/events/service";
import { getExpenseSummary, listExpenses } from "@/modules/expenses/service";
import { listVendors } from "@/modules/vendors/service";
import { getWeddingById } from "@/modules/wedding/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Expenses — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [wedding, events, vendorList, expenseList, expenseSummary] = await Promise.all([
    getWeddingById(workspace.context.weddingId),
    listEvents(workspace.context.weddingId, { includeArchived: false }),
    listVendors(workspace.context.weddingId, { page: 1, limit: 20, includeArchived: false }),
    listExpenses(workspace.context.weddingId, { page: 1, limit: 20 }),
    getExpenseSummary(workspace.context.weddingId),
  ]);

  return (
    <ExpensesManager
      initialExpenses={expenseList.data}
      initialPagination={expenseList.pagination}
      initialSummary={expenseSummary}
      activeEvents={events.map((e) => ({ id: e.id, name: e.name }))}
      vendorPages={vendorList.pagination.totalPages}
      activeVendors={vendorList.data.map((v) => ({ id: v.id, name: v.name }))}
      timeZone={wedding.timeZone}
    />
  );
}
