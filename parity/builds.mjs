// Loads a build of the text core in Node, through the same JavaScript the site uses.
//
//   rust:DIR     a wasm-pack package
//   blood:FILE   a WebAssembly file built from ../blood
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createCore } from "../blood/js/core.mjs";

export function wasmPath(build) {
  const [kind, path] = split(build);
  return kind === "rust" ? resolve(path, "mask_my_text_bg.wasm") : resolve(path);
}

/** The build's three functions, each taking `(text, Set)`. */
export const load = async (build) => (await (await prepare(build))()).api;

let copies = 0;

/** Reads a build's files, and returns what compiles and starts it, once. */
export async function prepare(build) {
  const [kind, path] = split(build);
  const bytes = await readFile(wasmPath(build));
  if (kind === "blood") {
    return async () => {
      const core = await WebAssembly.instantiate(bytes);
      return { api: createCore(core), memory: core.instance.exports.memory };
    };
  }
  // The package's own entry point imports the .wasm as a module, which only a bundler resolves. The query
  // gives each instance a copy of the glue, which goes on using the memory of the first one it is given.
  const glue = await import(`${pathToFileURL(join(resolve(path), "mask_my_text_bg.js"))}?${copies++}`);
  return async () => {
    const { instance } = await WebAssembly.instantiate(bytes, { "./mask_my_text_bg.js": glue });
    glue.__wbg_set_wasm(instance.exports);
    instance.exports.__wbindgen_start();
    return { api: glue, memory: instance.exports.memory };
  };
}

export const sha256 = async (build) => createHash("sha256").update(await readFile(wasmPath(build))).digest("hex");

function split(build) {
  const [, kind, path] = /^(rust|blood):(.+)$/.exec(build) ?? [];
  if (!kind) throw new Error(`unknown build "${build}": expected rust:DIR or blood:FILE`);
  return [kind, path];
}
