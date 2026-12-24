// The wrapper's own behaviour. What the core computes is checked by src/*_tests.blood and ../parity.
//
//   node --test blood/js/*.test.mjs   (build blood/dist/mask_my_text.wasm first, or name a file in MASK_WASM)
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createCore } from "./core.mjs";

const bytes = await readFile(process.env.MASK_WASM ?? new URL("../dist/mask_my_text.wasm", import.meta.url));
const start = () => WebAssembly.instantiate(bytes);

test("the module asks the page for nothing", async () => {
  const { module } = await start();
  assert.deepEqual(WebAssembly.Module.imports(module), []);
});

test("a result much longer than its input comes back whole", async () => {
  const core = createCore(await start());
  assert.equal(core.mask_text_with_fields("a".repeat(100_000), new Set(["a"])), "FIELD_1".repeat(100_000));
});

test("values that are not strings are not words", async () => {
  const core = createCore(await start());
  assert.equal(core.mask_text("1 null a", new Set([1, null, {}, "a"])), "1 null *");
  assert.equal(core.mask_text_with_fields("1 null a", new Set([1, null, {}, "a"])), "1 null FIELD_1");
  assert.equal(core.mask_text_with_fields("1 null a", [1, null, {}, "a"]), "1 null FIELD_4");
});

test("an array gives each word the number of its place, and a set the longest word the first number", async () => {
  const core = createCore(await start());
  assert.equal(core.mask_text("Bob, Alice", ["bob", "", "alice"]), "***, *****");
  assert.equal(core.mask_text_with_fields("Bob, Alice", ["bob", "", "alice"]), "FIELD_1_F, FIELD_3_F");
  assert.equal(core.decode_obfuscated_text("FIELD_1_F, FIELD_2, FIELD_3_F", ["bob", "", "alice"]), "Bob, FIELD_2, Alice");
  assert.equal(core.mask_text_with_fields("Bob, Alice", new Set(["bob", "", "alice"])), "FIELD_2_F, FIELD_1_F");
});

// Keyboards, web pages and file names on a Mac give the same letter in different forms.
test("letters with accents are hidden in each of their forms", async () => {
  const core = createCore(await start());
  const letters = Array.from({ length: 0x10000 }, (_, c) => String.fromCharCode(c)).filter((letter) => {
    const [apart, joined] = [letter.normalize("NFD"), letter.normalize("NFC")];
    // See ../tables.mjs for the ones that the core doesn't know.
    const unused = joined !== letter && ([...joined].length === 1 || /^\p{Mn}/u.test(letter));
    return apart !== letter && !unused && !apart.includes("\u0345");
  });
  assert.ok(letters.length > 12_000);
  const forms = [letters, ...["NFC", "NFD"].map((form) => letters.map((letter) => letter.normalize(form)))];
  for (const words of forms) {
    for (const text of forms) assert.equal(core.mask_text(text.join(" "), words).replace(/[* ]+/g, ""), "");
  }
});

test("a name is hidden with every kind of white space in it", async () => {
  const core = createCore(await start());
  const spaces = Array.from({ length: 0x10000 }, (_, c) => String.fromCharCode(c)).filter((c) => /\p{White_Space}/u.test(c));
  assert.equal(spaces.length, 25);
  for (const space of spaces) assert.match(core.mask_text(`John${space}Smith`, ["john smith"]), /^\*+$/);
});

test("an instance is initialized once", async () => {
  const { module, instance } = await start();
  let initialized = 0;
  const core = createCore({ module, instance: { exports: { ...instance.exports, __wasm_call_ctors: () => initialized++ } } });
  core.mask_text("a", new Set(["a"]));
  core.mask_text("a", new Set(["a"]));
  assert.equal(initialized, 1);
});

test("a trap throws, and the next call gets a new instance", async () => {
  const { module, instance } = await start();
  const broken = { ...instance.exports, mm_mask_text: () => { throw new WebAssembly.RuntimeError("unreachable"); } };
  const core = createCore({ module, instance: { exports: broken } });
  assert.throws(() => core.mask_text("a secret", new Set(["secret"])), WebAssembly.RuntimeError);
  assert.equal(core.mask_text("a secret", new Set(["secret"])), "a ******");
});

