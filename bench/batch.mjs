// The timing loop, for Node and the browser alike.
import { input } from "./workloads.mjs";

/** The shortest sample, with some room above the 25 ms that keeps timer and scheduler noise small. */
const SAMPLE_MS = 27;

/** Times `call`, whose results are strings. */
export function timer(call) {
  let used = 0;

  /** Milliseconds per call over a batch of calls. */
  function batch(calls) {
    const from = performance.now();
    for (let i = 0; i < calls; i++) used += call().length;
    if (used === 0) throw new Error("There was nothing to time.");
    return (performance.now() - from) / calls;
  }

  /** A rough cost per call, from a batch that is just long enough to see: a browser's clock ticks every 0.1 ms. */
  function estimate() {
    for (let calls = 1; ; calls *= 4) {
      const each = batch(calls);
      if (each * calls >= 2) return each;
    }
  }

  return {
    /** Runs until the engine has had time to optimize. */
    warm() {
      const from = performance.now();
      while (performance.now() - from < 500) estimate();
    },
    /** One sample, in milliseconds per call. The estimate also fills the caches again after the other builds' turns. */
    sample: () => batch(Math.max(1, Math.ceil(SAMPLE_MS / estimate()))),
  };
}

/** Sets up `workload` on a build. `open` gives a new instance, so that making the input leaves no trace in the one timed. */
export async function setUp(workload, open) {
  const { text, list } = input(workload, (await open()).api);
  const { api, memory } = await open();
  const call = () => api[workload.op](text, list);
  return { ...timer(call), result: call, memory };
}
