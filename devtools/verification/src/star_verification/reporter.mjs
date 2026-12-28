// node:test streams diagnostics and captured output too. Export only final test states.
import { relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

function failureLocation(data) {
  const error = data.details?.error;
  const cause = error?.cause;
  const paths = [data.file, pathToFileURL(data.file).href];
  // Stack messages may contain prompts or credentials. Extract only a line
  // number belonging to the public test file, never the error or frame text.
  let line = data.line ?? 0;
  for (const frame of String(cause?.stack ?? '').split('\n')) {
    if (!/^\s*at /.test(frame)) continue;
    const path = paths.find((item) => frame.includes(item + ':'));
    if (!path) continue;
    const match = frame.slice(frame.lastIndexOf(path) + path.length).match(/^:(\d+):\d+\)?$/);
    if (match) {
      line = Number(match[1]);
      break;
    }
  }
  let reason = 'execution';
  if (cause?.code === 'ERR_ASSERTION') reason = 'assertion';
  if (cause?.name === 'TimeoutError' || error?.failureType === 'testTimeoutFailure') reason = 'timeout';
  return { line, reason };
}

export default async function* report(events) {
  const rows = [];
  // node:test reports descendants before their parent. Its top-level pass
  // can include skipped or TODO descendants, even with exit code zero.
  let incompleteChild;
  for await (const { type, data } of events) {
    if (!['test:pass', 'test:fail'].includes(type) || !data.file) continue;
    const skipped = [data.skip, data.todo].some((flag) => flag === true || typeof flag === 'string');
    const status = skipped ? 'unverified' : type === 'test:pass' ? 'passed' : 'failed';
    const location =
      status === 'failed'
        ? failureLocation(data)
        : { line: data.line ?? 0, reason: status === 'unverified' ? 'skipped' : '' };
    if (data.nesting !== 0) {
      // Only publish the literal parent name. Child names can contain fixture data.
      if (status === 'unverified' && !incompleteChild)
        incompleteChild = { ...location, file: data.file };
      continue;
    }
    const file = relative(process.cwd(), data.file).split(sep).join('/');
    const result = { test: file + '::' + data.name, status, phase: 'call', ...location };
    if (incompleteChild && status === 'passed') {
      result.status = 'unverified';
      result.reason = 'skipped';
      if (incompleteChild.file === data.file) result.line = incompleteChild.line;
    }
    rows.push(result);
    incompleteChild = undefined;
  }
  yield JSON.stringify(rows);
}