// A page in Chrome before version 115 can't start an instance of more than 4 KB at once.
test("after a trap, a browser that can only start instances in the background recovers", async (t) => {
  const { module, instance } = await start();
  const broken = { ...instance.exports, mm_mask_text: () => { throw new WebAssembly.RuntimeError("unreachable"); } };
  const core = createCore({ module, instance: { exports: broken } });
  t.mock.method(WebAssembly, "Instance", function () { throw new WebAssembly.CompileError("blocked"); });
  assert.throws(() => core.mask_text("a secret", new Set(["secret"])), WebAssembly.RuntimeError);
  assert.throws(() => core.mask_text("a secret", new Set(["secret"])), WebAssembly.CompileError);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(core.mask_text("a secret", new Set(["secret"])), "a ******");
});

// The Rust core ran out of stack at 8,000 fields in a row.
test("a long chain of fields decodes", async () => {
  const core = createCore(await start());
  assert.equal(core.decode_obfuscated_text("FIELD_1_".repeat(200_000), new Set(["a"])), "a_".repeat(200_000));
});

// The Rust core gave the text back unmasked when the list held more than about 200,000 letters.
test("a very long word list still masks", async () => {
  const core = createCore(await start());
  const words = Array.from({ length: 100_000 }, (_, i) => `w${i.toString(36).padStart(7, "x")}`);
  assert.equal(core.mask_text(`${words[0]} and ${words.at(-1)}`, new Set(words)), "******** and ********");
});

test("input the core rejects throws instead of coming back unmasked", async () => {
  const { module, instance } = await start();
  const rejecting = { ...instance.exports, mm_mask_text: () => -1n };
  const core = createCore({ module, instance: { exports: rejecting } });
  assert.throws(() => core.mask_text("a secret", new Set(["secret"])), /rejected/);
});

test("a long text comes back whole, however many bytes its letters take", async () => {
  for (const letter of ["x", "\u00E9", "\u7530", "\u{1F44D}"]) {
    const core = createCore(await start());
    const text = letter.repeat(200_000);
    assert.ok(core.mask_text(`${text}secret`, new Set(["secret"])) === `${text}******`, `cut off with ${letter}`);
  }
});

test("typing a long text takes little more memory than its last keystroke needs", async () => {
  for (const letters of ["secret ", "\u7530\u4E2D"]) {
    const typed = await start();
    const core = createCore(typed);
    const text = letters.repeat(100_000);
    for (let length = 0; length <= text.length; length += text.length / 100) core.mask_text(text.slice(0, length), new Set(["secret"]));
    const pasted = await start();
    createCore(pasted).mask_text(text, new Set(["secret"]));
    const [grown, needed] = [typed, pasted].map(({ instance }) => instance.exports.memory.buffer.byteLength);
    assert.ok(grown < 2 * needed, `${(grown / needed).toFixed(1)} times as much`);
  }
});

test("a large text takes about three times its size", async () => {
  // In, folded and out. Text that isn't ASCII needs a second, larger buffer for the way in.
  for (const [text, most] of [["a secret ".repeat(1_000_000), 3.3], ["\u7530".repeat(3_000_000), 4.5]]) {
    const { module, instance } = await start();
    createCore({ module, instance }).mask_text(text, new Set(["secret"]));
    const taken = instance.exports.memory.buffer.byteLength / Buffer.byteLength(text);
    assert.ok(taken < most, `${taken.toFixed(1)} times`);
  }
});

test("memory stays the same size over 10,000 mixed calls", async () => {
  const { module, instance } = await start();
  const core = createCore({ module, instance });
  const list = new Set(["secret", "Stra\u00DFe", "\u212A", "\u7530\u4E2D", "user", ""]);
  const many = new Set(Array.from({ length: 300 }, (_, i) => `name${i}`));
  const round = (i) => {
    const text = `User ${i}: SECRET stra\u00DFe \u{1F44D} k \u7530\u4E2D name${i % 300} `.repeat(1 + (i % 40));
    const masked = core.mask_text_with_fields(text, list);
    assert.equal(core.decode_obfuscated_text(masked, list), core.decode_obfuscated_text(core.mask_text_with_fields(text, list), list));
    core.mask_text(text, i % 50 ? list : many);
  };
  for (let i = 0; i < 500; i++) round(i);
  const settled = instance.exports.memory.buffer.byteLength;
  for (let i = 500; i < 2500; i++) round(i);
  assert.equal(instance.exports.memory.buffer.byteLength, settled);
});
