// Builds the text core again after every change to its source. Blood has no watch mode of its own.
import { spawnSync } from "node:child_process";
import { watch } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const build = () => spawnSync("pnpm", ["run", "wasm:build"], { cwd: at("../www/"), stdio: "inherit" });

let soon;
build();
watch(at("./src/"), () => {
  clearTimeout(soon);
  soon = setTimeout(build, 100);
});
