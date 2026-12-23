// Compares a build with the frozen Rust behaviour: every corpus case, then every Unicode scalar.
// changes.jsonl has the results that are different on purpose, which DIFFERENCES.md explains.
//
//   node parity/check.mjs blood:FILE
//   node parity/check.mjs blood:FILE --accept   makes changes.jsonl what the build does; review its diff
import { load } from "./builds.mjs";
import { SCALARS, matches, readCases, readChanges, readGolden, writeChanges } from "./golden.mjs";
import { survey } from "./scalars.mjs";

const [build, flag] = process.argv.slice(2);
if (!build || (flag && flag !== "--accept")) {
  console.error("usage: node parity/check.mjs blood:FILE | rust:DIR [--accept]");
  process.exit(2);
}
const changes = flag ? { outputs: new Map(), rows: {} } : readChanges();
const accepted = [];
let failures = 0;
const fail = (what) => {
  if (++failures <= 20) console.error(what);
};

const scalars = survey(build).catch((error) => error);
const api = await load(build);
const cases = readCases(changes.outputs);
for (const golden of cases) {
  let got;
  try {
    got = api[golden.op](golden.text, new Set(golden.words));
  } catch (error) {
    got = error;
  }
  if (matches(golden, got)) continue;
  if (flag && !golden.digest && typeof got === "string") {
    accepted.push([golden.id, golden.op, got]);
    continue;
  }
  const show = (value) => (value instanceof Error ? String(value) : JSON.stringify(value).slice(0, 300));
  fail(`${golden.id} (${golden.op})\n  words ${show(golden.words)}\n  text  ${show(golden.text)}\n  want  ${show(golden.output ?? golden.digest)}\n  got   ${show(got)}`);
}
console.log(`corpus: ${cases.length} cases, ${changes.outputs.size} with a changed output, ${failures} failures`);

const [golden, got] = [JSON.parse(readGolden(SCALARS)), await scalars];
if (got instanceof Error) {
  failures++;
  console.log(`scalars: the survey stopped: ${got}`);
}
for (const kind of got instanceof Error ? [] : Object.keys(golden)) {
  // A row starts with its scalar, or with the first one of a run.
  const rows = new Map(golden[kind].map((row) => [row[0], row]));
  for (const row of changes.rows[kind] ?? []) row.length > 1 ? rows.set(row[0], row) : rows.delete(row[0]);
  const now = new Map(got[kind].map((row) => [row[0], row]));
  let differ = 0;
  for (const c of new Set([...rows.keys(), ...now.keys()])) {
    if (JSON.stringify(rows.get(c)) === JSON.stringify(now.get(c))) continue;
    if (flag) {
      accepted.push([kind, ...(now.get(c) ?? [c])]);
      continue;
    }
    differ++;
    fail(`  ${kind}: want ${JSON.stringify(rows.get(c))}, got ${JSON.stringify(now.get(c))}`);
  }
  console.log(`scalars, ${kind}: ${now.size} rows, ${changes.rows[kind]?.length ?? 0} changed, ${differ} differ`);
}
if (flag && failures === 0) {
  writeChanges(accepted);
  console.log(`accepted ${accepted.length} differences from the Rust core`);
}
process.exitCode = failures ? 1 : 0;
