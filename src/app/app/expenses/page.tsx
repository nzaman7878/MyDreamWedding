import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ExpensesManager } from "@/components/expenses/expenses-manager";
import { listEvents } from "@/modules/events/service";
import { getExpenseSummary, listExpenses } from "@/modules/expenses/service";
import { listVendors } from "@/modules/vendors/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";

export const metadata: Metadata = {
  title: "Expenses — MyDreamWedding",
};

export const dynamic = "force-dynamic";

function todayInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export default async function ExpensesPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [events, vendorList, expenseList, expenseSummary] = await Promise.all([
    listEvents(workspace.context.weddingId, { includeArchived: false }),
    listVendors(workspace.context.weddingId, { page: 1, limit: 100, includeArchived: false }),
    listExpenses(workspace.context.weddingId, { page: 1, limit: 20 }),
    getExpenseSummary(workspace.context.weddingId),
  ]);

  return (
    <ExpensesManager
      initialExpenses={expenseList.data}
      initialPagination={expenseList.pagination}
      initialSummary={expenseSummary}
      activeEvents={events.map((e) => ({ id: e.id, name: e.name }))}
      activeVendors={vendorList.data.map((v) => ({ id: v.id, name: v.name }))}
      defaultDate={todayInTimeZone("Asia/Kolkata")}
    />
  );
}
