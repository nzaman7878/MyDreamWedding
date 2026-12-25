import "server-only";
import mongoose from "mongoose";
import { getServerEnv } from "../env";

const runtime = globalThis as typeof globalThis & {
  weddingMongo?: Promise<typeof mongoose>;
};

// Share the in-flight connection across concurrent requests and hot reloads.
export function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (!runtime.weddingMongo) {
    const { MONGODB_URI } = getServerEnv();
    runtime.weddingMongo = mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
      autoIndex: process.env.NODE_ENV !== "production",
    }).finally(() => {
      delete runtime.weddingMongo;
    });
  }
  return runtime.weddingMongo;
}
