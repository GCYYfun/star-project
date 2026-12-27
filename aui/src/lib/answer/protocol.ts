/** The wire vocabulary is independent of Svelte and the host task model. */
export const answerVersion = 'aui/1' as const;
export const chatAnswerVersion = 'aui/2' as const;
export const programAnswerVersion = 'aui/3' as const;
export const sceneAnswerVersion = 'aui/4' as const;
export type ChatAnswerVersion =
  typeof chatAnswerVersion | typeof programAnswerVersion | typeof sceneAnswerVersion;
export type AnswerVersion = typeof answerVersion | ChatAnswerVersion;
export function checkVersion(version: AnswerVersion): AnswerVersion {
  if (
    version !== answerVersion &&
    version !== chatAnswerVersion &&
    version !== programAnswerVersion &&
    version !== sceneAnswerVersion
  )
    throw new TypeError('Unsupported answer version');
  return version;
}
export type AnswerStatus = 'streaming' | 'complete' | 'stopped' | 'error';
export type AnswerExpression =
  | number
  | `$${string}`
  | readonly ['sin' | 'cos' | 'abs', AnswerExpression]
  | readonly ['+' | '-' | '*' | '/' | 'min' | 'max', AnswerExpression, AnswerExpression];

export type AnswerSlider = {
  type: 'slider';
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  unit?: string;
};
export type AnswerPlot = {
  type: 'plot';
  label: string;
  domain: readonly [number, number];
  range: readonly [number, number];
  value: AnswerExpression;
};
export type AnswerBars = {
  type: 'bars';
  label: string;
  unit?: string;
  items: readonly { label: string; value: number }[];
};
export type AnswerDeclaration =
  | AnswerSlider
  | AnswerPlot
  | AnswerBars
  | { type: 'metric'; label: string; value: AnswerExpression; unit?: string }
  | { type: 'image'; dataRef: string; alt: string }
  | { type: 'intervals'; dataRef: string; label: string; id?: string }
  | { type: 'detail'; selection: string; label: string };

export type AnswerProgram = { type: 'app'; label: string; source: string };
/** One complete contribution to the single drawing in an aui/4 answer. */
export type AnswerStage = {
  type: 'stage';
  label: string;
  index: number;
  source: string;
  caption?: string;
};
/** Local offsets make it possible to validate each prefix even for a batched frame. */
export type SceneStep = { end: number; caption?: string };
export type ProgramItem = AnswerProgram & {
  steps?: readonly SceneStep[];
  pending?: boolean;
  summary?: string;
};
type Building = { type: 'building'; label: string };

export type AnswerBlock =
  | Building
  | AnswerProgram
  | AnswerStage
  | { type: 'text'; text: string }
  | { type: 'notice'; reason: 'invalid' | 'limit' | 'incomplete' }
  | AnswerDeclaration;

export type AnswerFrame = {
  version: AnswerVersion;
  answerId: string;
  revision: number;
  status: AnswerStatus;
  blocks: readonly AnswerBlock[];
};

/** Local time in minutes from midnight. The host is responsible for timezone conversion. */
export type AnswerSlot = {
  id: string;
  label: string;
  start: number;
  end: number;
  detail: string;
};
export type AnswerResources = {
  images?: Readonly<Record<string, string>>;
  intervals?: Readonly<Record<string, readonly AnswerSlot[]>>;
};

export type AnswerInput = {
  answerId: string;
  revision: number;
  id: string;
  value: number | string;
};

export type AnswerItem =
  | Building
  | ProgramItem
  | { type: 'text'; text: string }
  | AnswerBars
  | { type: 'notice'; text: string }
  | (AnswerSlider & { current: number })
  | { type: 'metric'; label: string; display: string }
  | (Omit<AnswerPlot, 'value'> & { samples: readonly (number | null)[] })
  | { type: 'image'; src?: string; alt: string }
  | {
      type: 'intervals';
      label: string;
      id?: string;
      current?: string;
      slots: readonly (Omit<AnswerSlot, 'detail'> & { time: string })[];
    }
  | { type: 'detail'; label: string; text: string };

/** A frame or snapshot can consist entirely of spacing and local diagnostics. */
export function hasAnswerContent(items: readonly (AnswerItem | AnswerBlock)[]): boolean {
  return items.some(
    (item) =>
      item.type !== 'building' && item.type !== 'notice' && (item.type !== 'text' || item.text.trim())
  );
}

export type AnswerSnapshot = {
  readonly answerId: string;
  readonly revision: number;
  readonly status: AnswerStatus;
  readonly items: readonly Readonly<AnswerItem>[];
  readonly text: string;
};

export const limits = {
  source: 32768,
  program: 16384,
  stages: 7,
  summary: 1024,
  declaration: 2048,
  declarations: 64,
  plots: 8,
  slots: 12,
  bars: 12
};

export function blockLimit(version: AnswerVersion) {
  const extra =
    version === sceneAnswerVersion ? 3 + 2 * limits.stages : version === programAnswerVersion ? 3 : 2;
  return 2 * limits.declarations + extra;
}

export function validAnswerId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9][\w.:-]{0,127}$/.test(id);
}

export function validKey(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(id) &&
    !Object.hasOwn(Object.prototype, id)
  );
}

export function validText(value: unknown, length: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= length &&
    !/[\uD800-\uDFFF]/u.test(value)
  );
}

export function record(input: unknown): input is Record<string, unknown> {
  return (
    !!input &&
    typeof input === 'object' &&
    (Object.getPrototypeOf(input) === Object.prototype || Object.getPrototypeOf(input) === null)
  );
}

export function keys(input: Record<string, unknown>, allowed: string) {
  const names = allowed.split(' ');
  return Object.keys(input).every((k) => names.includes(k));
}

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
