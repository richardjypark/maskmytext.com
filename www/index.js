import * as core from "../blood/js/index.mjs";

export function maskText(text, maskWords, maskMode = "asterisks") {
  if (maskMode === "asterisks") {
    return core.mask_text(text, new Set(maskWords));
  }

  return core.mask_text_with_fields(text, new Set(maskWords));
}

export function decodeObfuscatedText(text, maskWords) {
  return core.decode_obfuscated_text(text, new Set(maskWords));
}
