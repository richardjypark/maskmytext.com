// Reads a build's case handling for every Unicode scalar, using only its three public functions.
// generate.mjs freezes the Rust build's answers and check.mjs compares another build with them.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { load } from "./builds.mjs";

// Small batches: the Rust build's regex slows down with the number of words it is given.
const BATCH = 100;
const SIGMA = "\u03A3";
const FINAL = "\u03C2";

// Whether a sigma beside a scalar becomes final reads that scalar's Cased and Case_Ignorable, both ways.
const SIGMA_WORDS = [
  [(s) => s + SIGMA, (w) => w.endsWith(FINAL)],
  [(s) => `a${s}${SIGMA}`, (w) => w.endsWith(FINAL)],
  [(s) => `a${SIGMA}${s}`, (w) => w[1] === FINAL],
  [(s) => `a${SIGMA}${s}a`, (w) => w[1] === FINAL],
];

/** Every non-ASCII scalar, in batches of one UTF-8 length so a batch's words keep their order as fields. */
function* batches() {
  for (const [lo, hi] of [[0x80, 0x800], [0x800, 0xd800], [0xe000, 0x10000], [0x10000, 0x110000]])
    for (let c = lo; c < hi; c += BATCH) yield Array.from({ length: Math.min(BATCH, hi - c) }, (_, i) => c + i);
}

const pad = (i) => String(i).padStart(2, "0");

// A word comes back as the list spells it from a field that has the word's own case, so each case is read from a
// word in another one. The hyphen is neither cased nor ignorable, which keeps the letter before it out of this.
const CASES = { "": "A-", _A: "a-", _F: "" };

/** `word(c)` for each scalar in the case that `suffix` stands for, read back from decoded fields. */
function decoded(api, batch, word, suffix) {
  const start = CASES[suffix];
  // The trailing number keeps words distinct and is neither cased nor ignorable.
  const words = new Set(batch.map((c, i) => start + word(String.fromCodePoint(c)) + pad(i)));
  const text = batch.map((_, i) => `FIELD_${i + 1}${suffix}`).join("\n");
  return api.decode_obfuscated_text(text, words).split("\n").map((line) => line.slice(start.length, -2));
}

/** The case suffix field mode gives `word(c)` for each scalar. */
function suffixes(api, batch, word) {
  const words = batch.map((c, i) => word(String.fromCodePoint(c)) + pad(i));
  // No scalar matches the bar, but a line break can be the space at the start of a word.
  return api.mask_text_with_fields(words.join("|"), new Set(words)).split("|").map((line, i) => {
    // A character that shows nothing isn't a part of the match when it comes first.
    const field = line.replace(/^\p{Default_Ignorable_Code_Point}/u, "");
    return field.startsWith(`FIELD_${i + 1}`) ? field.slice(`FIELD_${i + 1}`.length) : `unmasked: ${line}`;
  });
}

function one(api, c) {
  const s = String.fromCodePoint(c);
  const decode = (word, suffix) => api.decode_obfuscated_text(`FIELD_1${suffix}`, new Set([CASES[suffix] + word])).slice(CASES[suffix].length);
  const suffix = (word) => api.mask_text_with_fields(word, new Set([word])).slice("FIELD_1".length);
  const sigma = SIGMA_WORDS.map(([word, final]) => (final(decode(word(s), "")) ? "1" : "0"));
  return { mapped: ["", "_A", "_F"].map((suffix) => decode(s, suffix)), suffix: `${suffix(s)}/${suffix(`${s}a`)}`, sigma: sigma.join("") };
}

/** Surveys ASCII one scalar at a time, or every `workers`th batch of the rest starting at `share`. */
function probe(api, share, workers) {
  const rows = { mapped: [], suffix: [], sigma: [] };
  const runs = (list, c, value) => {
    const last = list[list.length - 1];
    if (last && last[1] === c - 1 && last[2] === value) last[1] = c;
    else list.push([c, c, value]);
  };
  const record = (c, mapped, suffix, sigma) => {
    const s = String.fromCodePoint(c);
    if (mapped.some((m) => m !== s)) rows.mapped.push([c, ...mapped]);
    runs(rows.suffix, c, suffix);
    runs(rows.sigma, c, sigma);
  };
  if (share === 0)
    for (let c = 0; c < 0x80; c++) {
      const { mapped, suffix, sigma } = one(api, c);
      record(c, mapped, suffix, sigma);
    }
  let turn = 0;
  for (const batch of batches()) {
    if (turn++ % workers !== share) continue;
    const mapped = ["", "_A", "_F"].map((suffix) => decoded(api, batch, (s) => s, suffix));
    const alone = suffixes(api, batch, (s) => s);
    const beforeA = suffixes(api, batch, (s) => `${s}a`);
    const sigma = SIGMA_WORDS.map(([word, final]) => decoded(api, batch, word, "").map((lower) => (final(lower) ? "1" : "0")));
    batch.forEach((c, i) => record(c, mapped.map((words) => words[i]), `${alone[i]}/${beforeA[i]}`, sigma.map((bits) => bits[i]).join("")));
  }
  return rows;
}

/** Which scalars each cased scalar matches: `[scalar, [matches]]` wherever that is not just itself. */
function folds(api, cased) {
  const separate = (list) => list.map((c) => String.fromCodePoint(c)).join("\n");
  const text = separate(cased);
  const matched = (masked) => masked.split("\n").flatMap((s, i) => (/^\*+$/.test(s) ? [cased[i]] : []));
  const rows = [];
  for (const c of cased) {
    const got = matched(api.mask_text(text, new Set([String.fromCodePoint(c)])));
    if (got.length !== 1 || got[0] !== c) rows.push([c, got]);
  }
  return rows;
}

/** Runs the whole survey on `workers` threads, each with its own instance of the build. */
export async function survey(build, workers = 4) {
  const run = (data) =>
    new Promise((resolve, reject) => {
      new Worker(new URL(import.meta.url), { workerData: { build, ...data } }).once("message", resolve).once("error", reject);
    });
  const parts = await Promise.all(Array.from({ length: workers }, (_, share) => run({ share, workers })));
  const join = (key) => parts.flatMap((p) => p[key]).sort((a, b) => a[0] - b[0]);
  const mapped = join("mapped");
  return { mapped, suffix: merge(join("suffix")), sigma: merge(join("sigma")), folds: (await run({ cased: mapped.map(([c]) => c) })).folds };
}

function merge(runs) {
  const out = [];
  for (const [a, b, v] of runs) {
    const last = out[out.length - 1];
    if (last && last[1] === a - 1 && last[2] === v) last[1] = b;
    else out.push([a, b, v]);
  }
  return out;
}

if (!isMainThread && workerData?.build) {
  const { build, share, workers, cased } = workerData;
  const api = await load(build);
  parentPort.postMessage(cased ? { folds: folds(api, cased) } : probe(api, share, workers));
}
