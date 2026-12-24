# Where the Blood core behaves differently

Blood replaced the Rust core in December 2026. The files here record what the Rust core gave for 8,485 calls (`corpus.jsonl.gz`) and for every Unicode character on its own (`scalars.json.gz`). The Blood core must give the same, except for the fixes below: `changes.jsonl` has the 1,467 calls and 205 characters that they change. These are so many because the random calls are full of accents, invisible characters and overlapping words. To check:

```sh
node parity/check.mjs blood:blood/dist/mask_my_text.wasm
```

## Fixes: text that the Rust core left readable

- **A word is hidden in every common spelling.** Programs change more than letter case when text moves between them. These now count as the same:
  - straight and curly apostrophes, and other characters that people type for them: `O'Brien` and `O’Brien`
  - straight, curly and angled double quotes
  - hyphens, dashes and the minus sign
  - white space of any kind and length, so a name can go on in the next line, but not after a blank one
  - letters with and without soft hyphens, zero-width characters or marks for the direction of writing between them
  - ordinary and full-width letters, which Chinese and Japanese keyboards can type
  - accents that belong to their letter, and those that follow it as characters of their own, as in file names on a Mac
- **Words that overlap in the text are all hidden.** With `John Smith` and `Smith Jones` in the list, `John Smith Jones` became `********** Jones`: the first match counted, and what was left of the second was no longer a whole word.
- **Field mode hides every match.** With the word `secret`, the text `ſecret` (with the old long s) stayed as it was, because `ſ` and `s` match each other but have different lowercase forms. The same happened with the Greek final sigma, and with the micro sign and `μ`. Asterisk mode did hide them.
- **`İ` and `i̇` are both looked for.** They count as one word, so the second was dropped from the list, and `i̇` in the text stayed readable.
- **The longest word wins, whatever its spelling.** The Rust core compared the sizes of words as they were typed, but `ẞ` and the Kelvin sign take more bytes than the letters that they match. With the words `STRAẞE` and `Straße1`, it hid only `Straße` in the text `Straße1`.
- **Letters that got a capital or lowercase partner after Unicode 16 match it.** Matching now uses Unicode 18, which the rest of the core did already.

## Fields

Text that people obfuscated earlier still decodes.

- **Each word keeps its number.** The Rust core numbered the words by length on every call, so a new word could take the number of another one, and older texts decoded to the wrong names. The page now saves the numbers with the words. Words that are added together still get them by length, so older lists keep theirs, and a list that is pasted into an empty page has the same numbers everywhere. No other word gets the number of a removed one until the whole list is cleared.
- **A word comes back as the list spells it.** `John Smith` came back as `John smith`.
- **Fields that an AI model has rewritten decode**, like `FIELD\_1\_F` in Markdown, or `field_1_f`. Longer names such as `custom_field_1` stay as they are.
- **Two marks are new.** In `FIELD_1_F_C5_FIELD_2_F`, the two words have five letters in common. And `_EOW` (end of word) closes the name of a field if the text after it would read as a part of the name. The Rust core turned `name1985` into `FIELD_11985`, which names the word 11 as soon as the list has that many.

## What else a user could notice

1. **A very long word list still masks.** The Rust core gave up when the list held about 200,000 letters in all, or half as many in Cyrillic. It logged an error to the console and returned the text **unmasked**. Blood was tested with 100,000 words.
2. **A long chain of fields decodes.** For text like `FIELD_1_FIELD_1_…`, Rust managed 4,000 fields and ran out of stack with 8,000. Blood was tested with 200,000.
3. **The site loads offline after one visit.** It used to need a second one, because the service worker saved another copy of the core than the one that the page loads. Also, open tabs keep typed text when a new version arrives. They used to reload and lose it.
4. **Safari must be 16.4 or newer, not 16.0.** Blood's default build uses [SIMD](https://github.com/mdn/browser-compat-data/blob/main/webassembly/fixed-width-SIMD.json). Chrome (97) and Firefox (102) need no newer version than before, because the site's [security policy](https://github.com/mdn/browser-compat-data/blob/main/http/headers/Content-Security-Policy.json) already asked for those. In an older browser, the page now says so instead of staying empty.
5. **After a crash in the core, the next call starts with fresh memory.** Rust went on with the memory that the crash left. The page shows an error for the call that crashed, never the text. No input tested so far has crashed the core.
6. **The files have other names.** One file, `mask_my_text.<hash>.wasm`, replaces the old hashed file and the whole `pkg/` folder, so addresses under `/pkg/` stop working.

## What only code could notice

7. Errors have other texts, and the core logs nothing to the console.
8. Given an array instead of a `Set` as the word list, Rust returned the text as it was. For Blood, a word's place in the array is its number, and `""` keeps the place of a word that is gone. The app passes an array. The calls that are recorded here pass a `Set`, whose words get their numbers by length, and whose fields are never closed with `_EOW`.

## What neither core does

- **Hide a word that is divided** with a hyphen at the end of a line.
- **Know every character that looks the same.** Ligatures like `ﬁ` don't match `fi`. Unicode also has some Chinese characters twice, and accents in rarely used scripts and in ancient Greek that can be written in two ways.
- **Remember every capital letter.** A field only knows three cases: small letters, a capital at the start, and all capitals. Only the one that the list uses comes back exactly as in the list: with `john smith` there, `John Smith` still comes back as `John smith`.
- **Tell a typed field from its own.** If the original text has `FIELD_1` in it, that decodes to the first word. With Blood, this is also true of `field_1`.

## Newer Unicode than on the live site

The golden files come from rustc 1.100.1, but the live site was last built with 1.93.1, which knows an older version of Unicode. The two treat 12,860 characters differently, nearly all of them added to Unicode after version 16.
