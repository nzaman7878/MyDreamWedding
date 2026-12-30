import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { spawn, execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { chromium } from "playwright";

const local = "C:/Program Files/MongoDB/Server/6.0/bin/mongod.exe";
const replica = await MongoMemoryReplSet.create({
  binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY || (existsSync(local) ? local : undefined) },
  replSet: { count: 1, storageEngine: "wiredTiger" },
});
const secret = () => randomBytes(32).toString("hex");
const port = String(randomInt(20000, 45000));
const origin = "http://127.0.0.1:" + port;
const env = {
  ...process.env, NODE_ENV: "production", APP_URL: origin, MONGODB_URI: replica.getUri("browser_smoke"),
  TOKEN_HMAC_SECRET: secret(), CRON_SECRET: secret(), SESSION_SECRET: secret(),
  IMAGEKIT_PUBLIC_KEY: "fixture", IMAGEKIT_PRIVATE_KEY: secret(), IMAGEKIT_URL_ENDPOINT: "https://images.invalid",
  RESEND_API_KEY: "fixture", EMAIL_FROM: "fixture@example.com",
};

let server, browser;
try {
  await promisify(execFile)(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/indexes.ts", "--apply"],
    { env, timeout: 60000, windowsHide: true });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
    { env, stdio: "inherit", windowsHide: true });
  for (let i = 0; i < 60; i++) {
    assert.equal(server.exitCode, null);
    if (await fetch(origin).then(r => r.ok).catch(() => false)) break;
    await delay(500);
  }
  browser = await chromium.launch({ channel: process.env.SMOKE_BROWSER || "chrome" });
  const page = await browser.newPage({ baseURL: origin, reducedMotion: "reduce" });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  async function submit(fields, destination) {
    for (const [name, value] of Object.entries(fields)) {
      await page.locator('input[name="' + name + '"]').fill(value);
    }
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(origin + destination);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Footer" }).getByRole("link");
  assert.ok(await links.evaluateAll(items => items.length > 0 && items.every(item => {
    const rect = item.getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44 && rect.right <= innerWidth;
  })), "Footer links must fit and be at least 44px");
  await page.goto("/signup", { waitUntil: "networkidle" });
  await submit({ name: "Aditi Rao", email: "smoke@example.com", password: secret() }, "/onboarding/create-wedding");
  await submit({ brideName: "Aditi", groomName: "Rohan", city: "Jaipur", state: "Rajasthan",
    weddingDate: (new Date().getUTCFullYear() + 1) + "-11-20" }, "/app");

  async function seed(path, data) {
    const result = await page.request.post("/api/" + path, { data, headers: { origin } });
    assert.equal(result.status(), 201, path);
    return (await result.json()).data;
  }
  const ceremony = await seed("events", { name: "Mehendi", type: "MEHENDI",
    startsAt: (new Date().getUTCFullYear() + 1) + "-11-18T10:30:00Z" });
  await seed("guests", { name: "Kavita & Arjun Sharma", maxGuests: 3,
    email: "family@example.com", invitedEventIds: [ceremony.id] });

  await seed("tasks", { title: "Confirm marigold arch", priority: "HIGH", eventId: ceremony.id });
  await seed("vendors", { name: "The Palace", category: "VENUE", totalAgreedCostPaise: 17500000, eventIds: [ceremony.id] });
  await seed("expenses", { title: "Palace venue booking", category: "VENUE",
    amountPaise: 15000000, expenseDate: "2026-12-10" });

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const suffix of ["", "/guests", "/tasks", "/events", "/vendors", "/expenses", "/photos",
      "/photos/qr", "/settings/members", "/settings/wedding", "/website", "/livestream"]) {
      const path = "/app" + suffix;
      const response = await page.goto(path);
      assert.equal(response.status(), 200, path);
      assert.equal(new URL(page.url()).pathname, path);
      await page.locator("main").first().waitFor();
      const overflow = await page.evaluate(async () => {
        await document.fonts.ready;
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      assert.ok(overflow <= 1, path + " overflows by " + overflow + "px at " + width);
      if (!suffix) {
        const firstEvent = await page.locator("main time").first().boundingBox();
        assert.ok(firstEvent && firstEvent.y + firstEvent.height <= 640, "First ceremony below the fold at " + width);
        await page.getByRole("link", { name: "View tasks" }).waitFor();
      }
      if (suffix === "/settings/members") {
        const fits = await page.locator("table").evaluateAll(tables => tables.length > 0 &&
          tables.every(table => table.scrollWidth <= table.parentElement.clientWidth + 1));
        assert.ok(fits, "Member controls require horizontal scrolling at " + width);
      }
      if (["/guests", "/expenses", "/tasks", "/vendors"].includes(suffix)) {
        const metrics = await page.locator("table").evaluate(table => ({
          top: table.getBoundingClientRect().top,
          overflow: table.scrollWidth - table.parentElement.clientWidth,
        }));
        assert.ok(metrics.top < 690, path + " records below viewport");
        assert.ok(metrics.overflow <= 1, path + " requires horizontal scrolling");
      }
      if (width === 320 && suffix === "/vendors") {
        const edit = await page.getByRole("button", { name: "Edit", exact: true }).boundingBox();
        assert.ok(edit && edit.y + edit.height <= 640, "First vendor action below the fold");
      }
      if (width === 390 && suffix === "/guests") {
        const share = page.getByRole("button", { name: "Share invitation for Kavita & Arjun Sharma", exact: true });
        await share.click();
        const sheet = page.getByRole("dialog", { name: /Share invitation/ });
        await sheet.waitFor();
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        assert.ok(await share.evaluate(element => element === document.activeElement));
        await page.goto(path + "?pending=1", { waitUntil: "networkidle" });
        await page.getByRole("button", { name: "Clear Filters" }).click();
        await page.waitForURL(origin + path);
        await page.reload();
        await share.waitFor();
        assert.equal(await page.getByRole("button", { name: "Clear Filters" }).count(), 0);
      }
      if (width === 390 && !suffix) {
        const open = page.getByRole("button", { name: "Open navigation menu" });
        await open.click();
        await page.getByRole("button", { name: "Close navigation menu" }).waitFor();
        assert.ok(await page.locator("#workspace-main").evaluate(element => element.inert));
        await page.keyboard.press("Shift+Tab");
        assert.ok(await page.getByRole("dialog").getByRole("button", { name: "Sign Out" })
          .evaluate(element => element === document.activeElement));
        await page.keyboard.press("Tab");
        assert.ok(await page.getByRole("dialog").evaluate(element => element.contains(document.activeElement)));
        await page.keyboard.press("Escape");
        await page.locator('button[aria-label="Open navigation menu"]:focus').waitFor();
      }
    }
    console.log("Workspace pages passed at", width);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server?.kill();
  await replica.stop();
}
