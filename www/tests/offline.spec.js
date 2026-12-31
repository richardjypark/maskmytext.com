const { readdirSync } = require("node:fs");
const { test, expect } = require("@playwright/test");
const { DIST, current, serve } = require("./serve.js");

async function expectMasking(page) {
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
  await page.fill("#mask-words-input", "secret");
  await page.keyboard.press("Enter");
  await page.fill("#input", "my secret value");
  await expect(page.locator("#output")).toHaveText("my ****** value");
}

test("loads and masks offline after a single visit", async ({ page }) => {
  const server = await serve({ read: current });
  await page.goto(`http://localhost:${server.address().port}/`);
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
  await page.evaluate(() => navigator.serviceWorker.ready);

  server.close();
  server.closeAllConnections();
  await page.reload();
  await expectMasking(page);
});

test("right after a deployment, the page and its scripts are all new", async ({ page }) => {
  const site = { read: current };
  const server = await serve(site, "max-age=600"); // As on GitHub Pages: no need to ask again for 10 minutes.
  const url = `http://localhost:${server.address().port}/`;
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  const scripts = ["bootstrap.js", "app-init.js"];
  site.read = (name) => {
    if (name === "index.html") return String(current(name)).replace("<html", "<html data-new");
    return scripts.includes(name) ? `(self.newScripts ??= []).push("${name}");${current(name)}` : current(name);
  };
  await page.goto("about:blank");
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
  await expect(page.locator("html")).toHaveAttribute("data-new");
  expect(await page.evaluate(() => self.newScripts)).toEqual(scripts);
  server.close();
  server.closeAllConnections();
});

test("right after a deployment, the page has its own stylesheet and not the saved one", async ({ page }) => {
  const [, sheet] = /href="\.\/(styles\/.+?)"/.exec(current("index.html"));
  // An older version with another stylesheet, which has another name only if its name has a hash.
  const olderSheet = sheet.replace(/\.[0-9a-f]+\.css$/, ".older.css");
  const older = (name) => {
    if (name === olderSheet) return "html { --older: 1 }";
    if (name === "index.html") return String(current(name)).replace(sheet, olderSheet);
    if (name !== "service-worker.js") return current(name);
    const [entry] = new RegExp(`\\["${sheet}","[^"]*"\\]`).exec(current(name));
    return String(current(name)).replace(entry, JSON.stringify([olderSheet, ""]));
  };
  const site = { read: older };
  const server = await serve(site);
  const url = `http://localhost:${server.address().port}/`;
  const olderStyle = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--older").trim());
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  expect(await olderStyle()).toBe("1");

  site.read = current;
  await page.goto("about:blank");
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
  expect(await olderStyle()).toBe("");
  await expect(page.locator("#init-warning")).toBeHidden();
  server.close();
  server.closeAllConnections();
});

test.describe("when a new version takes over", () => {
  /** The current build as the version "next". */
  function next(name) {
    const [, version] = /data-version="(.+?)"/.exec(current("index.html"));
    return /\.(html|js)$/.test(name) ? String(current(name)).replaceAll(version, "next") : current(name);
  }

  /** Opens the current version, puts the next one on the server, and returns what to do at the end. */
  async function visitThenDeploy(page) {
    const site = { read: current };
    const server = await serve(site);
    await page.goto(`http://localhost:${server.address().port}/`);
    await expect(page.locator("html")).toHaveClass(/js-loaded/);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    site.read = next;
    return () => {
      server.close();
      server.closeAllConnections();
    };
  }

  const update = (page) => page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()));

  /** Waits until the next version is in charge and has had the time to reload pages that couldn't start. */
  async function expectTakeover(page) {
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(["next"]);
    await page.waitForTimeout(2000);
  }

  test("a page without typed text gets it at once", async ({ page }) => {
    const close = await visitThenDeploy(page);
    await update(page).catch(() => {}); // The page can reload before it answers.
    await expect(page.locator("html")).toHaveAttribute("data-version", "next");
    close();
  });

  test("typed text stays until the visitor updates", async ({ page }) => {
    const close = await visitThenDeploy(page);
    await expectMasking(page);
    await update(page);
    await expect(page.locator("#update-toast")).toHaveClass(/show/);
    await expectTakeover(page);
    await expect(page.locator("#input")).toHaveValue("my secret value");
    await page.fill("#input", "another secret");
    await expect(page.locator("#output")).toHaveText("another ******");

    await page.click("#update-now");
    await expect(page.locator("html")).toHaveAttribute("data-version", "next");
    close();
  });

  test("a page that is already new stays as it is", async ({ page }) => {
    const close = await visitThenDeploy(page);
    const url = page.url();
    await page.goto("about:blank");
    let loads = 0;
    page.on("framenavigated", () => loads++);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-version", "next");
    await update(page);
    await expectTakeover(page);
    expect(loads).toBe(1);
    await expect(page.locator("#update-toast")).not.toHaveClass(/show/);
    close();
  });
});

test("a page that can't start after a deployment comes back by itself", async ({ page }) => {
  // Until 17 February 2026, the service worker answered with scripts that it had saved, but it saved another
  // copy of the text core than the one that they load.
  const core = readdirSync(DIST).find((name) => name.endsWith(".wasm"));
  const older = {
    "older.wasm": current(core),
    "pkg/mask_my_text_bg.wasm": current(core),
    "app-init.js": String(current("app-init.js")).replace(core, "older.wasm"),
    "service-worker.js": `
      self.addEventListener("install", (event) => {
        const files = ["/", "/bootstrap.js", "/app-init.js", "/pkg/mask_my_text_bg.wasm"];
        event.waitUntil(caches.open("older").then((cache) => cache.addAll(files)));
        self.skipWaiting();
      });
      self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
      self.addEventListener("fetch", (event) => {
        const saved = event.request.mode === "navigate" ? undefined : caches.match(event.request);
        event.respondWith(Promise.resolve(saved).then((response) => response ?? fetch(event.request)));
      });`,
  };
  const site = { read: (name) => older[name] ?? current(name) };
  const server = await serve(site);
  await page.goto(`http://localhost:${server.address().port}/`);
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  site.read = current;
  await page.reload();
  await expect(page.locator("#init-warning")).toBeVisible();
  // This takes about four seconds: the browser waits before it looks for a new worker and puts it in charge.
  await expect(page.locator("#init-warning")).toBeHidden({ timeout: 30000 });
  await expectMasking(page);
  expect(await page.evaluate(() => caches.keys())).not.toContain("older");
  server.close();
  server.closeAllConnections();
});
