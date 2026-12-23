// Inputs for the golden corpus. Expected outputs are never written here: generate.mjs asks the
// frozen Rust build for them.

export const MASK = "mask_text";
export const FIELDS = "mask_text_with_fields";
export const DECODE = "decode_obfuscated_text";
export const OPS = [MASK, FIELDS, DECODE];

/** A step whose text is the output of the step before it. */
export const PREVIOUS = Symbol("previous output");

// Every call made by the 34 tests in tests/web.rs: [test, words, [op, text], ...].
const RUST_TESTS = [
  ["test_mask_text_basic", ["secret", "password"], [MASK, "My secret password is confidential."]],
  ["test_mask_text_case_insensitive", ["secret"], [MASK, "This is a Secret that should be SECRET."]],
  ["test_mask_text_empty_word", ["", "password"], [MASK, "My password is secure."]],
  ["test_mask_text_with_fields_basic", ["name", "email"], [FIELDS, "My name is John and my email is john@example.com."]],
  ["test_mask_text_with_fields_incremental", ["first", "second", "third"], [FIELDS, "The first, second, and third items."]],
  ["test_mask_text_with_fields_multiple_occurrences", ["repeat"], [FIELDS, "This repeat will repeat and repeat again."]],
  ["test_decode_obfuscated_text_basic", ["John", "john@example.com"], [DECODE, "My FIELD_2 is FIELD_2_F and my FIELD_1 is FIELD_1_A."]],
  ["test_decode_obfuscated_text_empty", ["test"], [DECODE, ""]],
  ["test_decode_obfuscated_text_no_fields", ["secret", "password"], [DECODE, "This text has no fields to replace."]],
  ["test_decode_obfuscated_text_empty_words", ["", "valid"], [DECODE, "This FIELD_1 should be replaced."]],
  ["test_mask_and_decode_roundtrip", ["username", "password"], [FIELDS, "My username is admin and my password is 12345."], [DECODE, PREVIOUS]],
  ["test_mask_and_decode_case_preservation", ["name", "email", "id"], [FIELDS, "My Name is john, my EMAIL is test@example.com, and my ID is ABC123."], [DECODE, PREVIOUS]],
  ["test_case_preservation_variations", ["test"], [FIELDS, "this is a test message"], [DECODE, PREVIOUS], [FIELDS, "this is a Test message"], [DECODE, PREVIOUS], [FIELDS, "this is a TEST message"], [DECODE, PREVIOUS]],
  ["test_mask_text_substring_words", ["bob", "bobby"], [MASK, "bob and bobby are different names"], [FIELDS, "bob and bobby are different names"]],
  ["test_decode_obfuscated_text_mask_word_casing", ["Rich", "richard"], [DECODE, "i want to know which names get removed from the mask, FIELD_2 or FIELD_1 or FIELD_1_F, or FIELD_2, or FIELD_2_F or FIELD_1_A or FIELD_2_A"]],
  ["test_mask_text_with_compound_words", ["secret", "password"], [MASK, "SECRET_TEXT mySecretKey password_123 UserPassword"]],
  ["test_mask_text_with_fields_compound_words", ["secret", "password"], [FIELDS, "SECRET_TEXT mySecretKey password_123 UserPassword"]],
  ["test_mask_text_with_fields_camel_case", ["secret"], [FIELDS, "thisIsASecretValue SecretData secretConfig"]],
  ["test_mask_text_with_fields_snake_case", ["secret"], [FIELDS, "this_secret_value SECRET_DATA secret_config"]],
  ["test_mask_text_with_fields_mixed_compound_types", ["password", "user"], [FIELDS, "password123 USER_ID userPassword USER-PASS pass_word_user"]],
  ["test_decode_obfuscated_text_with_compound_words", ["password", "secret"], [DECODE, "FIELD_1_A_VALUE myFIELD_2_FData FIELD_1_config userFIELD_2_F"]],
  ["test_decode_compound_words_with_underscores", ["secret", "password"], [DECODE, "user_FIELD_1_config FIELD_2_A_VALUE important_FIELD_1_data"]],
  ["test_decode_compound_words_with_camel_case", ["token", "api"], [DECODE, "myFIELD_1_FKey FIELD_2Key theFIELD_1Handler"]],
  ["test_decode_compound_words_mixed_formats", ["user", "auth", "key"], [DECODE, "FIELD_1_F-FIELD_2: myFIELD_3_123, FIELD_1_A_FIELD_2, FIELD_1_name"]],
  ["test_roundtrip_compound_words", ["api", "token", "secret"], [FIELDS, "apiKey: my_secret_token, API_SECRET, secretValue"], [DECODE, PREVIOUS]],
  ["test_mask_decode_compound_camel_case", ["user", "token", "api"], [FIELDS, "myUserToken apiTokenKey userApiHandler"], [DECODE, PREVIOUS]],
  ["test_mask_decode_compound_underscore", ["user", "token", "api"], [FIELDS, "my_user_token api_token_key user_api_config"], [DECODE, PREVIOUS]],
  ["test_mask_decode_mixed_compound_patterns", ["user", "token", "api"], [FIELDS, "myUserToken_api user_apiToken API_TOKEN_KEY"], [DECODE, PREVIOUS]],
  ["test_mask_decode_compound_case_preservation", ["user", "api"], [FIELDS, "myUserApi USER_API_KEY user_api_config UserApiToken"], [DECODE, PREVIOUS]],
  ["test_mask_decode_single_letter_components", ["a", "b"], [FIELDS, "a_b ab a-b"], [DECODE, PREVIOUS], [FIELDS, "A_B Ab a-B"], [DECODE, PREVIOUS]],
  ["test_decode_obfuscated_text_unknown_fields_unchanged", ["secret"], [DECODE, "Known FIELD_1 and unknown FIELD_99 and FIELD_100_A"]],
  ["test_decode_obfuscated_text_numeric_suffix_after_field", ["password"], [DECODE, "FIELD_1123"]],
  ["test_decode_obfuscated_text_preserves_f_suffix_before_literal_ield", ["secret"], [DECODE, "FIELD_1_FIELD_data"]],
  ["test_decode_obfuscated_text_adjacent_field_chains", ["a", "b", "c"], [DECODE, "FIELD_1FIELD_2_FIELD_3-FIELD_1_A"]],
];

