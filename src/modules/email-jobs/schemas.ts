import { z } from "zod";
import { objectIdSchema } from "@/server/validation/object-id";

const guestIdsSchema = z
  .array(objectIdSchema)
  .min(1, "Select at least one guest")
  .max(500, "At most 500 guests can be queued per batch")
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate guest IDs are not allowed");

export const campaignKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9._:-]+$/, "Use letters, numbers, dots, colons, dashes, or underscores only");

export const sendBulkInvitationsSchema = z
  .object({
    scope: z.enum(["ALL_UNSENT", "SELECTED"]),
    guestIds: guestIdsSchema.optional(),
    campaignKey: campaignKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.scope === "SELECTED" && (!data.guestIds || data.guestIds.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["guestIds"],
        message: "Provide guestIds when scope is SELECTED",
      });
    }
    if (data.scope === "ALL_UNSENT" && data.guestIds !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["guestIds"],
        message: "Omit guestIds when scope is ALL_UNSENT",
      });
    }
  });

export const sendBulkRemindersSchema = z
  .object({
    scope: z.enum(["ALL_PENDING_RSVP", "SELECTED"]),
    guestIds: guestIdsSchema.optional(),
    campaignKey: campaignKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.scope === "SELECTED" && (!data.guestIds || data.guestIds.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["guestIds"],
        message: "Provide guestIds when scope is SELECTED",
      });
    }
    if (data.scope === "ALL_PENDING_RSVP" && data.guestIds !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["guestIds"],
        message: "Omit guestIds when scope is ALL_PENDING_RSVP",
      });
    }
  });

export const batchIdSchema = z
  .string()
  .trim()
  .min(6, "Invalid batch ID")
  .max(120, "Invalid batch ID")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid batch ID");

export const sendSingleGuestEmailSchema = z
  .object({
    campaignKey: campaignKeySchema.optional(),
  })
  .strict()
  .optional();

export type SendBulkInvitationsInput = z.output<typeof sendBulkInvitationsSchema>;
export type SendBulkRemindersInput = z.output<typeof sendBulkRemindersSchema>;
