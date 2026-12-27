import { z } from "zod";

// Stable CSPRNG invitation tokens are URL-safe base64url strings (32 bytes => 43 chars).
// Keep the upper bound generous for validation while rejecting control/whitespace/path chars.
export const guestInvitationTokenSchema = z
  .string()
  .min(16)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+$/);

export const emptyQuerySchema = z.object({}).strict();

export const submitRsvpSchema = z
  .object({
    status: z.enum(["ATTENDING", "NOT_ATTENDING"], {
      error: "Select whether you are attending or not attending",
    }),
    attendingCount: z
      .number()
      .int("Enter a whole number of guests")
      .min(0, "Guest count cannot be negative")
      .max(10000, "Guest count exceeds allowed limit"),
    expectedVersion: z.number().int().min(0).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === "ATTENDING" && data.attendingCount < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["attendingCount"],
        message: "Select at least 1 guest attending",
      });
    }
    if (data.status === "NOT_ATTENDING" && data.attendingCount !== 0) {
      ctx.addIssue({
        code: "custom",
        path: ["attendingCount"],
        message: "Attending count must be 0 when not attending",
      });
    }
  });

export type SubmitRsvpInput = z.output<typeof submitRsvpSchema>;
