import "server-only";
import { getServerSession } from "@/modules/auth/server";
import { type WorkspaceContext, resolveWorkspaceContext } from "./access";
import { isApiError } from "@/server/http/errors";

export async function getServerWorkspaceContext(): Promise<
  | { status: "authenticated"; context: WorkspaceContext }
  | { status: "unauthenticated" }
  | { status: "no_wedding" }
> {
  const session = await getServerSession();
  if (!session) {
    return { status: "unauthenticated" };
  }

  try {
    const context = await resolveWorkspaceContext(session);
    return { status: "authenticated", context };
  } catch (error) {
    if (isApiError(error) && (error.status === 403 || error.status === 404)) {
      return { status: "no_wedding" };
    }
    throw error;
  }
}
