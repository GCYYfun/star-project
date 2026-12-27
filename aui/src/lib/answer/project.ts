import {
  answerVersion,
  type AnswerVersion,
  freeze,
  limits,
  validKey,
  type AnswerResources,
  type AnswerSlot,
  type AnswerExpression,
  type AnswerItem,
  type AnswerBlock
} from './protocol.js';
import { imageSource, slotsValid } from './validation.js';

export function bindResources(resources: AnswerResources) {
  const images = new Map<string, string>();
  const intervals = new Map<string, readonly AnswerSlot[]>();
  for (const [key, src] of Object.entries(resources.images ?? {})) {
    if (validKey(key) && imageSource(src)) images.set(key, src);
    if (images.size === limits.declarations) break;
  }
  for (const [key, slots] of Object.entries(resources.intervals ?? {})) {
    if (!validKey(key) || !slotsValid(slots)) continue;
    intervals.set(
      key,
      freeze(slots.map(({ id, label, start, end, detail }) => ({ id, label, start, end, detail })))
    );
    if (intervals.size === limits.declarations) break;
  }
  return { images, intervals };
}

export type Values = Map<string, number | AnswerSlot>;

function evaluate(expr: AnswerExpression, values: Values, x?: number): number {
  if (typeof expr === 'number') return expr;
  if (typeof expr === 'string') {
    const value = expr === '$x' ? x : values.get(expr.slice(1));
    return typeof value === 'number' ? value : NaN;
  }
  const a = evaluate(expr[1], values, x);
  if (!Number.isFinite(a)) return NaN;
  if (expr.length === 2) return Math[expr[0]](a);
  const b = evaluate(expr[2], values, x);
  if (!Number.isFinite(b)) return NaN;
  switch (expr[0]) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return b ? a / b : NaN;
    case 'min':
      return Math.min(a, b);
    case 'max':
      return Math.max(a, b);
  }
}

export function formatValue(value: number, unit?: string) {
  if (!Number.isFinite(value)) return '无法计算';
  // Keep every supported slider step distinguishable (nine integer and six fractional digits).
  return String(Number(value.toPrecision(15))) + (unit ? ' ' + unit : '');
}

function metric(value: number, unit: string | undefined, version: AnswerVersion) {
  // Don't hide an exact slider reading. Long computed fractions get a short,
  // explicitly approximate value in both the chart and its text projection.
  if (version !== answerVersion && Number.isFinite(value)) {
    const n = Number(value.toPrecision(15));
    if (n !== Number(n.toFixed(6))) {
      const short = Number(Math.abs(n) < 1 ? n.toPrecision(4) : n.toFixed(4));
      if (short !== n) return '≈ ' + formatValue(short, unit);
    }
  }
  return formatValue(value, unit);
}

function time(minutes: number) {
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

const notices = {
  invalid: '这部分内容无法显示',
  limit: '回答超过显示上限，后续内容已省略',
  incomplete: '这部分内容未接收完整'
};

export function project(
  block: Exclude<AnswerBlock, { type: 'stage' }>,
  resources: ReturnType<typeof bindResources>,
  values: Values,
  version: AnswerVersion
): AnswerItem {
  switch (block.type) {
    case 'building':
    case 'app':
    case 'bars':
    case 'text':
      return block;
    case 'notice':
      return { type: 'notice', text: notices[block.reason] };
    case 'slider': {
      const current = values.get(block.id);
      return { ...block, current: typeof current === 'number' ? current : block.initial };
    }
    case 'metric':
      return {
        type: 'metric',
        label: block.label,
        display: metric(evaluate(block.value, values), block.unit, version)
      };
    case 'plot': {
      const { label, domain, range, value } = block;
      const steps = 192;
      const samples = Array.from({ length: steps + 1 }, (_, i) => {
        const y = evaluate(value, values, domain[0] + ((domain[1] - domain[0]) * i) / steps);
        // Gaps are intentional. Never connect across a singularity or clamp to the frame.
        return Number.isFinite(y) && y >= range[0] && y <= range[1] ? y : null;
      });
      return { type: 'plot', label, domain, range, samples };
    }
    case 'image':
      return { type: 'image', alt: block.alt, src: resources.images.get(block.dataRef) };
    case 'intervals': {
      const rows = resources.intervals.get(block.dataRef);
      if (!rows) return { type: 'notice', text: block.label + ' · 暂无可用时段' };
      const choice = block.id && values.get(block.id);
      const current = typeof choice === 'object' ? choice.id : undefined;
      const slots = rows.map(({ id, label, start, end }) => ({
        id,
        label,
        start,
        end,
        time: time(start) + '–' + time(end)
      }));
      return { type: 'intervals', id: block.id, label: block.label, current, slots };
    }
    case 'detail': {
      const slot = values.get(block.selection);
      return {
        type: 'detail',
        label: block.label,
        text: typeof slot === 'object' ? slot.detail : '暂无可用选项'
      };
    }
  }
}

export function describe(item: AnswerItem): string {
  switch (item.type) {
    case 'building':
      return '[生成中] ' + item.label;
    case 'app':
      return '[交互] ' + item.label + (item.summary ? '\n' + item.summary : '');
    case 'bars':
      return [
        item.label,
        ...item.items.map((row) => row.label + '  ' + formatValue(row.value, item.unit))
      ].join('\n');
    case 'text':
      return item.text;
    case 'notice':
      return '[' + item.text + ']';
    case 'image':
      return '[图片] ' + item.alt;
    case 'slider':
      return item.label + '  ' + formatValue(item.current, item.unit);
    case 'metric':
      return item.label + '  ' + item.display;
    case 'plot': {
      const ys = item.samples.filter((y) => y !== null);
      return (
        item.label +
        '  横轴 ' +
        item.domain.join(' 至 ') +
        '，' +
        (ys.length
          ? '可见采样值 ' + formatValue(Math.min(...ys)) + ' 至 ' + formatValue(Math.max(...ys))
          : '无可用数据')
      );
    }
    case 'intervals':
      return [
        item.label,
        ...item.slots.map((s) => (item.current === s.id ? '已选 ' : '') + s.label + ' ' + s.time)
      ].join('\n');
    case 'detail':
      return item.label + '\n' + item.text;
  }
}

export function asText(items: readonly AnswerItem[]): string {
  let text = '';
  for (const item of items) {
    if (text && !text.endsWith('\n')) text += '\n';
    text += describe(item);
  }
  return text;
}
