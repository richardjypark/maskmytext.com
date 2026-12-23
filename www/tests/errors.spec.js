const { test, expect } = require("@playwright/test");

/** Lets `window.broken` make the text core's first instance "crash", or give the text back "unmasked". */
const breakable = () => {
  const start = WebAssembly.instantiateStreaming;
  WebAssembly.instantiateStreaming = async (...source) => {
    const { module, instance } = await start.apply(WebAssembly, source);
    const exports = { ...instance.exports };
    for (const name of Object.keys(exports).filter((name) => name.startsWith("mm_"))) {
      exports[name] = (...args) => {
        if (window.broken === "crash") throw new WebAssembly.RuntimeError("unreachable");
        if (window.broken === "unmasked") {
          const [text, size, out] = [...args.slice(0, 2), args.at(-2)];
          new Uint8Array(exports.memory.buffer).copyWithin(out, text, text + size);
          return BigInt(size);
        }
        return instance.exports[name](...args);
      };
    }
    return { module, instance: { exports } };
  };
};

test("says so when the text core can't load", async ({ page }) => {
  await page.route("**/*.wasm", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#init-warning")).toBeVisible();
});

// Only the script in index.html can do this, so this fails if the page's policy has the wrong hash for it.
test("says so when no other script loads", async ({ page }) => {
  await page.route("**/*.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#init-warning")).toBeVisible();
  await expect(page.locator("#input")).toBeVisible();
});

test("a slow start shows the page and a message, and then masks what was typed meanwhile", async ({ page }) => {
  let answer;
  const answered = new Promise((resolve) => (answer = resolve));
  await page.route("**/app-init.js", (route) => answered.then(() => route.continue()));
  await page.addInitScript(() => localStorage.setItem("maskWords", '["secret"]'));
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator("#init-warning")).toBeVisible();
  await page.fill("#input", "my secret value");
  await expect(page.locator("#output")).toBeEmpty();

  answer();
  await expect(page.locator("#output")).toHaveText("my ****** value");
  await expect(page.locator("#init-warning")).toBeHidden();
});

test("doesn't start with a text core that leaves words readable", async ({ page }) => {
  await page.addInitScript(breakable);
  await page.addInitScript(() => (window.broken = "unmasked"));
  await page.goto("/");
  await expect(page.locator("#init-warning")).toBeVisible();
  await page.fill("#input", "my secret value"); // The input shows after 2.5 seconds, started or not.
  await expect(page.locator("#output")).toBeEmpty();
});

test("a crash while masking shows an error, never the text, and the next change works", async ({ page }) => {
  await page.addInitScript(breakable);
  await page.goto("/");
  await expect(page.locator("#init-warning")).toBeHidden();
  await page.fill("#mask-words-input", "secret");
  await page.keyboard.press("Enter");
  await page.fill("#input", "a secret");
  await expect(page.locator("#output")).toHaveText("a ******");

  await page.evaluate(() => (window.broken = "crash"));
  await page.fill("#input", "my secret");
  await expect(page.locator("#output")).toHaveText("An error occurred while masking text.");
  await page.fill("#input", "my secret value");
  await expect(page.locator("#output")).toHaveText("my ****** value");
});

test("a crash while decoding shows an error, and the next change works", async ({ page }) => {
  await page.addInitScript(breakable);
  await page.goto("/");
  await page.click('.mode-toggle[data-mode="field_numbers"]');
  await page.fill("#mask-words-input", "secret");
  await page.keyboard.press("Enter");

  await page.evaluate(() => (window.broken = "crash"));
  await page.fill("#decode-input", "my FIELD_1");
  await expect(page.locator("#decode-output")).toHaveText("An error occurred while decoding text.");
  await page.fill("#decode-input", "my FIELD_1 value");
  await expect(page.locator("#decode-output")).toHaveText("my secret value");
});
