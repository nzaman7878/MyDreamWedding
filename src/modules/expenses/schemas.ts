import { z } from "zod";
import { MAX_AMOUNT_PAISE } from "@/lib/money";
import { objectIdSchema } from "@/server/validation/object-id";
import { EXPENSE_CATEGORIES } from "./models";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const dateOnlySchema = z
  .string()
  .trim()
  .regex(DATE_ONLY_PATTERN, "Enter a valid date (YYYY-MM-DD)")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const d = new Date(Date.UTC(year!, month! - 1, day!));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month! - 1 &&
      d.getUTCDate() === day
    );
  }, "Enter a valid calendar date");

const clearableObjectId = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    const parsed = objectIdSchema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "Select a valid item" });
      return z.NEVER;
    }
    return parsed.data;
  });

const clearableNotes = z
  .string()
  .trim()
  .max(2000, "Notes must be 2000 characters or fewer")
  .nullable()
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    return value;
  });

const positiveInt = (label: string, defaultValue: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined) return defaultValue;
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({ code: "custom", message: `${label} must be a positive integer` });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
        ctx.addIssue({ code: "custom", message: `${label} must be between 1 and ${max}` });
        return z.NEVER;
      }
      return parsed;
    });

export const createExpenseSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Expense title is required")
      .max(160, "Expense title must be 160 characters or fewer"),
    amountPaise: z
      .number()
      .int("Amount must be an integer in paise")
      .min(1, "Amount must be greater than ₹0")
      .max(MAX_AMOUNT_PAISE, "Amount exceeds allowed limit"),
    currency: z.literal("INR").optional().default("INR"),
    expenseDate: dateOnlySchema,
    category: z.enum(EXPENSE_CATEGORIES, { error: "Select a valid expense category" }),
    eventId: clearableObjectId,
    vendorId: clearableObjectId,
    notes: clearableNotes,
  })
  .strict();

export const updateExpenseSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Expense title is required")
      .max(160, "Expense title must be 160 characters or fewer")
      .optional(),
    amountPaise: z
      .number()
      .int("Amount must be an integer in paise")
      .min(1, "Amount must be greater than ₹0")
      .max(MAX_AMOUNT_PAISE, "Amount exceeds allowed limit")
      .optional(),
    currency: z.literal("INR").optional(),
    expenseDate: dateOnlySchema.optional(),
    category: z.enum(EXPENSE_CATEGORIES, { error: "Select a valid expense category" }).optional(),
    eventId: clearableObjectId,
    vendorId: clearableObjectId,
    notes: clearableNotes,
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).filter((key) => key !== "expectedUpdatedAt").length > 0,
    { message: "Provide at least one field to update" },
  );

const dateRangeRefinement = (data: { from?: string; to?: string }) => {
  if (data.from && data.to) return data.from <= data.to;
  return true;
};

export const expenseSummaryQuerySchema = z
  .object({
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    eventId: objectIdSchema.optional(),
    vendorId: objectIdSchema.optional(),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
  })
  .refine(dateRangeRefinement, {
    path: ["to"],
    message: "End date must be on or after start date",
  });

export const listExpensesQuerySchema = z
  .object({
    page: positiveInt("Page", 1, 100_000),
    limit: positiveInt("Limit", 20, 100),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    eventId: objectIdSchema.optional(),
    vendorId: objectIdSchema.optional(),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
  })
  .refine(dateRangeRefinement, {
    path: ["to"],
    message: "End date must be on or after start date",
  });

export type CreateExpenseInput = z.output<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.output<typeof updateExpenseSchema>;
export type ExpenseSummaryQuery = z.output<typeof expenseSummaryQuerySchema>;
export type ListExpensesQuery = z.output<typeof listExpensesQuerySchema>;
