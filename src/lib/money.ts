export type ParseRupeesResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

export const MAX_AMOUNT_PAISE = 100_000_000_000; // ₹100 crore

/**
 * Converts a decimal INR string (e.g. "1234.50") to exact integer paise (123450)
 * using BigInt arithmetic to avoid IEEE-754 floating-point precision drift.
 */
export function parseRupeesToPaise(
  input: string,
  options: { allowZero?: boolean } = {},
): ParseRupeesResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter an amount in rupees" };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return { ok: false, error: "Enter a valid amount in rupees (up to 2 decimal places)" };
  }

  const [rupeePart = "0", paisePart = ""] = trimmed.split(".");
  const total = BigInt(rupeePart) * 100n + BigInt(paisePart.padEnd(2, "0"));

  if (!options.allowZero && total === 0n) {
    return { ok: false, error: "Amount must be greater than ₹0" };
  }
  if (total > BigInt(MAX_AMOUNT_PAISE)) {
    return { ok: false, error: "Amount exceeds the allowed limit" };
  }
  return { ok: true, value: Number(total) };
}

export function formatPaiseForInput(paise: number | null): string {
  if (paise === null) return "";
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return rem === 0 ? String(whole) : `${whole}.${String(rem).padStart(2, "0")}`;
}
