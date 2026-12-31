const { test, expect } = require("@playwright/test");

const LINE = "Dear secret, the rest of this line is ordinary text.\n";

async function open(page) {
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/js-loaded/);
}

test("the copy button gets its own text back after two clicks", async ({ page }) => {
  await page.addInitScript(() => {
    // Not every browser lets Playwright use the real clipboard.
    const clipboard = { writeText: async (text) => void (window.copied = text) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard });
  });
  await open(page);
  await page.fill("#input", "two\nlines\n");
  await page.click("#copy-btn");
  await expect(page.locator("#copy-btn")).toHaveText("Copied");
  await page.click("#copy-btn");
  await expect(page.locator("#copy-btn")).toHaveText("Copy");
  expect(await page.evaluate(() => window.copied)).toBe("two\nlines\n");
});

test("the keyboard doesn't reach buttons that aren't in view", async ({ page }) => {
  await open(page);
  for (const id of ["later-update", "update-now", "clear-data-btn"]) {
    const focused = await page.locator(`#${id}`).evaluate((button) => {
      button.focus();
      return document.activeElement === button;
    });
    expect(focused, id).toBe(false);
  }
});

test("Escape closes the settings", async ({ page }) => {
  await open(page);
  await page.click("#settings-btn");
  await expect(page.locator("#settings-popup")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#settings-popup")).toBeHidden();
  await expect(page.locator("#settings-btn")).toBeFocused();
});

test("clearing saved data leaves nothing behind", async ({ page }) => {
  await open(page);
  await page.click("#theme-toggle");
  await page.click('.mode-toggle[data-mode="field_numbers"]');
  await page.fill("#mask-words-input", "secret");
  await page.press("#mask-words-input", "Enter");
  await page.click("#settings-btn");
  await page.click("#clear-data-btn");
  await expect(page.locator(".word-chip")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-mask-mode", "asterisks");
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("a long text looks and copies as if it were in one piece", async ({ page, browserName }) => {
  await open(page);
  await page.fill("#mask-words-input", "secret");
  await page.press("#mask-words-input", "Enter");
  const text = `${LINE.repeat(300)}\n\n${LINE.repeat(300)}`;
  const masked = text.replaceAll("secret", "******");
  await page.fill("#input", text);
  const output = page.locator("#output");
  await expect.poll(() => output.evaluate((element) => element.textContent)).toBe(masked);
  expect(await output.locator(".text-block").count()).toBeGreaterThan(5);

  const heights = await output.evaluate((element) => {
    const height = () => {
      const blocks = [...element.children];
      for (const block of blocks) block.style.contentVisibility = "visible";
      return blocks.reduce((sum, block) => sum + block.getBoundingClientRect().height, 0);
    };
    const divided = height();
    const copy = document.createElement("div");
    copy.className = "text-block";
    copy.style.contentVisibility = "visible";
    copy.textContent = element.textContent;
    element.append(copy);
    const whole = copy.getBoundingClientRect().height;
    copy.remove();
    return { divided, whole };
  });
  expect(Math.abs(heights.divided - heights.whole)).toBeLessThan(1);

  const copied = await output.evaluate((element, webkit) => {
    element.focus();
    getSelection().selectAllChildren(element);
    if (webkit) {
      // There, the keys that Playwright presses don't copy.
      const clipboardData = new DataTransfer();
      element.dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }));
      return clipboardData.getData("text/plain");
    }
    document.addEventListener("copy", (event) => (window.copied = event.clipboardData.getData("text/plain")));
  }, browserName === "webkit");
  if (browserName === "webkit") {
    expect(copied).toBe(masked);
  } else {
    await page.keyboard.press("ControlOrMeta+C");
    expect(await page.evaluate(() => window.copied)).toBe(masked);
  }
});

test("nothing moves while the page starts, also with saved words", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium measures this.");
  await page.addInitScript(() => {
    localStorage.setItem("maskWords", JSON.stringify(Array.from({ length: 60 }, (_, i) => `saved word ${i}`)));
    localStorage.setItem("maskMode", "field_numbers");
    window.moved = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.moved += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await open(page);
  await expect(page.locator(".word-chip")).toHaveCount(60);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.moved)).toBeLessThan(0.01);
});
