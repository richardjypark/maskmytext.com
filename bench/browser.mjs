// The same comparison in Chromium: the key workloads, then the real site around each of three cores.
// Uses the browser that www/ tests with, or the one that CHROMIUM names.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { basename, extname, join } from "node:path";
import { BUILDS, OUT, ROOT, run } from "./builds.mjs";
import { WORKLOADS } from "./workloads.mjs";

const { chromium } = createRequire(join(ROOT, "www/package.json"))("@playwright/test");

const KEY = [
  "mask, 100 B, 10 words", "mask, 10 KB, 10 words", "mask, 1 MB, 10 words",
  "fields, 10 KB, 10 words", "decode, 10 KB, 10 words", "mask non-ASCII, 10 KB, 10 words",
];
const TYPES = {
  ".css": "text/css", ".html": "text/html", ".js": "text/javascript", ".json": "application/json",
  ".mjs": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".wasm": "application/wasm",
};

export const gzip = (file) => execFileSync("gzip", ["-9c", file], { maxBuffer: 2 ** 28 });

/**
 * Serves `root` as GitHub Pages does, with gzip, ten minutes in the browser's cache, and nothing but headers
 * for a file that the browser already has. Counts what it sends. /bench/ is always this folder, for the
 * timing loop.
 */
async function serve(root) {
  const sent = new Map();
  const cache = new Map();
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname === "/blank") return response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>bench</title>");
    const file = pathname.startsWith("/bench/") ? join(ROOT, pathname) : join(root, pathname === "/" ? "index.html" : pathname);
    if (!existsSync(file)) return response.writeHead(404).end();
    if (!cache.has(file)) {
      const body = extname(file) === ".png" ? readFileSync(file) : gzip(file);
      cache.set(file, { body, etag: `"${createHash("sha256").update(body).digest("hex")}"` });
    }
    const { body, etag } = cache.get(file);
    const headers = { "cache-control": "max-age=600", etag };
    if (request.headers["if-none-match"] === etag) return response.writeHead(304, headers).end();
    sent.set(pathname, (sent.get(pathname) ?? 0) + body.length);
    const encoding = extname(file) === ".png" ? {} : { "content-encoding": "gzip" };
    response.writeHead(200, { "content-type": TYPES[extname(file)], ...headers, ...encoding }).end(body);
  });
  await new Promise((resolve) => server.listen(0, "localhost", resolve));
  return { url: `http://localhost:${server.address().port}`, sent, close: () => (server.close(), server.closeAllConnections()) };
}

/** Runs in the page: loads one build and gets one workload ready. */
async function open([core, id]) {
  const { WORKLOADS } = await import("/bench/workloads.mjs");
  const { setUp } = await import("/bench/batch.mjs");
  const [, kind, path] = /^(\w+):(.*)$/.exec(core);
  let copies = 0;
  const start = async () => {
    if (kind === "blood") {
      const { createCore } = await import("/blood/js/core.mjs");
      const module = await WebAssembly.instantiateStreaming(fetch(path));
      return { api: createCore(module), memory: module.instance.exports.memory };
    }
    const glue = await import(`${path}/mask_my_text_bg.js?${copies++}`);
    const { instance } = await WebAssembly.instantiateStreaming(fetch(`${path}/mask_my_text_bg.wasm`), { "./mask_my_text_bg.js": glue });
    glue.__wbg_set_wasm(instance.exports);
    instance.exports.__wbindgen_start();
    return { api: glue, memory: instance.exports.memory };
  };
  const ready = await setUp(WORKLOADS.find((w) => w.id === id), start);
  window.sample = ready.sample;
  const result = ready.result();
  ready.warm();
  return result;
}

/** A, B, …, then …, B, A, `count` times in all. */
export async function interleave(items, count, step) {
  const samples = items.map(() => []);
  const order = [...items.keys()];
  for (let pass = 0; pass < count; pass++) {
    for (const i of pass % 2 ? order.toReversed() : order) samples[i].push(await step(items[i], pass));
  }
  return samples;
}

async function modules(browser, { samples, builds, workloads }) {
  const server = await serve(ROOT);
  const results = [];
  for (const id of workloads) {
    const pages = [];
    for (const build of builds) {
      const page = await browser.newPage();
      await page.goto(`${server.url}/blank`);
      pages.push({ page, result: await page.evaluate(open, [build.core.replace(ROOT, "/"), id]) });
    }
    if (pages.some(({ result }) => result !== pages[0].result)) throw new Error(`the builds disagree in the browser on "${id}"`);
    results.push({ id, samples: await interleave(pages, samples, ({ page }) => page.evaluate(() => window.sample())) });
    for (const { page } of pages) await page.close();
  }
  server.close();
  return results;
}

