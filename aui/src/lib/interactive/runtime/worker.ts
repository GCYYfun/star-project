import { runProgram } from './vm.js';
import type { ProgramRequest } from './scene.js';

self.onmessage = async (event: MessageEvent<ProgramRequest>) => {
  try {
    self.postMessage(await runProgram(event.data));
  } catch {
    // Never relay source, arbitrary thrown values, stack traces or VM internals.
    self.postMessage(null);
  }
};
