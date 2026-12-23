// Reading, writing and comparing the golden files.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { OPS } from "./cases.mjs";

export const CORPUS = new URL("./corpus.jsonl.gz", import.meta.url);
export const SCALARS = new URL("./scalars.json.gz", import.meta.url);
export const CHANGES = new URL("./changes.jsonl", import.meta.url);

export const writeGolden = (url, text) => writeFileSync(url, gzipSync(text, { level: 9 }));
export const readGolden = (url) => gunzipSync(readFileSync(url)).toString();

// What the Blood core does differently on purpose, one JSON array a line: [id, op, output] for a case of the
// corpus, or [kind, ...row] for a row of the survey. A row that is gone has only its first scalar.
export const writeChanges = (changes) => writeFileSync(CHANGES, changes.map((change) => `${JSON.stringify(change)}\n`).join(""));

const caseKey = (id, op) => `${op} ${id}`;

/** The changed outputs by `caseKey`, and the changed rows as a list for each kind. */
export function readChanges() {
  const [outputs, rows] = [new Map(), {}];
  for (const line of readFileSync(CHANGES, "utf8").trimEnd().split("\n")) {
    const [id, key, ...rest] = JSON.parse(line);
    if (typeof key === "string") outputs.set(caseKey(id, key), rest[0]);
    else (rows[id] ??= []).push([key, ...rest]);
  }
  return { outputs, rows };
}

/** What the corpus keeps of a large output. */
export const digest = (s) => ({ length: s.length, sha256: createHash("sha256").update(s).digest("hex") });

// One JSON array a line: [id, op, words, text, output], or [id, op, words, piece, count, digest].
// JSON.stringify escapes lone surrogates, so they survive the trip through UTF-8.
export const encodeCase = ({ id, op, words, text, output, piece, count, digest }) =>
  JSON.stringify(piece === undefined ? [id, OPS.indexOf(op), words, text, output] : [id, OPS.indexOf(op), words, piece, count, digest]);

function decodeCase(line) {
  const row = JSON.parse(line);
  const [id, op, words] = row;
  return row.length === 5
    ? { id, op: OPS[op], words, text: row[3], output: row[4] }
    : { id, op: OPS[op], words, text: row[3].repeat(row[4]), digest: row[5] };
}

/** Every case of the corpus, with the Rust core's output or the one that `changed` has in its place. */
export function readCases(changed = readChanges().outputs) {
  const [header, ...lines] = readGolden(CORPUS).trimEnd().split("\n");
  const wanted = JSON.parse(header).cases;
  if (lines.length !== wanted) throw new Error(`The corpus holds ${lines.length} cases, but its header says ${wanted}.`);
  return lines.map(decodeCase).map((golden) => ({ ...golden, output: changed.get(caseKey(golden.id, golden.op)) ?? golden.output }));
}

/** Whether `got`, a string or what a build threw, is the output the corpus expects for `golden`. */
export function matches(golden, got) {
  if (golden.digest) return typeof got === "string" && JSON.stringify(digest(got)) === JSON.stringify(golden.digest);
  return got === golden.output;
}
