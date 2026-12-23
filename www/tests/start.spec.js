const { test, expect } = require("@playwright/test");
const { current, serve } = require("./serve.js");

test("asks for the text core together with the scripts, and only once", async ({ page }) => {
  // The core is still loading when app-init.js asks for it, and no cache can answer.
  const delays = { "bootstrap.js": 300, "app-init.js": 0, ".wasm": 1500 };
  const events = [];
  const server = await serve({
    async read(name) {
      const file = Object.keys(delays).find((end) => name.endsWith(end));
      if (file) {
        events.push(file);
        await new Promise((resolve) => setTimeout(resolve, delays[file]));
        events.push(`${file} answered`);
      }
      return name === "service-worker.js" ? undefined : current(name); // It would ask for every file again.
    },
  });
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.fill("#mask-words-input", "secret");
  await page.keyboard.press("Enter");
  await page.fill("#input", "my secret");
  await expect(page.locator("#output")).toHaveText("my ******");
  expect(events.splice(0, 2).sort()).toEqual([".wasm", "bootstrap.js"]);
  expect(events).toEqual(["bootstrap.js answered", "app-init.js", "app-init.js answered", ".wasm answered"]);
  server.close();
  server.closeAllConnections();
});

test("a dark page is dark before its scripts have loaded", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.route("**/bootstrap.js", () => {});
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
