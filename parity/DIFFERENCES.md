# Where the Blood core behaves differently

Blood replaced the Rust core in December 2026. The files here record what the Rust core gave for 8,485 calls (`corpus.jsonl.gz`) and for every Unicode character on its own (`scalars.json.gz`). The Blood core must give the same, except for the fixes below: `changes.jsonl` has the 352 calls and 99 characters that they change. To check:

```sh
node parity/check.mjs blood:blood/dist/mask_my_text.wasm
```

## Fixes: text that the Rust core left readable

- **Field mode hides every match.** With the word `secret`, the text `ſecret` (with the old long s) stayed as it was, because `ſ` and `s` match each other but have different lowercase forms. The same happened with the Greek final sigma, and with the micro sign and `μ`. Asterisk mode did hide them.
- **`İ` and `i̇` are both looked for.** They count as one word, so the second was dropped from the list, and `i̇` in the text stayed readable.
- **The longest word wins, whatever its spelling.** The Rust core compared the sizes of words as they were typed, but `ẞ` and the Kelvin sign take more bytes than the letters that they match. With the words `STRAẞE` and `Straße1`, it hid only `Straße` in the text `Straße1`.
- **Letters that got a capital or lowercase partner after Unicode 16 match it.** Matching now uses Unicode 18, which the rest of the core did already.

The numbers of the fields are the same as before, so text that people obfuscated earlier still decodes.

## What else a user could notice

1. **A very long word list still masks.** The Rust core gave up when the list held about 200,000 letters in all, or half as many in Cyrillic. It logged an error to the console and returned the text **unmasked**. Blood was tested with 100,000 words.
2. **A long chain of fields decodes.** For text like `FIELD_1_FIELD_1_…`, Rust managed 4,000 fields and ran out of stack with 8,000. Blood was tested with 200,000.
3. **The site loads offline after one visit.** It used to need a second one, because the service worker saved another copy of the core than the one that the page loads. Also, a tab that is still open from someone's very first visit now reloads when a new version arrives, and loses the text typed in it. All other open tabs did that before, too.
4. **Safari must be 16.4 or newer, not 16.0.** Blood's default build uses [SIMD](https://github.com/mdn/browser-compat-data/blob/main/webassembly/fixed-width-SIMD.json). Chrome (97) and Firefox (102) need no newer version than before, because the site's [security policy](https://github.com/mdn/browser-compat-data/blob/main/http/headers/Content-Security-Policy.json) already asked for those. In an older browser, the page now says so instead of staying empty.
5. **After a crash in the core, the next call starts with fresh memory.** Rust went on with the memory that the crash left. The page shows an error for the call that crashed, never the text. No input tested so far has crashed the core.
6. **The files have other names.** One file, `mask_my_text.<hash>.wasm`, replaces the old hashed file and the whole `pkg/` folder, so addresses under `/pkg/` stop working.

## What only code could notice

7. Errors have other texts, and the core logs nothing to the console.
8. Given an array instead of a `Set` as the word list, Rust returned the text as it was, and Blood masks with it. The app always passes a `Set`.

## What neither core does

- **Words that overlap in the text.** With `John Smith` and `Smith Jones` in the list, `John Smith Jones` becomes `********** Jones`: the first match counts, and what is left of the second is no longer a whole word.
- **Accents in two forms.** An `é` typed as one character doesn't match an `e` followed by a combining accent, although the two look the same.

## Newer Unicode than on the live site

The golden files come from rustc 1.100.1, but the live site was last built with 1.93.1, which knows an older version of Unicode. The two treat 12,860 characters differently, nearly all of them added to Unicode after version 16.
