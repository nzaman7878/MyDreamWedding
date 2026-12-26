import { z } from "zod";
import { MEMBERSHIP_ROLES } from "@/modules/wedding/models";

export const inviteMemberSchema = z
  .object({
    email: z
      .string()
      .trim()
      .max(254, "Email address is too long")
      .pipe(z.email("Enter a valid email address")),
    role: z.enum(MEMBERSHIP_ROLES, {
      error: "Select Admin or Manager role",
    }),
  })
  .strict();

export const memberInvitationTokenSchema = z
  .string()
  .trim()
  .min(1, "Invitation token is required")
  .max(256, "Invalid invitation token");

export const updateMemberRoleSchema = z
  .object({
    role: z.enum(MEMBERSHIP_ROLES, {
      error: "Select Admin or Manager role",
    }),
  })
  .strict();

export type InviteMemberInput = z.output<typeof inviteMemberSchema>;
export type UpdateMemberRoleInput = z.output<typeof updateMemberRoleSchema>;
