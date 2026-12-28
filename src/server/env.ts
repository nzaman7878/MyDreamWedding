import "server-only";
import { z } from "zod";

const required = z.string().trim().min(1);
const secret = required.min(32);
const schema = z.object({
  MONGODB_URI: required.regex(/^mongodb(?:\+srv)?:\/\/[^\s/?]+(?:[/?]\S*)?$/),
  APP_URL: z.url({ protocol: /^https?$/ }).refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password && url.pathname === "/" &&
      !url.search && !url.hash;
  }),
  SESSION_SECRET: secret,
  TOKEN_HMAC_SECRET: secret,
  CRON_SECRET: secret,
  IMAGEKIT_PUBLIC_KEY: required,
  IMAGEKIT_PRIVATE_KEY: required,
  IMAGEKIT_URL_ENDPOINT: z.url({ protocol: /^https$/ }).refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password && !url.search && !url.hash;
  }),
  RESEND_API_KEY: required,
  EMAIL_FROM: z.email(),
  GOOGLE_PLACES_API_KEY: required,
});

// Validate on server use so static builds never need runtime credentials.
export function getServerEnv(source: Record<string, string | undefined> = process.env) {
  const result = schema.safeParse(source);
  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));
    throw new Error(`Missing or invalid server configuration: ${[...fields].join(", ")}`);
  }
  return Object.freeze(result.data);
}
