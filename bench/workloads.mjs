// What the builds are timed on. Everything is made from a seed, so every process gets the same input.
// Runs in Node and in the browser.

const KB = 1000;
const MB = 1000 * KB;

/** mulberry32: a small seeded generator of numbers in [0, 1). */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const PLAIN = `the of and to in a is that for it as was with be by on not he his but at are this have from or had an they
which one you were all her she there would their we him been has when who will no more if out so up said what its about
than into them can only other time new some could these two may first then do any like my now over such our man me even
most made after also did many off before must well back through years where much your way down should because long each
just state those people too mr how little good world make very year still see own work men day get here old between both
life being under three never know same last another while us might great go come since against right came take used
himself few house use during without again place around however small found mrs part school general high upon customer
account invoice address report meeting project review update server message contract payment number order office`.split(/\s+/);

const HIDDEN = ["alice", "smith", "acme", "secret", "johnson", "password", "berlin", "falcon", "token", "maria"];

const ABROAD = `Über die Straße läuft ein Bär größer als früher; Привет договор подписан сегодня вечером после встречи
Ελλάδα καλημέρα σήμερα γράμμα γλώσσα; déjà vu garçon naïve été où çà; İstanbul çığ ağaç güneş ışık; 東京 契約書 今日 会議 資料
確認 お願いします; 合同 已经 签署 请 查收; 안녕하세요 계약서 확인 부탁드립니다; żółć gęś łódź święto; 👍 🎉 👩‍👩‍👧 ✅`.split(/\s+/);

const HIDDEN_ABROAD = ["müller", "straßer", "мария", "αθήνα", "田中", "zoë", "김민준", "çelik", "alice", "смирнов"];

/** The word list: ten likely words, then made-up names. */
function wordList(count) {
  const pick = random(7);
  const parts = "ka lo mi ne ra so ti vu bel dor fen gar hal jin kor lun mar nor pel quin ros sel tor vin wex zan".split(" ");
  const words = new Set(HIDDEN);
  while (words.size < count) words.add(Array.from({ length: 2 + pick() * 3 }, () => parts[Math.floor(pick() * parts.length)]).join(""));
  return [...words].slice(0, count);
}

function spelled(word, r) {
  if (r < 0.5) return word;
  return r < 0.85 ? word[0].toUpperCase() + word.slice(1) : word.toUpperCase();
}

/** About `size` UTF-8 bytes of sentences in which `share` of the words come from `hidden`. */
function prose(size, { common = PLAIN, hidden = HIDDEN, share = 0.08 } = {}) {
  const next = random(size);
  const from = (list) => list[Math.floor(next() * list.length)];
  // Joined a piece at a time: millions of separate words would take hundreds of megabytes.
  const pieces = [];
  let words = [];
  let bytes = 0;
  let start = true;
  while (bytes < size) {
    let word = next() < share ? spelled(from(hidden), next()) : from(common);
    if (start) word = word[0].toUpperCase() + word.slice(1);
    const r = next();
    start = r < 0.07;
    word += start ? ". " : r < 0.12 ? ", " : " ";
    words.push(word);
    bytes += utf8Length(word);
    if (words.length === 1000) {
      pieces.push(words.join(""));
      words = [];
    }
  }
  return pieces.join("") + words.join("");
}

function utf8Length(s) {
  let bytes = 0;
  for (const c of s) bytes += c < "\u0080" ? 1 : c < "\u0800" ? 2 : c.length === 1 ? 3 : 4;
  return bytes;
}

const abroad = (size) => prose(size, { common: ABROAD, hidden: HIDDEN_ABROAD });
const absent = ["zebra", "quokka", "xylophone", "wombat", "javelin", "krypton", "yodel", "vortex", "zigzag", "umbrella"];
const spellings = Array.from({ length: 1000 }, (_, i) => [..."confidential"].map((c, bit) => (i >> bit & 1 ? c.toUpperCase() : c)).join(""));

const OPS = { mask: "mask_text", fields: "mask_text_with_fields", decode: "decode_obfuscated_text" };
const label = (n) => (n >= MB ? `${n / MB} MB` : n >= KB ? `${n / KB} KB` : `${n} B`);

function workload(group, name, size, words, { text = prose, list = wordList(words), key = false } = {}) {
  const counted = `${words.toLocaleString("en")} word${words === 1 ? "" : "s"}`;
  return {
    id: `${name}, ${label(size)}, ${counted}`, group, op: OPS[name.split(" ")[0]], text: () => text(size), words: list,
    key, heavy: size >= 10 * MB,
  };
}

const many = (group, name, combinations, options) =>
  combinations.map(([size, words, key]) => workload(group, name, size, words, { ...options, key: key === "key" }));

export const WORKLOADS = [
  ...many("asterisks", "mask", [
    [100, 1, "key"], [100, 10, "key"], [100, 100], [100, 1000, "key"],
    [10 * KB, 1, "key"], [10 * KB, 10, "key"], [10 * KB, 100], [10 * KB, 1000],
    [MB, 1], [MB, 10, "key"], [MB, 100], [MB, 1000],
    [10 * MB, 1], [10 * MB, 10],
  ]),
  ...many("fields", "fields", [
    [100, 1], [100, 10, "key"], [10 * KB, 1], [10 * KB, 10, "key"], [10 * KB, 100], [MB, 10], [MB, 1000], [10 * MB, 10],
  ]),
  ...many("decoding", "decode", [
    [100, 10], [10 * KB, 1], [10 * KB, 10, "key"], [10 * KB, 100], [MB, 10], [MB, 1000], [10 * MB, 10],
  ]),
  ...many("no match", "mask nothing", [[10 * KB, 10, "key"], [MB, 10]], { list: absent }),
  ...many("no match", "decode nothing", [[10 * KB, 10], [MB, 10]], { list: absent }),
  ...many("every word matches", "mask dense", [[10 * KB, 10], [MB, 10]], { text: (n) => prose(n, { share: 1 }) }),
  ...many("every word matches", "fields dense", [[10 * KB, 10]], { text: (n) => prose(n, { share: 1 }) }),
  ...many("non-English text", "mask non-ASCII", [[100, 10], [10 * KB, 10, "key"], [MB, 10]], { text: abroad, list: HIDDEN_ABROAD }),
  ...many("non-English text", "fields non-ASCII", [[10 * KB, 10]], { text: abroad, list: HIDDEN_ABROAD }),
  ...many("non-English text", "decode non-ASCII", [[10 * KB, 10]], { text: abroad, list: HIDDEN_ABROAD }),
];

/**
 * One step of a call at a time. With no words the text only goes in and out again. Decoding "FIELD_", which
 * names no field, only reads the word list. Masking one byte builds the matcher as well.
 */
export const STEPS = [
  ...many("Text in and out", "mask with no list", [[100, 0], [10 * KB, 0], [MB, 0]], { list: [] }),
  ...many("Word list only", "decode no field", [[6, 1], [6, 10], [6, 100], [6, 1000]], { text: () => "FIELD_" }),
  ...many("Word list and matcher", "mask one byte", [[1, 1], [1, 10], [1, 100], [1, 1000]], { text: () => "-" }),
  ...many("Word list and matcher", "mask one byte, one word in many spellings", [[1, 1000]], { text: () => "-", list: spellings }),
];

/** The input for `workload`. What gets decoded is what the same build made of the text. */
export function input({ op, text, words }, api) {
  const list = new Set(words);
  const source = text();
  return { text: op === OPS.decode ? api[OPS.fields](source, list) : source, list };
}
