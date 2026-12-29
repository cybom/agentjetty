import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const chromiumOptions = process.env.BROWSER_PATH
  ? { executablePath: process.env.BROWSER_PATH }
  : { channel: process.platform === "win32" ? "msedge" : "chrome" };
const browser = await chromium.launch({ ...chromiumOptions, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: "en-US" });
  page.setDefaultTimeout(8500);
  let privateOrigin = "";
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:\/\//, (r) => {
    if (privateOrigin && new URL(r.request().url()).origin === privateOrigin) return r.continue();
    requests.push(r.request().url());
    return r.abort();
  });
  const url = pathToFileURL(resolve("docs/index.html")).href;
  await page.addInitScript({ path: require.resolve("axe-core/axe.min.js") });
  await page.goto(url);
  const shot = async (suffix) => {
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({
        path: resolve(process.env.SCREENSHOT_DIR, "agentjetty-" + suffix + ".png"),
        fullPage: false,
        animations: "disabled",
      });
  };
  const checkA11y = async () => {
    const failures = await page.evaluate(async () => {
      const { violations } = await window.axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa"],
      });
      return violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary.slice(0, 200)]),
      ]);
    });
    assert.deepEqual(failures, []);
  };
  const btn = (name) => page.getByRole("button", { name, exact: true });
  async function download(control) {
    const result = page.waitForEvent("download");
    await control.click();
    const file = await result;
    return { text: await readFile(await file.path(), "utf8"), name: file.suggestedFilename() };
  }
  await shot("desktop");
  await checkA11y();

  const heading = async (name) =>
    page.getByRole("heading", { name, exact: true }).first().waitFor({ state: "visible" });
  const nav = (name) => page.locator("nav").getByRole("button", { name, exact: true });
  const byName = (name) => page.getByLabel(name, { exact: true });
  const close = () => btn("Close").click();
  await heading("Experiments");
  await btn("Compare case 1 · Stayed correct").press("Enter");
  await heading("Compare predictions");
  await close();
  await btn("Scorecard").click();
  const card = await download(btn("JSON"));
  assert.equal(JSON.parse(card.text).gate.pass, true);
  assert.ok(!card.text.includes("invoice"));
  await btn("New experiment").click();
  await btn("Start run").click();
  await btn("Pause").click();
  await btn("Resume").click();
  await btn("Publish candidate").click();
  await btn("Publish now").click();
  await heading("Releases");
  assert.ok((await page.innerText("main")).includes("v1"));
  await checkA11y();
  await btn("Try live").click();
  await byName("Message").fill("My parcel has not left the depot.");
  await btn("Run prediction").click();
  await btn("Turn into test").waitFor();
  assert.equal(await page.innerText(".reply"), "Delivery");
  await checkA11y();
  await btn("Turn into test").click();
  await btn("Save test").click();
  await heading("Test cases");
  assert.equal(await page.locator(".dataset-grid.data-row").count(), 33);
  await checkA11y();
  await btn("Design tests").click();
  await btn("Suggest cases").click();
  await page.locator("dialog .presets button").first().click();
  await heading("Add test case");
  assert.equal(await page.locator("dialog select").count(), 1);
  await close();
  assert.equal(await page.locator(".dataset-grid.data-row").count(), 33);
  await btn("Import").click();
  await byName("JSON / JSONL").fill("not-json");
  await btn("Append cases").click();
  await page.getByRole("alert").waitFor();
  await close();
  await nav("Traces").click();
  await page.locator(".trace-grid.data-row").first().click();
  await heading("Request details");
  await close();
  await nav("App builder").click();
  await checkA11y();
  await byName("App name").fill("Dispatch <a>Demo</a>");
  await btn("Save draft").click();
  await btn("Export app").click();
  const blueprint = await download(btn("Download blueprint"));
  assert.equal(JSON.parse(blueprint.text).name, "Dispatch <a>Demo</a>");
  assert.equal(await page.locator(".crumb a").count(), 0);
  await btn("New app").click();
  await page.getByRole("button", { name: /Import app/ }).click();
  await byName("Choose an app file").setInputFiles({
    name: "app.jetty.json",
    mimeType: "application/json",
    buffer: Buffer.from(blueprint.text),
  });
  await btn("Create app").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await nav("Experiments").click();
  assert.equal(await page.locator(".blank").count(), 1);
  await nav("Models & setup").click();
  await checkA11y();
  await page.goto(url + "#zh");
  await page.reload();
  await heading("实验室");
  await btn("查看失败案例").waitFor();
  assert.equal(await page.innerText(".gate .badge"), "未通过");
  await checkA11y();

  for (const width of [1280, 1024, 810, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    assert.ok(dimensions[0] <= dimensions[1], "Horizontal overflow at " + width + " px");
    if (width === 390 || width === 1024) await shot(width);
  }

  // Exercise the packaged local frontend with a separate, temporary in-memory service.
  const { Studio, offlineOnly, seed } = await import("../src/core/studio.ts");
  const { SqliteRepository } = await import("../src/server/sqlite.ts");
  const { makeServer } = await import("../src/server/http.ts");
  const { builtin } = await import("../src/core/types.ts");
  const repo = new SqliteRepository(":memory:");
  const local = new Studio(repo, offlineOnly, [builtin], "local");
  await seed(local);
  const token = crypto.randomUUID();
  const server = makeServer(local, token);
  try {
    await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
    privateOrigin = "http://127.0.0.1:" + server.address().port;
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.goto(privateOrigin + "/");
    await heading("Experiments");
    await page.getByText("Saved to SQLite", { exact: true }).waitFor();
    await btn("Publish candidate").click();
    await btn("Publish now").click();
    await heading("Releases");
    const id = repo.projects()[0].id;
    const response = await fetch(privateOrigin + "/v1/apps/" + id + "/predict", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ input: "I need to reset my password." }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.version, 1);
    assert.equal(result.answer, "Account");
    await page.reload();
    await nav("Traces").click();
    await page.getByText("I need to reset my password.", { exact: true }).waitFor();
    await nav("Releases").click();
    await btn("Stop").click();
    await btn("Stop serving").click();
    await btn("Activate").click();
    await page.locator("dialog").getByRole("button", { name: "Activate", exact: true }).click();
    await btn("Try live").waitFor();
  } finally {
    await local.stop();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    repo.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log(
    "Browser workflows, offline operation, responsive widths and automated accessibility checks passed.",
  );
} finally {
  await browser.close();
}