// Scalars that look alike or are easy to mangle are written as escapes.
const KELVIN = "\u212A"; // folds with k, 3 bytes
const LONG_S = "\u017F"; // folds with s, 2 bytes
const ANGSTROM = "\u212B"; // folds with å, 3 bytes
const DOT_I = "\u0130"; // İ: no simple fold, lowercases to i + U+0307
const BOM = "\uFEFF";
const TWELVE = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "kilo", "lima"];
const MANY = Array.from({ length: 1500 }, (_, i) => `name${(i * 7919) % 100003}x${i}`);

// Edge cases run through both masking modes, and the field output is decoded again: [id, words, text].
const MASKING = [
  // The word list.
  ["no words", [], "text"],
  ["only an empty word", [""], "text"],
  ["empty text", ["a"], ""],
  ["non-strings are skipped", [1, null, true, ["x"], { y: 1 }, "ok"], "1 null true x y ok"],
  ["only non-strings", [1, null, false], "1 null false"],
  ["duplicates keep the first spelling", ["Secret", "secret", "SECRET", "a"], "secret SECRET a"],
  ["duplicate keeps the longer first spelling", [KELVIN, "k", "ab"], `ab k K ${KELVIN}`],
  ["duplicate keeps the shorter first spelling", ["k", KELVIN, "ab"], `ab k K ${KELVIN}`],
  ["ties keep list order", ["bb", "aa", "\u00E9"], "aa bb \u00E9 \u00C9"],
  ["bytes order the list, not characters", ["abc", "\u00E9\u00E9"], "abc \u00E9\u00E9"],
  ["whitespace words", [" ", "\n", "\t\t"], "a b\nc\t\td\t"],
  ["twelve words", TWELVE, "lima KILO Juliet alpha echo Foxtrot golf hotel india delta charlie bravo"],
  ["1500 words", MANY, `${MANY.slice(0, 30).join(" ")} NAME0X0 none ${MANY.slice(1480).join("-").toUpperCase()}`],
  ["one long word", ["ab".repeat(2500)], `x${"ab".repeat(2500)}y${"aB".repeat(2499)}`],
  // Matching.
  ["inside a word", ["secret"], "mySecretKey SECRETS unsecretive"],
  ["adjacent matches", ["secret"], "secretsecretSECRET"],
  ["overlapping words", ["aba", "bab"], "ababab bababa"],
  ["shorter word after longer", ["ab", "abc", "abcd"], "abcd abce abd ab"],
  ["prefix and infix", ["abcd", "bc"], "abce abcd xbcy"],
  ["regex metacharacters", ["a.b", "(x)", "[y]", "{z}", "$1", "^", "|", "\\", "#", "&", "-", "~", "a+b", "?", "*"], "a.b axb (x) x [y] {z} $1 ^ | \\ # & - ~ a+b aab ? *"],
  ["other punctuation", ["<b>", "'q'", '"r"', "a/b,", "c;d:", "e=f", "@g", "!h", "%i", "`j`", "_k"], "<b> 'q' \"r\" a/b, c;d: e=f @g !h %i `j` _k"],
  ["regex syntax as text", ["\\d", "\\b", "(?i)", "[a-z]"], "1 \\d \\b b (?i) a [a-z]"],
  ["newlines and NUL", ["a\nb", "\0", "c\r\n"], "a\nb a\rb \0 c\r\nd"],
  // Folding, and which alternative wins when it changes a word's byte length.
  ["kelvin in text", ["kelvin", "k"], `K k ${KELVIN} kelvin ${KELVIN}elvin`],
  ["kelvin in list", [KELVIN], `K k ${KELVIN} kelvin`],
  ["long s in text", ["secret", "mission", "s"], `${LONG_S}ecret Secret ${LONG_S} s S mi${LONG_S}${LONG_S}ion`],
  ["long s in list", [`${LONG_S}ecret`], `secret SECRET ${LONG_S}ecret ${LONG_S}ECRET`],
  ["first word wins: kelvin", [KELVIN, "kx"], `kx KX ${KELVIN}x`],
  ["first word wins: kelvin listed last", ["kx", KELVIN], `kx KX ${KELVIN}x`],
  ["first word wins: long s", [LONG_S, "st", "stt"], `st ST ${LONG_S}t stt`],
  ["first word wins: long s ties", ["st", LONG_S, "s"], `st s ${LONG_S}t`],
  ["first word wins: angstrom", [ANGSTROM, "\u00E5b"], `\u00E5b \u00C5B ${ANGSTROM}b`],
  ["first word wins: ohm", ["\u2126", "\u03C9a"], "\u03C9a \u03A9A \u2126a"],
  ["first word wins: capital sharp s", ["\u1E9E", "\u00DFa"], "\u00DFa \u1E9Ea"],
  ["folds that grow", ["\u023A", "\u023E", "\u2C65x"], "\u023A \u2C65 \u023E \u2C66 \u023Ax \u2C65X"],
  ["offsets after folds that shrink", ["end", "k"], `${KELVIN}${KELVIN}${ANGSTROM}${LONG_S} END ${KELVIN}end\u023Aend`],
  ["sharp s", ["stra\u00DFe", "\u00DF"], "Stra\u00DFe STRASSE STRA\u1E9EE \u00DF \u1E9E ss"],
  ["micro and mu", ["\u00B5", "\u03BC"], "\u00B5 \u03BC \u039C"],
  ["greek sigmas", ["\u03BF\u03B4\u03C5\u03C3\u03C3\u03B5\u03C5\u03C2", "\u03C3"], "\u039F\u0394\u03A5\u03A3\u03A3\u0395\u03A5\u03A3 \u03BF\u03B4\u03C5\u03C3\u03C3\u03B5\u03C5\u03C2 \u03BF\u03B4\u03C5\u03C3\u03C3\u03B5\u03C5\u03C3 \u03C3 \u03C2 \u03A3"],
  ["greek capitals in list", ["\u039F\u0394\u039F\u03A3"], "\u03BF\u03B4\u03BF\u03C2 \u03BF\u03B4\u03BF\u03C3 \u039F\u0394\u039F\u03A3 \u039F\u03B4\u03BF\u03C2"],
  ["dotted and dotless i", ["istanbul", DOT_I], `${DOT_I}stanbul istanbul ISTANBUL \u0131stanbul i\u0307stanbul`],
  ["dotted i dedupes its lowercase", [DOT_I, "i\u0307"], `${DOT_I} i\u0307 I\u0307 i`],
  ["cherokee and georgian", ["\uAB70", "\u13F0\u13F0", "\u10D0", "\u2D00"], "\u13A0\uAB70 \u13F8\u13F0 \u10D0\u1C90 \u10A0\u2D00"],
  ["titlecase digraphs", ["\u01C6", "\u01C8x", "\u1FB3"], "\u01C4 \u01C5 \u01C6 \u01C7x \u01C8x \u01C9X \u1FB3 \u1FBC"],
  ["precomposed and combining", ["\u00E9", "e\u0301"], "\u00E9 \u00C9 e\u0301 E\u0301 e"],
  ["emoji", ["\u{1F44D}", "\u{1F469}\u200D\u{1F4BB}"], "hi \u{1F469}\u200D\u{1F4BB} \u{1F44D}\u{1F3FD} \u{1F44D} \u{1F469}"],
  ["cjk", ["\u7530\u4E2D", "\u540D\u524D"], "\u79C1\u306E\u540D\u524D\u306F\u7530\u4E2D\u3067\u3059\u3002\u7530\u4E2D\u3055\u3093"],
  ["deseret", ["\u{10428}\u{10429}"], "\u{10400}\u{10401} \u{10428}\u{10429} \u{10400}\u{10429}"],
  ["letters newer than the fold data", ["\uA7CF", "\u{16EBB}"], "\uA7CE \uA7CF \u{16EA0} \u{16EBB}"],
  // Case suffixes.
  ["digits count as upper case", ["123", "1"], "123 1"],
  ["one capital", ["a", "\u00E9"], "A a \u00C9 \u00E9"],
  ["caseless letters", ["\u4E2D", "\u05D0"], "\u4E2D \u05D0"],
  ["wide digits", ["\uFF11"], "\uFF11"],
  ["mixed case and symbols", ["ab-1", "x_y"], "AB-1 Ab-1 aB-1 ab-1 X_Y X_y x_Y"],
  ["enclosed capitals", ["\u24D0", "\u{1F130}"], "\u24B6 \u24D0 \u{1F130}"],
  ["math capitals", ["\u{1D400}b", "\u2102"], "\u{1D400}b \u{1D400}B \u2102"],
  // Words that look like placeholders.
  ["placeholder words", ["FIELD_2", "FIELD", "_", "1"], "FIELD_1 FIELD_2 field_2_A 1_1"],
  // The JavaScript boundary.
  ["byte order mark", ["secret"], `${BOM}secret${BOM}`],
  ["byte order mark as a word", [BOM], `${BOM}a${BOM}`],
  ["byte order mark only", ["a"], BOM],
  ["lone surrogates in text", ["a"], "a\uD83Db\uDE00a\uD800"],
  ["lone surrogates in words", ["\uD800", "\uDFFF", "b"], "\uFFFD \uD801 b \u{1F600}"],
  ["unchanged text still loses lone surrogates", [], "a\uD800b"],
];

