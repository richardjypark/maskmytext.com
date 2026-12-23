// The builds that are compared, and how each is made.
//
//   node bench/builds.mjs [ID...]     makes all of them, or the ones named, in bench/out/
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const OUT = join(ROOT, "bench/out");

/** For what the compilers leave behind, which is too large for the repository's folder. */
export const SCRATCH = join(homedir(), ".cache/maskmytext-bench");

const FAST = {
  CARGO_PROFILE_RELEASE_OPT_LEVEL: "3",
  CARGO_PROFILE_RELEASE_LTO: "fat",
  CARGO_PROFILE_RELEASE_CODEGEN_UNITS: "1",
  CARGO_PROFILE_RELEASE_PANIC: "abort",
  RUSTFLAGS: "-C target-feature=+simd128",
};
const TARGET = ["--target", "wasm32-unknown-unknown", "--emit", "cdylib"];

/** The builds with `sizeOnly` are weighed but not timed. */
export const BUILDS = [
  { id: "R0", about: "Rust as shipped", crate: "bench/rust/r0" },
  { id: "R1", about: "Rust, built for speed", crate: "bench/rust/r0", env: FAST },
  { id: "R2", about: "R1 with Blood's algorithm", crate: "bench/rust/r2", env: FAST },
  { id: "R2z", about: "R2, built for size", crate: "bench/rust/r2", env: { ...FAST, CARGO_PROFILE_RELEASE_OPT_LEVEL: "z", RUSTFLAGS: "" }, sizeOnly: true },
  { id: "B0", about: "Blood, default build", flags: [] },
  { id: "B1", about: "Blood, `--opt z`", flags: ["--opt", "z"] },
  { id: "B0n", about: "B0 without SIMD", flags: [], env: { BLOOD_CPU: "-mno-simd128" } },
].map((build) => ({ ...build, core: build.crate ? `rust:${OUT}/${build.id}` : `blood:${OUT}/${build.id}.wasm` }));

export function run(command, args, { cwd = ROOT, env = {} } = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(RUSTFLAGS|CARGO_PROFILE_|BLOOD_CPU)/.test(name)));
  const path = `${join(homedir(), ".blood/bin")}:${process.env.PATH}`;
  return execFileSync(command, args, { cwd, env: { ...clean, PATH: path, ...env }, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
}

/** `wasm-pack` optimizes what it builds with a copy of `wasm-opt` that it keeps. The Blood builds get the same pass. */
export function wasmOpt() {
  const cache = join(homedir(), ".cache/.wasm-pack");
  const found = readdirSync(cache).find((name) => name.startsWith("wasm-opt-"));
  if (!found) throw new Error("wasm-pack has not downloaded wasm-opt yet: build R0 first");
  return join(cache, found, "bin/wasm-opt");
}

export function make(build) {
  if (build.crate) {
    const env = { ...build.env, CARGO_TARGET_DIR: join(SCRATCH, "target", build.id) };
    run("wasm-pack", ["build", "--release", "--out-dir", join(OUT, build.id)], { cwd: join(ROOT, build.crate), env });
    return;
  }
  // Always from a clean copy: a compiler store with a history puts the same functions in another order.
  const copy = join(SCRATCH, "blood", build.id);
  rmSync(copy, { recursive: true, force: true });
  for (const part of ["package.blood", "package.lock", "src"]) cpSync(join(ROOT, "blood", part), join(copy, part), { recursive: true });
  run("blood", ["pkg", "fetch"], { cwd: copy });
  run("blood", ["build", ".", ...TARGET, ...build.flags, "-o", join(OUT, `${build.id}.raw.wasm`)], { cwd: copy, env: build.env });
  const features = ["--enable-simd", "--enable-bulk-memory", "--enable-sign-ext"];
  run(wasmOpt(), ["-O", ...features, join(OUT, `${build.id}.raw.wasm`), "-o", join(OUT, `${build.id}.wasm`)]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  const wanted = process.argv.slice(2);
  for (const build of BUILDS) {
    if (wanted.length && !wanted.includes(build.id)) continue;
    const start = performance.now();
    make(build);
    console.log(`${build.id.padEnd(4)} ${((performance.now() - start) / 1000).toFixed(1)} s  ${build.about}`);
  }
}
