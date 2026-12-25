// @vitest-environment node
import { expect, test, vi } from "vitest";
import { getServerEnv } from "../../src/server/env";

vi.mock("server-only", () => ({}));

const valid = {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb+srv://example.invalid/wedding",
  APP_URL: "http://localhost:3000",
  SESSION_SECRET: "s".repeat(32),
  TOKEN_HMAC_SECRET: "t".repeat(32),
  CRON_SECRET: "c".repeat(32),
  R2_ACCOUNT_ID: "fixture",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "private",
  R2_BUCKET_NAME: "bucket",
  EMAIL_FROM: "test@example.com",
  RESEND_API_KEY: "mail",
  GOOGLE_PLACES_API_KEY: "places",
} as const;

test("only declared settings are returned", () => {
  expect(getServerEnv(valid)).not.toHaveProperty("NODE_ENV");
});

test("configuration errors identify fields without disclosing inputs", () => {
  expect(() => getServerEnv({
    ...valid, MONGODB_URI: "private-value", SESSION_SECRET: "", EMAIL_FROM: undefined,
  })).toThrow(/^Missing or invalid server configuration: MONGODB_URI, SESSION_SECRET, EMAIL_FROM$/);
});

test.each(["ftp://example.com", "https://user:pass@example.com", "invalid"])(
  "rejects invalid origins (%s)", (APP_URL) => {
    expect(() => getServerEnv({ ...valid, APP_URL })).toThrow(/APP_URL/);
  },
);
