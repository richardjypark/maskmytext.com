const { test, expect } = require("@playwright/test");

async function open(page) {
  await page.goto("/");
  await page.click('.mode-toggle[data-mode="field_numbers"]');
}

async function addWords(page, words) {
  await page.fill("#mask-words-input", words);
  await page.press("#mask-words-input", "Enter");
}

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

test("older texts still decode after the list has changed", async ({ page }) => {
  await open(page);
  await addWords(page, "Bob");
  await addWords(page, "Alice");
  await page.fill("#input", "Bob met Alice.");
  await expect(page.locator("#output")).toHaveText("FIELD_1_F met FIELD_2_F.");

  // The longest word had number 1 when the numbers weren't permanent.
  await addWords(page, "Christopher");
  await page.locator(".word-chip", { hasText: "Bob" }).getByRole("button").click();
  await page.fill("#input", "Bob met Alice and Christopher.");
  await expect(page.locator("#output")).toHaveText("Bob met FIELD_2_F and FIELD_3_F.");
  await page.fill("#decode-input", "FIELD_1_F met FIELD_2_F.");
  await expect(page.locator("#decode-output")).toHaveText("FIELD_1_F met Alice.");

  await page.reload();
  await page.fill("#decode-input", "FIELD_1_F met FIELD_2_F and FIELD_3_F.");
  await expect(page.locator("#decode-output")).toHaveText("FIELD_1_F met Alice and Christopher.");
  await expect(page.locator(".word-chip")).toHaveText([/Alice/, /Christopher/]);
});

test("names come back as the list spells them, also from fields that an AI model has rewritten", async ({ page }) => {
  await open(page);
  await addWords(page, "John Smith, Smith Jones, O'Brien");
  await page.fill("#input", "John\nSmith Jones met O\u2019Brien.");
  // "Smith Jones" is one letter longer than "John Smith", and they have five in common.
  await expect(page.locator("#output")).toHaveText("FIELD_2_F_C5_FIELD_1_F met FIELD_3_F.");
  await page.fill("#decode-input", "FIELD_2_F_C5_FIELD_1_F met FIELD\\_3\\_F, then field_3_f met FIELD_2_F.");
  await expect(page.locator("#decode-output")).toHaveText("John Smith Jones met O'Brien, then O'Brien met John Smith.");
});

test("all tabs have the same words with the same numbers", async ({ context, page }) => {
  const other = await context.newPage();
  await open(page);
  await open(other);
  await addWords(page, "Alice");
  await expect(other.locator(".word-chip")).toHaveText([/Alice/]);
  await addWords(other, "Christopher");
  await expect(page.locator(".word-chip")).toHaveText([/Alice/, /Christopher/]);
  for (const tab of [page, other]) {
    await tab.fill("#input", "Alice, Christopher, Bob");
    await expect(tab.locator("#output")).toHaveText("FIELD_1_F, FIELD_2_F, Bob");
  }

  // The browser may have put a page away while another one saved words. Then there was no event.
  await page.evaluate(() => {
    localStorage.setItem("maskWords", '["Bob"]');
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await expect(page.locator("#output")).toHaveText("Alice, Christopher, FIELD_1_F");
});
