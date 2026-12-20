import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import type { ElkNode } from "elkjs";

const require = createRequire(import.meta.url);
let running = false;
const modulePath = require.resolve("elkjs/lib/elk.bundled.js");

export async function layoutCanvas(
  graph: ElkNode,
  nodeCount: number,
  edgeCount: number,
) {
  if (running || nodeCount > 60 || edgeCount > 120 || !nodeCount)
    return undefined;
  running = true;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    worker = new Worker(
      `const { parentPort, workerData } = require("node:worker_threads");
       const ELK = require(workerData.modulePath);
       new ELK().layout(workerData.graph).then((result) => parentPort.postMessage(result))
         .catch(() => parentPort.postMessage(null));`,
      {
        eval: true,
        execArgv: [],
        workerData: { modulePath, graph },
        resourceLimits: { maxOldGenerationSizeMb: 96 },
      },
    );
    const job = worker;
    return await new Promise<ElkNode | undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), 1000);
      job.once("message", (result: ElkNode | null) =>
        resolve(result ?? undefined),
      );
      job.once("error", () => resolve(undefined));
      job.once("exit", () => resolve(undefined));
    });
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    try {
      await worker?.terminate();
    } finally {
      running = false;
    }
  }
}
