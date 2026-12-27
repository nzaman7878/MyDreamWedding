import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TasksManager } from "@/components/tasks/tasks-manager";
import { listEvents } from "@/modules/events/service";
import { listWeddingMembers } from "@/modules/members/service";
import { listTasks } from "@/modules/tasks/service";
import { getServerWorkspaceContext } from "@/modules/wedding/server";
import { getWeddingById } from "@/modules/wedding/service";

export const metadata: Metadata = {
  title: "Tasks — MyDreamWedding",
};

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const workspace = await getServerWorkspaceContext();
  if (workspace.status === "unauthenticated") {
    redirect("/login");
  }
  if (workspace.status === "no_wedding") {
    redirect("/onboarding/create-wedding");
  }

  const [wedding, members, events, taskList] = await Promise.all([
    getWeddingById(workspace.context.weddingId),
    listWeddingMembers(workspace.context.weddingId),
    listEvents(workspace.context.weddingId, { includeArchived: false }),
    listTasks(workspace.context.weddingId, workspace.context.membershipId, {
      page: 1,
      limit: 20,
      mine: false,
    }),
  ]);

  return (
    <TasksManager
      initialTasks={taskList.data}
      initialPagination={taskList.pagination}
      members={members.map((m) => ({
        membershipId: m.membershipId,
        name: m.user.name,
        role: m.role,
      }))}
      activeEvents={events.map((e) => ({ id: e.id, name: e.name }))}
      timeZone={wedding.timeZone}
    />
  );
}