/** The last commit whose site has the Rust core. */
const RUST_SITE = "33e4a69";

/** Builds the site around the core of one build: for Blood a copy of www/, and for Rust the site as it was then. */
function buildSite(id) {
  const copy = join(OUT, "sites", id);
  const www = join(copy, "www");
  rmSync(copy, { recursive: true, force: true });
  mkdirSync(copy, { recursive: true });
  if (id.startsWith("B")) {
    const made = ["node_modules", "dist", "test-results"];
    cpSync(join(ROOT, "www"), www, { recursive: true, filter: (path) => !made.includes(basename(path)) });
    cpSync(join(ROOT, "blood/js"), join(copy, "blood/js"), { recursive: true });
    cpSync(join(OUT, `${id}.raw.wasm`), join(copy, "blood/dist/mask_my_text.wasm"));
  } else {
    run("git", ["archive", "--output", join(copy, "www.tar"), RUST_SITE, "www"]);
    run("tar", ["-xf", "www.tar"], { cwd: copy });
    cpSync(join(OUT, id), join(copy, "pkg"), { recursive: true });
  }
  symlinkSync(join(ROOT, "www/node_modules"), join(www, "node_modules"));
  run("node_modules/.bin/webpack", ["--config", "webpack.config.js"], { cwd: www, env: { NODE_ENV: "production", GITHUB_SHA: "benchmark" } });
  return join(www, "dist");
}

async function site(browser, { visits, samples }) {
  const builds = ["R0", "R2", "B0"];
  const servers = await Promise.all(builds.map((id) => serve(buildSite(id))));
  const words = WORKLOADS.find((w) => w.id === "mask, 100 B, 10 words").words.join(",");
  const texts = { "100 B": "mask, 100 B, 10 words", "10 KB": "mask, 10 KB, 10 words", "1 MB": "mask, 1 MB, 10 words" };
  const text = (id) => WORKLOADS.find((w) => w.id === id).text();

  // A first visit each time: a new context has no cache and no service worker.
  const visit = async ({ url, sent }) => {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      new MutationObserver(() => {
        if (document.documentElement?.classList.contains("js-loaded")) window.usableAt ??= performance.now();
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    const page = await context.newPage();
    sent.clear();
    await page.goto(url);
    await page.locator("html.js-loaded").waitFor({ state: "attached" });
    await page.fill("#mask-words-input", words);
    await page.keyboard.press("Enter");
    const first = await page.evaluate((value) => {
      const box = document.getElementById("input");
      box.value = value;
      const from = performance.now();
      box.dispatchEvent(new Event("input"));
      return { usable: window.usableAt, typed: performance.now() - from, output: document.getElementById("output").textContent };
    }, text(texts["100 B"]));
    await page.evaluate(() => navigator.serviceWorker.ready);
    return { context, page, first, bytes: Object.fromEntries(sent) };
  };

  const visited = await interleave(servers, visits, async (server) => {
    const { context, first, bytes } = await visit(server);
    await context.close();
    return { ...first, bytes };
  });
  if (new Set(visited.flat().map((v) => v.output)).size !== 1) throw new Error("the sites show different output");

  // Each input event masks the whole text again and shows the result, as a keystroke does.
  const open = await Promise.all(servers.map(async (server) => (await visit(server)).page));
  const keystrokes = [];
  for (const [size, id] of Object.entries(texts)) {
    for (const page of open) {
      await page.evaluate(async (value) => {
        const { timer } = await import("/bench/batch.mjs");
        const box = document.getElementById("input");
        const output = document.getElementById("output");
        box.value = value;
        const { warm, sample } = timer(() => (box.dispatchEvent(new Event("input")), output.textContent));
        window.sample = sample;
        warm();
      }, text(id));
    }
    keystrokes.push({ size, samples: await interleave(open, samples, (page) => page.evaluate(() => window.sample())) });
  }
  for (const page of open) await page.context().close();
  for (const server of servers) server.close();
  return { builds, visited, keystrokes };
}

export async function browserRun({ quick }) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    const builds = BUILDS.filter((build) => ["R0", "R1", "R2", "B0"].includes(build.id));
    return {
      version: browser.version(),
      builds: builds.map((build) => build.id),
      modules: await modules(browser, { samples: quick ? 6 : 14, builds, workloads: quick ? KEY.slice(0, 2) : KEY }),
      site: await site(browser, { visits: quick ? 4 : 14, samples: quick ? 6 : 14 }),
    };
  } finally {
    await browser.close();
  }
}
