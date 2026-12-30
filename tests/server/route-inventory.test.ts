// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("documented endpoint inventory matches the route handlers", () => {
  const routes = readdirSync("src/app/api", { recursive: true, encoding: "utf8" })
    .map(path => path.replaceAll("\\", "/"))
    .filter(path => path.endsWith("/route.ts"))
    .flatMap(path => {
      const code = readFileSync("src/app/api/" + path, "utf8");
      const url = "/api/" + path.replace("/route.ts", "").replace(/\[(\w+)\]/g, ":$1");
      return Array.from(code.matchAll(/export async function (\w+)\(/g), match => match[1] + " " + url);
    }).sort();
  const docs = readFileSync("docs/API_DESIGN.md", "utf8").split("# 106. Endpoint Inventory")[1]!.split("# 107.")[0]!;
  expect(docs.split(/\r?\n/).filter(line => /^[A-Z]+ \/api\//.test(line)).sort()).toEqual(routes);
});
