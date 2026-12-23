const { test, expect } = require("@playwright/test");

test("obfuscates words as fields and decodes them back", async ({ page }) => {
  const original = "Alice SMITH lives in the Straße, says alice.";

  await page.goto("/");
  await page.click('.mode-toggle[data-mode="field_numbers"]');
  await page.fill("#mask-words-input", "alice,smith,straße");
  await page.keyboard.press("Enter");
  await page.fill("#input", original);

  // "straße" is the longest word in UTF-8 bytes. The other two are equal, so they keep their order.
  const output = page.locator("#output");
  await expect(output).toHaveText("FIELD_2_F FIELD_3_A lives in the FIELD_1_F, says FIELD_2.");

  await page.fill("#decode-input", await output.textContent());
  await expect(page.locator("#decode-output")).toHaveText(original);
});
