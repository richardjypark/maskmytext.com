// Turns the results of run.mjs into Markdown tables.
import { compare, median, summary } from "./stats.mjs";

const digits = (n) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));
const time = (ms) => (ms < 1 ? `${digits(ms * 1000)} µs` : `${digits(ms)} ms`);
const count = (n) => n.toLocaleString("en");
const mebibytes = (n) => `${digits(n / 2 ** 20)} MiB`;
const table = (head, rows) =>
  [head, head.map((_, i) => (i ? "---:" : "---")), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

/** The workloads whose memory gets a table of its own. The details have it for all of them. */
const PEAKS = [
  "mask, 100 B, 10 words", "mask, 100 B, 1,000 words", "mask, 1 MB, 10 words", "mask, 1 MB, 1,000 words",
  "mask, 10 MB, 10 words", "fields, 10 MB, 10 words", "decode, 10 MB, 10 words",
];

/** How `mine` does against `other`: "3.1× faster", with the 95% interval of the ratio, or "tie". */
function against(mine, other, { long = false } = {}) {
  const { ratio, interval: [low, high], verdict } = compare(mine, other);
  if (verdict === "tie") return long ? `tie (${digits(low)}–${digits(high)}×)` : "tie";
  const [r, a, b] = verdict === "faster" ? [ratio, low, high] : [1 / ratio, 1 / high, 1 / low];
  return long ? `${digits(r)}× ${verdict} (${digits(a)}–${digits(b)})` : `${digits(r)}× ${verdict}`;
}

function timings(results, builds) {
  const at = (id) => builds.indexOf(id);
  const rivals = ["R0", "R1", "R2"].filter((id) => builds.includes(id));
  return table(
    ["Workload", ...builds, ...rivals.map((id) => `B0 vs ${id}`)],
    results.map(({ id, samples }) => [
      id,
      ...samples.map((s) => time(median(s))),
      ...rivals.map((rival) => against(samples[at("B0")], samples[at(rival)])),
    ]),
  );
}

export function report(results) {
  const { machine, builds, sizes, workloads, steps, startup, browser, buildTimes } = results;
  const ids = builds.map((b) => b.id);
  const out = [];
  const section = (title, ...parts) => out.push(`### ${title}`, ...parts);

  section("Machine and tools", table(["", ""], Object.entries(machine).map(([name, value]) => [name, value])).replace("---:", "---"));

  section("Size", table(
    ["Build", "What it is", "Raw", "`gzip -9`", "Brotli 11", "SHA-256"],
    sizes.map(({ id, about, raw, gzip, brotli, hash }) => [id, about, count(raw), count(gzip), count(brotli), `\`${hash}\``]),
  ).replace("| --- | ---: |", "| --- | --- |"));

  for (const group of new Set(workloads.map((w) => w.group))) section(`Time per call: ${group}`, timings(workloads.filter((w) => w.group === group), ids));
  if (steps) section("Where the time goes", timings(steps, ids));
  section("Peak WebAssembly memory", table(
    ["Workload", ...ids],
    workloads.filter(({ id }) => PEAKS.includes(id)).map(({ id, memory }) => [id, ...memory.map(mebibytes)]),
  ));

  section("Startup in Node", table(
    ["Build", "Compile and instantiate", "p95", "To the first result", "p95", "Memory after it"],
    startup.map((samples, i) => {
      const [ready, first] = ["ready", "first"].map((key) => summary(samples.map((s) => s[key])));
      return [ids[i], time(ready.median), time(ready.p95), time(first.median), time(first.p95), mebibytes(samples[0].memory)];
    }),
  ));

  if (browser) {
    section(`Chromium ${browser.version}: the cores`, timings(browser.modules, browser.builds));
    const { builds: sites, visited, keystrokes } = browser.site;
    const blood = sites.indexOf("B0");
    const rivals = sites.filter((id) => id !== "B0");
    const beside = (compared) => rivals.map((id) => compared(sites.indexOf(id)));
    const times = (name, samples) => [
      name, ...samples.map((s) => time(median(s))), ...beside((i) => against(samples[blood], samples[i], { long: true })),
    ];
    const pick = (key) => visited.map((visits) => visits.map((v) => v[key]));
    const bytes = (name, counts) => {
      const sent = visited.map(([{ bytes }]) => Object.entries(bytes).reduce((sum, [path, n]) => sum + (counts(path) ? n : 0), 0));
      return [name, ...sent.map(count), ...beside((i) => `${digits(sent[i] / sent[blood])}× smaller`)];
    };
    section(`Chromium ${browser.version}: the whole site`, table(["", ...sites.map((id) => `Site with ${id}`), ...rivals.map((id) => `B0 vs ${id}`)], [
      times("From navigation to usable", pick("usable")),
      times("First keystroke, 100 B, 10 words", pick("typed")),
      ...keystrokes.map(({ size, samples }) => times(`Each later keystroke, ${size}, 10 words`, samples)),
      bytes("Downloaded by a first visit, bytes with gzip", () => true),
      bytes("of which WebAssembly", (path) => path.endsWith(".wasm")),
    ]));
  }

  if (buildTimes) {
    section("Build time", table(["", "Clean build", "After changing one line"], buildTimes.map(({ name, clean, changed }) => [
      name, ...[clean, changed].map((s) => `${digits(median(s))} s`),
    ])));
  }

  const details = [...workloads, ...(steps ?? [])].flatMap(({ id, samples, memory }) =>
    samples.map((s, i) => {
      const { median: middle, interval: [low, high], p95 } = summary(s);
      return [i ? "" : id, ids[i], time(middle), `${time(low)} – ${time(high)}`, time(p95), mebibytes(memory[i]), s.length];
    }),
  );
  out.push("<details>", "<summary>Every measurement: median, 95% interval, p95 and WebAssembly memory</summary>",
    table(["Workload", "Build", "Median", "95% interval", "p95", "Memory", "Samples"], details), "</details>");
  return out.join("\n\n");
}
