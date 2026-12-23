const { existsSync, readFileSync, readdirSync } = require("node:fs");
const { createServer } = require("node:http");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const DIST = path.join(__dirname, "../dist");
const TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

/** The file `name` of the current build, if it has one. */
function current(name) {
  const file = path.join(DIST, name);
  return existsSync(file) ? readFileSync(file) : undefined;
}

/**
 * Starts a server that answers with what `site.read(name)` returns. Its files are never in the browser's
 * own cache, as when that has expired, so only the service worker can have saved them. Another `caching`
 * header changes that.
 */
async function serve(site, caching = "no-store") {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const name = pathname === "/" ? "index.html" : pathname.slice(1);
    const body = site.read(name);
    if (body === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": TYPES[path.extname(name)], "cache-control": caching });
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, "localhost", resolve));
  return server;
}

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

test("a page that can't start after a deployment comes back by itself", async ({ page }) => {
  // Until 17 February 2026, the service worker answered with scripts that it had saved, but it didn't save
  // the text core that they load.
  const core = readdirSync(DIST).find((name) => name.endsWith(".wasm"));
  const older = {
    "older.wasm": current(core),
    "app-init.js": String(current("app-init.js")).replace(core, "older.wasm"),
    "service-worker.js": `
      self.addEventListener("install", (event) => {
        const files = ["/", "/bootstrap.js", "/app-init.js"];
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