// Decoding edge cases: [id, words, text].
const ONE = ["secret"];
const DECODING = [
  ["no words", [], "FIELD_1"],
  ["no words, lone surrogate", [], "FIELD_1 \uDC00"],
  ["empty word only", [""], "FIELD_1"],
  ["zero", ONE, "FIELD_0 FIELD_00 FIELD_0_A"],
  ["leading zeros", ONE, "FIELD_01 FIELD_001_A FIELD_010 FIELD_0001_F"],
  ["longest valid prefix", TWELVE, "FIELD_1 FIELD_12 FIELD_123 FIELD_13 FIELD_10 FIELD_100 FIELD_129"],
  ["unknown number with a suffix", ONE, "FIELD_12_A FIELD_12_F FIELD_12_B FIELD_12-A FIELD_12_ FIELD_12A"],
  ["past 32 bits", ONE, "FIELD_4294967296 FIELD_4294967297 FIELD_4294967297_A"],
  ["past 64 bits", ONE, "FIELD_18446744073709551617 FIELD_99999999999999999999999999 FIELD_99999999999999999999999999_F"],
  ["wrapped numbers are not fields", TWELVE, "FIELD_004294967298 FIELD_000018446744073709551618"],
  ["suffix letters", ONE, "FIELD_1_A FIELD_1_F FIELD_1_a FIELD_1_f FIELD_1_B FIELD_1_ FIELD_1_AF FIELD_1_FA FIELD_1_AA"],
  ["repeated suffixes", ONE, "FIELD_1_A_A FIELD_1_F_F FIELD_1_A_F FIELD_1_F_A"],
  ["F before a field", ONE, "FIELD_1_FIELD_1 FIELD_1_FIELD_1_A FIELD_1_FIELD_1_F"],
  ["F before an unknown field", ONE, "FIELD_1_FIELD_2 FIELD_1_FIELD_2_A FIELD_1_FIELD_12 FIELD_1_FIELD_12_A FIELD_1_FIELD_0"],
  ["F before literal text", ONE, "FIELD_1_FIELD FIELD_1_FIELD_ FIELD_1_FIELD_x FIELD_1_FIEL FIELD_1_FF"],
  ["separators", ["a", "b"], "FIELD_1_FIELD_2 FIELD_1-FIELD_2 FIELD_1--FIELD_2 FIELD_1__FIELD_2 FIELD_1.FIELD_2 FIELD_1_-FIELD_2"],
  ["after an all-caps field", ["a", "b"], "FIELD_1_AFIELD_2 FIELD_1_A_FIELD_2_F FIELD_1_A-FIELD_2"],
  ["broken prefixes", ONE, "FIELD FIELD_ FIEL_1 FFIELD_1 FIELD_FIELD_1 field_1 Field_1 FIELD__1 FIELD_-1 FIELD_ 1"],
  ["at the end", ONE, "x FIELD_1_"],
  ["cut short", ONE, "FIELD_1 FIEL"],
  ["non-ascii neighbours", ONE, "\u00E9FIELD_1\u00E9 \u{1F44D}FIELD_1_F\u{1F44D} FIELD_1_\u00E9 FIELD_\u0661"],
  ["replacements are not decoded again", ["FIELD_2", "x"], "FIELD_1 FIELD_2 FIELD_1_FIELD_2"],
  ["a chain of 400", ["ab", "c"], "FIELD_1_FIELD_2_".repeat(200)],
  ["a chain of 400 ending in F", ["ab", "c"], `${"FIELD_1_FIELD_2_".repeat(200)}F`],
  ["a chain broken by an unknown field", ["ab", "c"], "FIELD_1_FIELD_2_FIELD_3_FIELD_1_FIELD_9_A_FIELD_2_F"],
  ["byte order mark and surrogates", ONE, `${BOM}FIELD_1\uD800`],
  // Case conversion.
  ["sharp s", ["stra\u00DFe", "\u00DFx"], "FIELD_1 FIELD_1_A FIELD_1_F FIELD_2 FIELD_2_A FIELD_2_F"],
  ["ligatures and apostrophe n", ["\uFB01x", "\u0149y", "\uFB03"], "FIELD_1_A FIELD_1_F FIELD_2_A FIELD_2_F FIELD_3_A FIELD_3_F"],
  ["dotted i", [`${DOT_I}x`, "\u0131x"], "FIELD_1 FIELD_1_A FIELD_1_F FIELD_2 FIELD_2_A FIELD_2_F"],
  ["digraphs", ["\u01C4a", "\u01C5b"], "FIELD_1 FIELD_1_A FIELD_1_F FIELD_2 FIELD_2_A FIELD_2_F"],
  ["iota subscripts", ["\u1FB3x", "\u1F88y", "\u1FF7"], "FIELD_1 FIELD_1_A FIELD_1_F FIELD_2 FIELD_2_A FIELD_2_F FIELD_3 FIELD_3_A FIELD_3_F"],
  ["georgian and cherokee", ["\u10D0\u10D1", "\u13A0\u13A1"], "FIELD_1 FIELD_1_A FIELD_1_F FIELD_2 FIELD_2_A FIELD_2_F"],
  ["final sigma", ["\u039F\u0394\u039F\u03A3"], "FIELD_1 FIELD_1_A FIELD_1_F"],
  ["sigma alone", ["\u03A3"], "FIELD_1 FIELD_1_A FIELD_1_F"],
  ["sigma after a digit", ["1\u03A3"], "FIELD_1"],
  ["sigma before a letter", ["A\u03A3B", "A\u03A3 B", "A\u03A3.B", "A\u03A3-B"], "FIELD_1 FIELD_2 FIELD_3 FIELD_4"],
  ["sigma past ignorable marks", ["A\u0301\u03A3\u0301", "A.\u03A3", "A\u00AD\u03A3\u00ADB", "\u0301\u03A3"], "FIELD_1 FIELD_2 FIELD_3 FIELD_4"],
  ["two sigmas", ["\u03A3\u03A3", "A\u03A3\u03A3"], "FIELD_1 FIELD_2 FIELD_1_F FIELD_2_A"],
  ["combining first character", ["\u0301ab"], "FIELD_1 FIELD_1_A FIELD_1_F"],
];

