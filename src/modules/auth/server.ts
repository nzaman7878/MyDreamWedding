import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME } from "./cookies";
import { type ActiveSessionContext, getSessionContext } from "./service";

export async function getServerSession(): Promise<ActiveSessionContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  return getSessionContext(rawToken);
}
