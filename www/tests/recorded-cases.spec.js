const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { test, expect } = require("@playwright/test");

const ROOT = path.join(__dirname, "../..");

/**
 * The cases in parity/. Another process reads them, because Playwright 1.52 hangs in Node 24 when a test
 * loads an ES module.
 */
function readCases() {
  const golden = pathToFileURL(path.join(ROOT, "parity/golden.mjs"));
  const script = `import { readCases } from "${golden}"; process.stdout.write(JSON.stringify(readCases()));`;
  const options = { encoding: "utf8", maxBuffer: 2 ** 27 };
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "--eval", script], options));
}

/** Whether `result` is right. Of a large output, only the length and the hash are recorded. */
function isRight({ output, digest }, result) {
  if (!digest) return result === output;
  return result.length === digest.length && createHash("sha256").update(result).digest("hex") === digest.sha256;
}

// `pnpm run test:core` checks these cases in Node, which has the same engine as Chromium. The other browsers
// compile the text core with engines of their own.
test("the text core gives the recorded result for every case", async ({ page }) => {
  const cases = readCases();
  await page.route("**/blank", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.route("**/blood/**", (route) =>
    route.fulfill({ path: path.join(ROOT, new URL(route.request().url()).pathname) })
  );
  await page.goto("/blank");

  // As JSON, because half of a surrogate pair doesn't survive the way to the page otherwise.
  const results = await page.evaluate(async (json) => {
    const core = await import("/blood/js/index.mjs");
    return JSON.stringify(JSON.parse(json).map(([op, text, words]) => core[op](text, new Set(words))));
  }, JSON.stringify(cases.map(({ op, text, words }) => [op, text, words])));

  const wrong = JSON.parse(results).flatMap((result, i) => (isRight(cases[i], result) ? [] : [cases[i].id]));
  expect(wrong).toEqual([]);
});
