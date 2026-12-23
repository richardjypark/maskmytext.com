// The text core's JavaScript side: the same three functions, with the same behaviour at the boundary,
// that wasm-bindgen generated for the Rust core. Lone surrogates become U+FFFD on the way in, and a
// byte order mark survives on the way out.

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });

/** Added to every buffer, so that typing rarely needs a larger one. */
const SPARE = 65536;

/**
 * Wraps what `WebAssembly.instantiate` returns for the core.
 *
 * A call that fails throws and never returns its input as if it had been masked. What it left in
 * memory is unknown, so the next call gets a new instance.
 */
export function createCore({ module, instance }) {
  let core = begin(instance);
  let input, output; // Buffers in the core's memory, which every call reuses.

  function run(operation, text, words) {
    try {
      core ??= begin(new WebAssembly.Instance(module, {}));
      return call(core[operation], text, [...words].filter((word) => typeof word === "string"));
    } catch (error) {
      core = input = output = undefined;
      prepare();
      throw error;
    }
  }

  /** Starts the next instance in the background, because a page in Chrome before version 115 can't do it at once. */
  async function prepare() {
    try {
      const instance = await WebAssembly.instantiate(module, {});
      core ??= begin(instance);
    } catch {
      // The next call tries again and reports what is wrong.
    }
  }

  function call(operation, text, words) {
    const { at, list, end } = pack(text, words);
    output = reserve(output, end - list);
    for (;;) {
      const result = operation(at + list, end - list, at, list, output.at, output.size);
      const size = Number(BigInt.asUintN(64, result));
      // The core can grow its memory, which detaches earlier views of it.
      if (size <= output.size) return decoder.decode(new Uint8Array(core.memory.buffer, output.at, size));
      if (size >= 2 ** 32) throw new Error("The text core rejected its input.");
      output = reserve(output, size);
    }
  }

  /**
   * Writes the word list and then the text to the core's memory. In the list, each word follows its
   * size as a little-endian `u32`. Returns the address and where, from there, the list and the text end.
   */
  function pack(text, words) {
    // Enough if the text is ASCII. UTF-8 takes at most three bytes for each unit of a string.
    let size = words.reduce((size, word) => size + 4 + 3 * word.length, text.length);
    for (;;) {
      input = reserve(input, size);
      const bytes = new Uint8Array(core.memory.buffer, input.at, input.size);
      const sizes = new DataView(core.memory.buffer, input.at, input.size);
      let list = 0;
      for (const word of words) {
        const { written } = encoder.encodeInto(word, bytes.subarray(list + 4));
        sizes.setUint32(list, written, true);
        list += 4 + written;
      }
      const { read, written } = encoder.encodeInto(text, bytes.subarray(list));
      if (read === text.length) return { at: input.at, list, end: list + written };
      size = list + written + 3 * (text.length - read);
    }
  }

  /** `buffer`, or a larger one in its place if it holds fewer than `size` bytes. */
  function reserve(buffer, size) {
    if (buffer?.size >= size) return buffer;
    if (buffer) core.blood_free(buffer.at, buffer.size);
    const at = core.blood_alloc(size + SPARE, 16) >>> 0;
    if (at === 0) throw new Error("Not enough memory to process this text.");
    return { at, size: size + SPARE };
  }

  return {
    mask_text: (text, words) => run("mm_mask_text", text, words),
    mask_text_with_fields: (text, words) => run("mm_mask_text_with_fields", text, words),
    decode_obfuscated_text: (text, words) => run("mm_decode_obfuscated_text", text, words),
  };
}

/** The exports of a new instance, which Blood wants initialized once. */
function begin({ exports }) {
  exports.__wasm_call_ctors();
  return exports;
}
