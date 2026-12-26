import assert from 'node:assert/strict';
import { createLibrary, defineComponent, createStreamingParser } from '@openuidev/lang-core';
import { createRendererRuntime } from '@openuidev/lang-core/runtime';
import { z } from 'zod/v4';

const define = (name, schema) =>
  defineComponent({ name, description: name, props: z.object(schema), component: name });
const text = define('Text', { value: z.string() });
const slider = define('Slider', { value: z.number(), label: z.string() });
const metric = define('Metric', { value: z.number() });
const root = define('Stack', { children: z.array(z.union([text.ref, slider.ref, metric.ref])) });
const library = createLibrary({ components: [root, text, slider, metric], root: 'Stack' });
const source = `$hours = 1
root = Stack([lead,control,result])
lead = Text("时长")
control = Slider($hours,"小时")
result = Metric($hours * 60)
`;
const parser = () => createStreamingParser(library.toJSONSchema(), 'Stack');
const stream = parser();
let first;
for (let i = 1; i <= source.length; i++) {
  const { root, meta } = stream.set(source.slice(0, i), i === source.length);
  if (root?.props.children.some((child) => child?.typeName === 'Slider' && !child.partial)) first ??= i;
  if (i === source.length) assert.deepEqual(meta.errors, []);
}
assert.ok(first < source.indexOf('result ='));
const runtime = createRendererRuntime({ library });
const { view } = runtime.render(source.slice(0, first), true);
runtime.mount();
assert.equal(view.store.get('$hours'), 1);
view.store.set('$hours', 3);
const { tree } = runtime.render(source, false);
runtime.commit();
assert.deepEqual(
  tree.root.props.children.map((c) => c.props.value),
  ['时长', 3, 180]
);
runtime.unmount();
const invalid = parser().set(source.replace('Metric(', 'Unknown('), true);
console.log({
  first,
  total: source.length,
  minutes: tree.root.props.children[2].props.value,
  errors: invalid.meta.errors,
  remaining: invalid.root?.props.children.map((c) => c.typeName)
});
assert.ok(invalid.meta.errors.length);
assert.deepEqual(
  invalid.root.props.children.map((c) => c.typeName),
  ['Text', 'Slider']
);
