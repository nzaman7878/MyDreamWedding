import { z } from "zod";

// Stable CSPRNG invitation tokens are URL-safe base64url strings (32 bytes => 43 chars).
// Keep the upper bound generous for validation while rejecting control/whitespace/path chars.
export const guestInvitationTokenSchema = z
  .string()
  .min(16)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+$/);
