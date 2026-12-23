// One build and one workload, in a process of their own: a long-lived process would time code that the
// engine had optimized for earlier workloads. run.mjs asks for one step at a time.
import { createHash } from "node:crypto";
import { prepare } from "../parity/builds.mjs";
import { setUp } from "./batch.mjs";
import { STEPS, WORKLOADS } from "./workloads.mjs";

const [core, id] = process.argv.slice(2);
const workload = [...WORKLOADS, ...STEPS].find((w) => w.id === id);
const { warm, sample, result, memory } = await setUp(workload, async () => (await prepare(core))());

const requests = {
  warm() {
    const hash = createHash("sha256").update(result()).digest("hex");
    warm();
    return { hash, memory: memory.buffer.byteLength };
  },
  // Every sample starts without garbage from before, which also keeps six waiting processes small.
  sample() {
    gc();
    return sample();
  },
};
process.on("message", (request) => process.send(requests[request]()));
process.send("ready");
