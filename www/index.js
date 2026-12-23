import * as core from "../blood/js/index.mjs";

// In an array of words, a word's place is the number of its field, and `""` stands for a word that is gone. The
// words of a `Set` get numbers by their length.

export function maskText(text, maskWords, maskMode = "asterisks") {
  if (maskMode === "asterisks") {
    return core.mask_text(text, maskWords);
  }

  return core.mask_text_with_fields(text, maskWords);
}

export function decodeObfuscatedText(text, maskWords) {
  return core.decode_obfuscated_text(text, maskWords);
}
