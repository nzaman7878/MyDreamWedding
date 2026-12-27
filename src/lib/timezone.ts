function getTimeZoneParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

function getOffsetMs(date: Date, timeZone: string): number {
  const p = getTimeZoneParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - date.getTime();
}

export function zonedDateTimeToIso(dateStr: string, timeStr: string, timeZone: string): string {
  const [year = 1970, month = 1, day = 1] = dateStr.split("-").map(Number);
  const [hour = 0, minute = 0] = timeStr.split(":").map(Number);
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // Two-pass offset adjustment handles DST transitions cleanly as well as fixed offsets like Asia/Kolkata.
  const firstOffset = getOffsetMs(new Date(naiveUtcMs), timeZone);
  const adjustedUtcMs = naiveUtcMs - firstOffset;
  const secondOffset = getOffsetMs(new Date(adjustedUtcMs), timeZone);
  return new Date(naiveUtcMs - secondOffset).toISOString();
}

export function isoToZonedDateAndTime(
  isoStr: string,
  timeZone: string,
): { date: string; time: string } {
  const date = new Date(isoStr);
  const p = getTimeZoneParts(date, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  };
}
