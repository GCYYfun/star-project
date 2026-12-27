import { StreamingCompiler } from './compiler.js';
import { InteractiveRuntime } from './runtime/index.js';
import { baseVersion, type UIResources, type UIStatus, type UIVersion } from './protocol/wire.js';

/** Local path for callers that don't need to transport frames. */
export function createInteractiveStream(
  answerId: string,
  resources?: UIResources,
  version: UIVersion = baseVersion
) {
  const compiler = new StreamingCompiler(answerId, version);
  const runtime = new InteractiveRuntime(answerId, resources, version);
  const apply = (frame: ReturnType<StreamingCompiler['push']>) =>
    frame !== null && runtime.receive(frame);
  return {
    runtime,
    push: (text: string) => apply(compiler.push(text)),
    finish: (end?: Exclude<UIStatus, 'streaming'>) => apply(compiler.finish(end))
  };
}
