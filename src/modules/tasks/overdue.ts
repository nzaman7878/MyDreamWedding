import { isoToZonedDateAndTime } from "@/lib/timezone";
import type { TaskStatus } from "./models";

export function getWeddingTodayDate(timeZone: string, now = new Date()): string {
  return isoToZonedDateAndTime(now.toISOString(), timeZone).date;
}

export function isTaskOverdue(
  dueDate: string | null,
  status: TaskStatus,
  timeZone: string,
  now = new Date(),
): boolean {
  if (!dueDate || status === "COMPLETED") return false;
  const dueLocalDate = isoToZonedDateAndTime(dueDate, timeZone).date;
  return dueLocalDate < getWeddingTodayDate(timeZone, now);
}
