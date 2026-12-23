// How long each toolchain takes to build the core, from nothing and after a small change. Works on copies.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SCRATCH, run } from "./builds.mjs";

const SIDES = [
  {
    name: "Rust (`wasm-pack build`)",
    from: "bench/rust/r0",
    parts: ["Cargo.toml", "Cargo.lock", "src"],
    env: (dir) => ({ CARGO_TARGET_DIR: join(dir, "target") }),
    built: ["target", "pkg"],
    build: ["wasm-pack", ["build"]],
    change: ["src/text_processor.rs", /regex for asterisks mode\. ?\d*/, (n) => `regex for asterisks mode. ${n}`],
  },
  {
    name: "Blood (`blood build`)",
    from: "blood",
    parts: ["package.blood", "package.lock", "src"],
    // Its own cache, which starts with nothing but the source of the dependency, as Rust's does.
    env: (dir) => ({ XDG_CACHE_HOME: join(dir, "cache") }),
    first: ["blood", ["pkg", "fetch"]],
    built: [".blood", "cache/blood/objs", "cache/blood/k2-std"],
    build: ["blood", ["build", ".", "--target", "wasm32-unknown-unknown", "--emit", "cdylib", "-o", "core.wasm"]],
    change: ["src/mask.blood", /const PREFIX: str = "FIELD_\d*"/, (n) => `const PREFIX: str = "FIELD_${n}"`],
  },
];

/** Seconds for each of `rounds` clean builds and for the rebuild after a change to one function's text. */
export function buildTimes(rounds) {
  const results = SIDES.map(({ name }) => ({ name, clean: [], changed: [] }));
  const dirs = SIDES.map((side, i) => {
    const dir = join(SCRATCH, "times", String(i));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const part of side.parts) cpSync(join(ROOT, side.from, part), join(dir, part), { recursive: true });
    if (side.first) run(...side.first, { cwd: dir, env: side.env(dir) });
    return dir;
  });
  for (let round = 1; round <= rounds; round++) {
    for (const [i, side] of SIDES.entries()) {
      const timed = () => {
        const from = performance.now();
        run(...side.build, { cwd: dirs[i], env: side.env(dirs[i]) });
        return (performance.now() - from) / 1000;
      };
      for (const path of side.built) rmSync(join(dirs[i], path), { recursive: true, force: true });
      results[i].clean.push(timed());
      const [file, pattern, replacement] = side.change;
      const path = join(dirs[i], file);
      const source = readFileSync(path, "utf8");
      if (!pattern.test(source)) throw new Error(`nothing to change in ${file}`);
      writeFileSync(path, source.replace(pattern, replacement(round)));
      results[i].changed.push(timed());
    }
  }
  return results;
}
