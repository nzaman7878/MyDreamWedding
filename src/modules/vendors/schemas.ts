import { z } from "zod";
import { objectIdSchema } from "@/server/validation/object-id";
import { VENDOR_CATEGORIES } from "./models";

const PHONE_PATTERN = /^[0-9+\-().\s]+$/;

const clearableString = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .nullable()
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === null || value.length === 0) return null;
      return value;
    });

const clearableEmail = z
  .string()
  .trim()
  .max(254, "Email address is too long")
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    if (!z.email().safeParse(value).success) {
      ctx.addIssue({ code: "custom", message: "Enter a valid email address" });
      return z.NEVER;
    }
    return value;
  });

const clearablePhone = z
  .string()
  .trim()
  .max(40, "Phone number must be 40 characters or fewer")
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    if (!PHONE_PATTERN.test(value)) {
      ctx.addIssue({ code: "custom", message: "Use digits and common phone punctuation only" });
      return z.NEVER;
    }
    return value;
  });

const clearableWebsite = z
  .string()
  .trim()
  .max(500, "Website URL is too long")
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    if (!URL.canParse(value)) {
      ctx.addIssue({ code: "custom", message: "Enter a valid http(s) URL" });
      return z.NEVER;
    }
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      ctx.addIssue({ code: "custom", message: "Website must use http:// or https://" });
      return z.NEVER;
    }
    return parsed.toString();
  });

const eventIdsSchema = z
  .array(objectIdSchema)
  .max(100, "A vendor can be linked to at most 100 events")
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate events are not allowed");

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

export const createVendorSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Vendor name is required")
      .max(160, "Vendor name must be 160 characters or fewer"),
    category: z.enum(VENDOR_CATEGORIES, { error: "Select a valid vendor category" }),
    contactPerson: clearableString(120, "Contact person"),
    phone: clearablePhone,
    email: clearableEmail,
    address: clearableString(300, "Address"),
    website: clearableWebsite,
    totalAgreedCostPaise: z
      .number()
      .int("Amount must be an integer in paise")
      .min(0, "Agreed cost cannot be negative")
      .max(100_000_000_000, "Agreed cost exceeds allowed limit")
      .nullable()
      .optional(),
    eventIds: eventIdsSchema.optional().default([]),
    notes: clearableString(2000, "Notes"),
  })
  .strict();

export const updateVendorSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Vendor name is required")
      .max(160, "Vendor name must be 160 characters or fewer")
      .optional(),
    category: z.enum(VENDOR_CATEGORIES, { error: "Select a valid vendor category" }).optional(),
    contactPerson: clearableString(120, "Contact person"),
    phone: clearablePhone,
    email: clearableEmail,
    address: clearableString(300, "Address"),
    website: clearableWebsite,
    totalAgreedCostPaise: z
      .number()
      .int("Amount must be an integer in paise")
      .min(0, "Agreed cost cannot be negative")
      .max(100_000_000_000, "Agreed cost exceeds allowed limit")
      .nullable()
      .optional(),
    eventIds: eventIdsSchema.optional(),
    notes: clearableString(2000, "Notes"),
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).filter((key) => key !== "expectedUpdatedAt").length > 0,
    { message: "Provide at least one field to update" },
  );

export const listVendorsQuerySchema = z.object({
  page: positiveInt("Page", 1, 100_000),
  limit: positiveInt("Limit", 20, 100),
  category: z.enum(VENDOR_CATEGORIES).optional(),
  search: z.string().trim().max(120, "Search query must be 120 characters or fewer").optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export const discoverVendorsQuerySchema = z.object({
  category: z.enum(VENDOR_CATEGORIES, { error: "Select a valid vendor category" }).default("VENUE"),
  query: z.string().trim().max(120, "Search term must be 120 characters or fewer").optional(),
  location: z.string().trim().max(120, "Location must be 120 characters or fewer").optional(),
});

export const saveDiscoveredVendorSchema = z
  .object({
    externalPlaceId: z
      .string()
      .trim()
      .regex(/^osm:(node|way|relation):\d+$/, "Invalid OpenStreetMap place ID"),
    category: z.enum(VENDOR_CATEGORIES, { error: "Select a valid vendor category" }),
  })
  .strict();

export type CreateVendorInput = z.output<typeof createVendorSchema>;
export type UpdateVendorInput = z.output<typeof updateVendorSchema>;
export type ListVendorsQuery = z.output<typeof listVendorsQuerySchema>;
export type DiscoverVendorsQuery = z.output<typeof discoverVendorsQuerySchema>;
export type SaveDiscoveredVendorInput = z.output<typeof saveDiscoveredVendorSchema>;
