import { z } from "zod";

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export function isValidObjectId(value: unknown): value is string {
  return typeof value === "string" && OBJECT_ID_PATTERN.test(value);
}

export const objectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_PATTERN, "Must be a valid ID");