// Larger inputs, kept as a recipe with only the length and SHA-256 of the output: [id, op, words, piece, count].
const PROSE = `The quick brown fox emailed Alice Smith about the SECRET project; password_123 was reset. Caf\u00E9 n\u00B0 7, \u6771\u4EAC, ${KELVIN}elvin ok? `;
const VOCABULARY = ["secret", "password", "alice", "smith", "caf\u00E9", "\u6771\u4EAC", "project", "fox", "email", "kelvin"];
const LARGE = [
  ["200 KB, 10 words", MASK, VOCABULARY, PROSE, 1600],
  ["200 KB, 10 words", FIELDS, VOCABULARY, PROSE, 1600],
  ["200 KB of fields", DECODE, VOCABULARY, "The FIELD_1 and FIELD_10_A, FIELD_3_FIELD_4_F; FIELD_99_A \u00E9 ", 3300],
  ["60 KB, 1510 words", MASK, [...VOCABULARY, ...MANY], `${PROSE}${MANY[7]} ${MANY[1200].toUpperCase()} `, 380],
  ["60 KB, 1510 words", FIELDS, [...VOCABULARY, ...MANY], `${PROSE}${MANY[7]} ${MANY[1200].toUpperCase()} `, 380],
  ["every byte matches", MASK, ["a"], "aA", 50000],
  ["no match", MASK, ["zebra", "quokka"], PROSE, 1600],
];

