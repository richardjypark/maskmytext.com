// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createCore } from "../../../blood/js/core.mjs";
import { readCases } from "../../../parity/golden.mjs";
import { createWordList } from "./word-list.js";

// Texts from before the numbers were saved must still decode. For a set of words, the core gives those numbers.
it("the words of every recorded list get the numbers that they always had", async () => {
  const wasm = readFileSync(new URL("../../../blood/dist/mask_my_text.wasm", import.meta.url));
  const core = createCore(await WebAssembly.instantiate(wasm));
  // Nobody can type half of a surrogate pair, which some of the recorded words have.
  const typed = (words) => words.filter((word) => typeof word === "string").map((word) => word.toWellFormed());
  const lists = new Set(readCases().map(({ words }) => JSON.stringify(typed(words))));
  expect(lists.size).toBeGreaterThan(1000);
  const bar = "\u{10FFFF}"; // No word has this one.

  for (const saved of lists) {
    vi.stubGlobal("localStorage", { getItem: () => saved });
    const list = createWordList();
    list.load();
    const fields = list.words().map((_, i) => `FIELD_${i + 1}`).join(bar);
    const names = (words) => core.decode_obfuscated_text(fields, words).split(bar);
    const old = names(new Set(list.words()));
    // Words that differ only in case had one number, so there are fewer of the old ones.
    const known = old.filter((name) => !name.startsWith("FIELD_"));
    expect(names(list.byNumber()).slice(0, known.length)).toEqual(known);
    expect(old.slice(known.length).every((name) => name.startsWith("FIELD_"))).toBe(true);
  }
});
