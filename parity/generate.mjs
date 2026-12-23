// Freezes the Rust build's behaviour into corpus.jsonl.gz and scalars.json.gz.
//
//   node parity/generate.mjs rust:bench/out/R0           write both files
//   node parity/generate.mjs rust:bench/out/R0 --check   regenerate and compare, writing nothing
//
// `node bench/builds.mjs R0` makes that build.
import { corpus, PREVIOUS, SEED } from "./cases.mjs";
import { load, sha256 } from "./builds.mjs";
import { CORPUS, SCALARS, digest, encodeCase, readGolden, writeGolden } from "./golden.mjs";
import { survey } from "./scalars.mjs";

const [build, flag] = process.argv.slice(2);
if (!build || (flag && flag !== "--check")) {
  console.error("usage: node parity/generate.mjs rust:DIR [--check]");
  process.exit(2);
}

// The survey runs on worker threads, so the corpus can be generated meanwhile.
const scalars = survey(build);
const api = await load(build);
const lines = [];
let previous;
for (const { text: given, piece, count, ...input } of corpus()) {
  const text = piece === undefined ? (given === PREVIOUS ? previous : given) : piece.repeat(count);
  const output = api[input.op](text, new Set(input.words));
  previous = output;
  lines.push(encodeCase(piece === undefined ? { ...input, text, output } : { ...input, piece, count, digest: digest(output) }));
}
const header = { source: "frozen Rust build", wasm_sha256: await sha256(build), seed: SEED, cases: lines.length };
const files = [
  [CORPUS, [JSON.stringify(header), ...lines, ""].join("\n")],
  [SCALARS, JSON.stringify(await scalars)],
];

if (!flag) {
  for (const [url, text] of files) writeGolden(url, text);
  console.log(`wrote ${lines.length} cases and the scalar survey from ${header.wasm_sha256}`);
} else {
  // The header names one particular binary; what must not change is the behaviour.
  const body = (text) => text.slice(text.indexOf("\n") + 1);
  const same = files.map(([url, text]) => (url === CORPUS ? body(readGolden(url)) === body(text) : readGolden(url) === text));
  console.log(`corpus ${same[0] ? "identical" : "DIFFERS"}, scalars ${same[1] ? "identical" : "DIFFER"}`);
  process.exitCode = same.every(Boolean) ? 0 : 1;
}