// mulberry32: a seed names the same cases in every JavaScript engine.
function generator(seed) {
  let s = seed >>> 0;
  return (n) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

// Each group folds together (or nearly does), so swapping within one changes case, byte length or both.
const VARIANTS = [
  ["a", "A"], ["b", "B"], ["x", "X"], ["1"], ["_"], ["-"], [" "],
  ["k", "K", KELVIN], ["s", "S", LONG_S], ["\u00E5", "\u00C5", ANGSTROM], ["\u03C9", "\u03A9", "\u2126"],
  ["\u00DF", "\u1E9E"], ["\u03C3", "\u03C2", "\u03A3"], ["\u00B5", "\u03BC", "\u039C"], ["\u2C65", "\u023A"],
  ["i", "I"], [DOT_I], ["\u0131"], ["\u0307"], ["\u01C6", "\u01C5", "\u01C4"], ["\u1FB3", "\u1FBC"],
  ["\uAB70", "\u13A0"], ["\u10D0", "\u1C90"], ["\u{10428}", "\u{10400}"], ["\u0434", "\u0414"], ["\u4E2D"], ["\u{1F44D}"], ["\u0301"],
];

const SCRIPTS = [
  "abcdefgXYZ 0123.,-_", "\u00E0\u00E9\u00EE\u00F5\u00FC\u00C0\u00C9\u00DF\u1E9E aA", "\u03B1\u03B2\u03C3\u03C2\u03A3\u0391\u03AC\u0345 ", "\u0430\u0431\u0432\u0410\u0411\u0412\u0451\u0401 ",
  "\u0561\u0562\u0587\u0531\u0532 ", "\u05D0\u05D1\u05B7 \u0627\u0628\u064E", "\u0E01\u0E33\u0E49 \u0915\u093F\u094D", "\u4E2D\u6587\u5B57\u3042\u30A2\uFF21\uFF41",
  "\u{1F469}\u200D\u{1F4BB}\u{1F44D}\u{1F3FD}\uFE0F\u2764", "\u0301\u0307\u0345\u00AD'.:\u00B7aA\u03A3",
];

function* randomCases(seed) {
  const r = generator(seed);
  const pick = (list) => list[r(list.length)];
  const times = (n, f) => Array.from({ length: n }, f);

  // Prefix families: spellings of the same letters at different lengths, so priority matters.
  for (let i = 0; i < 1500; i++) {
    const letters = times(2 + r(4), () => pick(VARIANTS));
    const spell = (from, to) => letters.slice(from, to).map(pick).join("");
    const words = times(1 + r(5), () => { const a = r(3) ? 0 : r(letters.length); return spell(a, a + 1 + r(letters.length)); });
    const text = times(1 + r(6), () => spell(r(2) ? 0 : r(letters.length), letters.length) + (r(3) ? "" : pick(pick(VARIANTS)))).join(pick(["", " ", "", "_"]));
    yield [`prefix family ${i}`, words, text];
  }
  // Words cut out of the text itself, in one or two scripts.
  for (let i = 0; i < 1200; i++) {
    const chars = [...pick(SCRIPTS), ...(r(3) ? "" : pick(SCRIPTS))];
    const text = times(1 + r(40), () => pick(chars));
    const words = times(1 + r(6), () => { const a = r(text.length); const w = text.slice(a, a + 1 + r(5)).join(""); return r(4) === 0 ? w.toUpperCase() : r(4) === 0 ? w.toLowerCase() : w; });
    yield [`script ${i}`, words, text.join("")];
  }
  // Any scalar at all.
  for (let i = 0; i < 300; i++) {
    const scalar = () => { const c = r(4) ? r(0x3000) : r(0x110000); return String.fromCodePoint(c >= 0xd800 && c < 0xe000 ? c - 0xd800 : c); };
    const text = times(1 + r(12), scalar);
    yield [`scalar ${i}`, times(1 + r(4), () => pick(text) + (r(2) ? pick(text) : "")), text.join("")];
  }
  // Any UTF-16 at all, lone surrogates included.
  for (let i = 0; i < 200; i++) {
    const unit = () => String.fromCharCode(r(3) ? 0xd7f8 + r(0x810) : 0x60 + r(8));
    const text = times(1 + r(14), unit).join("");
    yield [`utf-16 ${i}`, times(1 + r(3), () => { const a = r(text.length); return text.slice(a, a + 1 + r(3)); }), text];
  }
}

function* randomDecodes(seed) {
  const r = generator(seed);
  const pick = (list) => list[r(list.length)];
  const times = (n, f) => Array.from({ length: n }, f);
  const parts = ["FIELD_", "FIELD_", "FIELD_", "FIELD", "IELD_", "F", "_", "_", "-", "_A", "_A", "_F", "_F", "A", "1", "2", "3", "0", "10", "12", "99", "4294967297", " ", "x", "\u00E9", "\u{1F44D}"];
  const bases = ["secret", "Rich", "a", "\u00DF", "stra\u00DFe", "\u039F\u0394\u039F\u03A3", `${DOT_I}x`, "\uFB01n", "\u01C6", "x1", "FIELD_1", "_", "\u4E2D", KELVIN, "\u10D0", "\u1FB3", "A\u0301\u03A3", "ab cd"];
  for (let i = 0; i < 1800; i++) {
    const words = times(1 + r(r(4) ? 3 : 13), () => pick(bases) + (r(3) ? "" : r(20)));
    // Mostly well-formed tokens, so chains and suffixes really decode.
    const text = times(1 + r(12), () => (r(3) ? `FIELD_${1 + r(words.length + 1)}${pick(["", "", "_A", "_F", "_", "-"])}` : pick(parts))).join(pick(["", "", " "]));
    yield [`decode ${i}`, words, text];
  }
}

export const SEED = 20261222;

/** Every corpus input in order: `{ id, op, words, text }`, or `piece` and `count` instead of `text`. */
export function* corpus() {
  for (const [test, words, ...steps] of RUST_TESTS)
    for (const [i, [op, text]] of steps.entries()) yield { id: `${test}#${i + 1}`, op, words, text };
  for (const [group, list] of [["edge", MASKING], ["random", randomCases(SEED)]])
    for (const [id, words, text] of list) {
      yield { id: `${group}: ${id}`, op: MASK, words, text };
      yield { id: `${group}: ${id}`, op: FIELDS, words, text };
      if (group === "edge") yield { id: `${group}: ${id}, decoded`, op: DECODE, words, text: PREVIOUS };
    }
  for (const [group, list] of [["edge", DECODING], ["random", randomDecodes(SEED + 1)]])
    for (const [id, words, text] of list) yield { id: `${group}: ${id}`, op: DECODE, words, text };
  for (const [id, op, words, piece, count] of LARGE) yield { id: `large: ${id}`, op, words, piece, count };
}
