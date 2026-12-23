// How long a build takes from its bytes to a usable instance and to a first result, in a fresh process.
import { prepare } from "../parity/builds.mjs";
import { WORKLOADS } from "./workloads.mjs";

const { text, words } = WORKLOADS.find((w) => w.id === "mask, 100 B, 10 words");
const [input, list] = [text(), new Set(words)];
const start = await prepare(process.argv[2]);

const begun = performance.now();
const { api, memory } = await start();
const ready = performance.now();
api.mask_text(input, list);
const first = performance.now();
process.send({ ready: ready - begun, first: first - begun, memory: memory.buffer.byteLength });
