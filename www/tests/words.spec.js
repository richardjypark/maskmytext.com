const { test, expect } = require("@playwright/test");

for (const type of ["paste", "drop"]) {
  test(`a list with one word per line becomes separate words after a ${type}`, async ({ page }) => {
    await page.goto("/");
    await page.fill("#mask-words-input", "Dave, ");
    // Not every browser lets Playwright use the real clipboard.
    await page.locator("#mask-words-input").evaluate((input, type) => {
      const data = { getData: () => "Alice Smith\r\nBob\tCarol\r\n" };
      const event = new Event(type, { bubbles: true, cancelable: true });
      input.dispatchEvent(Object.assign(event, { clipboardData: data, dataTransfer: data }));
    }, type);
    await page.press("#mask-words-input", "Enter");
    await page.fill("#input", "Dave, Alice Smith, Bob and Carol");
    await expect(page.locator("#output")).toHaveText("****, ***********, *** and *****");
  });
}

test("all words are still there after a reload, however many and however long", async ({ page }) => {
  const token = "k7Qz".repeat(500);
  const names = Array.from({ length: 2000 }, (_, i) => `name${i}x`);
  await page.goto("/");
  await page.fill("#mask-words-input", [token, ...names].join());
  await page.keyboard.press("Enter");
  await page.reload();
  await page.fill("#input", `${token} name1999x`);
  await expect(page.locator("#output")).toHaveText(/^\*{2000} \*{9}$/);
  await expect(page.locator("#words-not-saved")).toBeHidden();
});

test("says so when the browser can't save the words", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    };
  });
  await page.goto("/");
  await page.fill("#input", "my secret");
  await expect(page.locator("#words-not-saved")).toBeHidden();
  await page.fill("#mask-words-input", "secret");
  await page.keyboard.press("Enter");
  await expect(page.locator("#words-not-saved")).toBeVisible();
  await expect(page.locator("#output")).toHaveText("my ******");
});

test("words that couldn't be saved stay when another tab saves its own", async ({ context, page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    };
  });
  await page.goto("/");
  await page.fill("#mask-words-input", "secret");
  await page.press("#mask-words-input", "Enter");
  await expect(page.locator("#words-not-saved")).toBeVisible();

  const other = await context.newPage();
  await other.goto("/");
  await page.evaluate(() => window.addEventListener("storage", () => (window.heard = true)));
  await other.fill("#mask-words-input", "other");
  await other.press("#mask-words-input", "Enter");
  await expect.poll(() => page.evaluate(() => window.heard)).toBe(true);
  await page.fill("#input", "my secret");
  await expect(page.locator("#output")).toHaveText("my ******");
});

test("the browser may not send texts or words to its maker's servers", async ({ page }) => {
  await page.goto("/");
  const allowed = await page.evaluate(() => {
    const fields = [...document.querySelectorAll("textarea, input")];
    const results = ["word-chips", "output", "decode-output"].map((id) => document.getElementById(id));
    return {
      fields: fields.length,
      spelling: fields.filter((field) => field.spellcheck).length,
      suggestions: fields.filter((field) => field.writingSuggestions === "true").length, // Firefox has none.
      translation: results.filter((result) => result.translate).length,
    };
  });
  expect(allowed).toEqual({ fields: 3, spelling: 0, suggestions: 0, translation: 0 });
});
