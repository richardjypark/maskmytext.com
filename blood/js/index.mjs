// The browser entry, in place of the package that wasm-pack generated for the Rust core.
import { createCore } from "./core.mjs";

const file = new URL("../dist/mask_my_text.wasm", import.meta.url);
// Safari only uses the preload in index.html for a request in this mode, and Chrome only with credentials.
const request = fetch(file, { mode: "no-cors", credentials: "include" });
const core = createCore(await WebAssembly.instantiateStreaming(request));

// Blood is young, and some browsers and phones were never tested. If the core gets this wrong in one of
// them, the page must not start, because it could show text that only looks masked.
const words = new Set(["secret", "m\u00FCller"]);
const start = "Nothing here needs hiding. ".repeat(4);
const text = `${start}M\u00DCLLER has a Secret.`;
const fields = `${start}FIELD_1_A has a FIELD_2_F.`;
if (
  core.mask_text(text, words) !== `${start}******* has a ******.` ||
  core.mask_text_with_fields(text, words) !== fields ||
  core.decode_obfuscated_text(fields, words) !== text
) {
  throw new Error("The text core gives wrong results in this browser.");
}

export const { mask_text, mask_text_with_fields, decode_obfuscated_text } = core;
