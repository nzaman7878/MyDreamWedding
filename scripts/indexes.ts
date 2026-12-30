import mongoose from "mongoose";
import { verifyIndexes } from "../src/server/db/indexes";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required");
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
  const count = await verifyIndexes(process.argv.includes("--apply"));
  console.log(`Verified indexes on ${count} collections.`);
}

main().catch((error: unknown) => {
  // Driver messages can contain connection details or duplicate values.
  console.error(error instanceof Error && /^(Missing indexes on |MONGODB_URI is required)/.test(error.message)
    ? error.message : "Index check failed. Check connectivity, permissions and index conflicts.");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
