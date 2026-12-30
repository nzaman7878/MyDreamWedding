// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { verifyIndexes } from "../../src/server/db/indexes";
import { connectDB } from "../../src/server/db/mongoose";

vi.mock("server-only", () => ({}));
// Never allow the integration suite to read a developer's Atlas URI.
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({ MONGODB_URI: replica.getUri("wedding_test") }),
}));

let replica: MongoMemoryReplSet;

beforeAll(async () => {
  const localBinary = "C:/Program Files/MongoDB/Server/6.0/bin/mongod.exe";
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY ||
    (process.platform === "win32" && existsSync(localBinary) ? localBinary : undefined);
  replica = await MongoMemoryReplSet.create({
    binary: { systemBinary },
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replica?.stop();
}, 30_000);

test("a rejected connection can be retried and concurrent callers share one pool", async () => {
  const connect = vi.spyOn(mongoose, "connect");
  try {
    connect.mockRejectedValueOnce(new Error("offline"));
    await expect(connectDB()).rejects.toThrow("offline");
    const [first, second] = await Promise.all([connectDB(), connectDB()]);
    expect(first.connection).toBe(second.connection);
    expect((await connectDB()).connection.readyState).toBe(1);
    expect(connect).toHaveBeenCalledTimes(2);
  } finally {
    connect.mockRestore();
  }
}, 20_000);

test("release provisioning detects missing indexes and preserves custom indexes", async () => {
  const { connection } = await connectDB();
  connection.config.autoIndex = false;
  await expect(verifyIndexes()).rejects.toThrow("Missing indexes");
  expect(await verifyIndexes(true)).toBe(15);
  const memberships = connection.db!.collection("wedding_memberships");
  await memberships.createIndex({ custom: 1 });
  await memberships.dropIndex("userId_1");
  await expect(verifyIndexes()).rejects.toThrow("wedding_memberships");
  await verifyIndexes(true);
  expect(await memberships.indexExists("custom_1")).toBe(true);
  expect(await verifyIndexes()).toBe(15);
}, 30000);

test("a failed transaction rolls back a fixture insert", async () => {
  const { connection } = await connectDB();
  const records = await connection.db!.createCollection("rollback_probe");
  await expect(connection.transaction(async (session) => {
    await records.insertOne({ name: "temporary" }, { session });
    expect(await records.countDocuments({}, { session })).toBe(1);
    throw new Error("abort fixture");
  })).rejects.toThrow("abort fixture");
  expect(await records.countDocuments()).toBe(0);
}, 20_000);
