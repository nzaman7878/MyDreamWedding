export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export interface FormatINROptions {
  showPaise?: boolean;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatINR(paise: number, options: FormatINROptions = {}): string {
  if (!Number.isFinite(paise)) {
    throw new RangeError("Amount in paise must be a finite number");
  }
  const rupees = paise / 100;
  const hasFractionalPaise = Math.round(Math.abs(paise)) % 100 !== 0;
  const showDecimals = options.showPaise ?? hasFractionalPaise;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

function toDate(input: Date | string): Date {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new RangeError("Invalid date");
    }
    return input;
  }

  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(input.trim());
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    // Use midday UTC so timezone offsets never roll a calendar date across midnight.
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError("Invalid date");
  }
  return parsed;
}

export function formatWeddingDate(input: Date | string, timeZone = "Asia/Kolkata"): string {
  const date = toDate(input);
  const parts = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).formatToParts(date);

  const day = parts.find((part) => part.type === "day")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  return `${day} ${month} ${year}`.trim();
}

export function formatWeddingTime(input: Date | string, timeZone = "Asia/Kolkata"): string {
  const date = toDate(input);
  const formatted = new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(date);

  return formatted.replace(/\b(am|pm)\b/i, (period) => period.toUpperCase());
}

export function formatWeddingDateTime(input: Date | string, timeZone = "Asia/Kolkata"): string {
  return `${formatWeddingDate(input, timeZone)} · ${formatWeddingTime(input, timeZone)}`;
}

export function timeZoneLabel(timeZone: string) {
  return timeZone === "Asia/Kolkata" ? "IST" : timeZone.replaceAll("_", " ");
}
