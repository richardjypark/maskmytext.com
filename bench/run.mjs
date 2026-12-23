// Times the Rust and Blood builds of the text core.
//
//   node bench/run.mjs            everything, in about twelve minutes; puts the tables in bench/RESULTS.md
//   node bench/run.mjs --quick    the workloads that matter most, in about a minute; prints the tables
//
// Builds that are missing from bench/out/ are made first. --build makes all of them again. A full run that
// was interrupted carries on where it stopped, unless a build or any of the scripts has changed since.
import { fork } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, release, totalmem } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { brotliCompress } from "node:zlib";
import { wasmPath } from "../parity/builds.mjs";
import { browserRun, gzip, interleave } from "./browser.mjs";
import { buildTimes } from "./build-times.mjs";
import { BUILDS as ALL, OUT, ROOT, make, run, wasmOpt } from "./builds.mjs";
import { report } from "./report.mjs";
import { STEPS, WORKLOADS } from "./workloads.mjs";

const quick = process.argv.includes("--quick");
const BUILDS = ALL.filter((build) => !build.sizeOnly);
const log = (message) => console.error(`${new Date().toISOString().slice(11, 19)}  ${message}`);

/** The share of all cores that other programs use while this one waits. */
async function busy() {
  const read = () => readFileSync("/proc/stat", "utf8").split("\n")[0].split(/\s+/).slice(1).map(Number);
  const before = read();
  await sleep(2000);
  const spent = read().map((n, i) => n - before[i]);
  const total = spent.reduce((sum, n) => sum + n, 0);
  return `${((100 * (total - spent[3] - spent[4])) / total).toFixed(1)}%`;
}

function child(script, ...args) {
  const process = fork(join(ROOT, "bench", script), args, { execArgv: ["--expose-gc"] });
  let waiting;
  process.on("message", (message) => waiting.resolve(message));
  process.on("exit", (code) => waiting.reject(new Error(`${script} ${args.join(" ")} stopped with code ${code}`)));
  const answer = () => (waiting = Promise.withResolvers()).promise;
  return { answer, ask: (request) => (process.send(request), answer()), stop: () => process.disconnect() };
}

async function measure(workload, count) {
  const begin = async (build) => {
    const c = child("sample.mjs", build.core, workload.id);
    await c.answer();
    return { ...c, ...(await c.ask("warm")) };
  };
  const children = [];
  // The largest inputs one at a time, to need less memory at once.
  if (workload.heavy) for (const build of BUILDS) children.push(await begin(build));
  else children.push(...(await Promise.all(BUILDS.map(begin))));
  for (const [i, { hash }] of children.entries()) {
    if (hash !== children[0].hash) throw new Error(`${BUILDS[i].id} and ${BUILDS[0].id} disagree on "${workload.id}"`);
  }
  await sleep(100); // Lets the engines finish optimizing in the background.
  const samples = await interleave(children, count, (c) => c.ask("sample"));
  for (const c of children) c.stop();
  return { id: workload.id, group: workload.group, samples, memory: children.map((c) => c.memory) };
}

function machine() {
  const line = (...command) => run(command[0], command.slice(1)).trim().split("\n")[0];
  const governor = "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor";
  const changed = line("git", "status", "--porcelain") ? ", with uncommitted changes" : "";
  return {
    Date: new Date().toISOString().slice(0, 10),
    Commit: `${line("git", "rev-parse", "--short", "HEAD")}${changed}`,
    Processor: `${cpus()[0].model.trim()}, ${cpus().length} threads${existsSync(governor) ? `, "${readFileSync(governor, "utf8").trim()}" governor` : ""}`,
    Memory: `${(totalmem() / 2 ** 30).toFixed(1)} GiB`,
    System: `Linux ${release()}`,
    Node: `${process.version}, V8 ${process.versions.v8}`,
    Rust: `${line("rustc", "--version")}, ${line("wasm-pack", "--version")}`,
    Blood: `${line("blood", "--version")}, ${line("clang", "--version")}`,
    "wasm-opt": `${line(wasmOpt(), "--version")}, \`-O\` on every build`,
  };
}

const brotli = promisify(brotliCompress);

async function sizes() {
  const size = async ({ id, about }, file) => {
    const raw = readFileSync(file);
    const hash = createHash("sha256").update(raw).digest("hex").slice(0, 12);
    return { id, about, raw: raw.length, gzip: gzip(file).length, brotli: (await brotli(raw)).length, hash };
  };
  const raw = { id: "B0 raw", about: "B0 before `wasm-opt`, as the site uses it" };
  return Promise.all([...ALL.map((build) => size(build, wasmPath(build.core))), size(raw, join(OUT, "B0.raw.wasm"))]);
}

const started = performance.now();
mkdirSync(OUT, { recursive: true });
for (const build of ALL) {
  if (existsSync(wasmPath(build.core)) && !process.argv.includes("--build")) continue;
  log(`building ${build.id}`);
  make(build);
}

const results = { machine: machine(), builds: BUILDS.map(({ id, about }) => ({ id, about })), sizes: await sizes() };
const scripts = readdirSync(join(ROOT, "bench")).filter((name) => name.endsWith(".mjs")).map((name) => `bench/${name}`);
const state = createHash("sha256").update(JSON.stringify(results.sizes));
for (const path of ["blood/js/core.mjs", "parity/builds.mjs", ...scripts]) state.update(readFileSync(join(ROOT, path)));
const unfinished = join(OUT, `unfinished-${state.digest("hex").slice(0, 12)}.json`);
const saved = !quick && existsSync(unfinished) ? JSON.parse(readFileSync(unfinished, "utf8")) : {};

/** Measures one part of a run, or takes it from a run that was interrupted. */
async function part(name, measured) {
  if (!(name in saved)) {
    log(name);
    saved[name] = await measured();
    if (!quick) writeFileSync(unfinished, JSON.stringify(saved));
  }
  return saved[name];
}

const before = await part("other programs, before", busy);
if (!quick) results.buildTimes = await part("build times", () => buildTimes(3));
results.startup = await part("startup", () => interleave(BUILDS, quick ? 6 : 20, (build) => child("startup.mjs", build.core).answer()));
results.workloads = [];
for (const workload of WORKLOADS.filter((w) => w.key || !quick)) {
  results.workloads.push(await part(workload.id, () => measure(workload, quick ? 8 : workload.heavy ? 14 : 30)));
}
if (!quick) {
  results.steps = [];
  for (const step of STEPS) results.steps.push(await part(step.id, () => measure(step, 30)));
}
results.browser = await part("Chromium", () => browserRun({ quick }));
results.machine["Other programs' use of the processor"] = `${before} before the run, ${await part("other programs, after", busy)} after`;

writeFileSync(join(OUT, quick ? "quick.json" : "full.json"), JSON.stringify(results));
rmSync(unfinished, { force: true });
const tables = report(results);
if (quick) {
  console.log(tables);
} else {
  const path = join(ROOT, "bench/RESULTS.md");
  const [begin, end] = ["<!-- Written by run.mjs from here -->", "<!-- to here -->"];
  const old = existsSync(path) ? readFileSync(path, "utf8") : `# Results\n\n${begin}\n${end}\n`;
  writeFileSync(path, `${old.slice(0, old.indexOf(begin) + begin.length)}\n\n${tables}\n\n${old.slice(old.indexOf(end))}`);
}
log(`done in ${((performance.now() - started) / 60000).toFixed(1)} minutes`);
